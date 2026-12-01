import test from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { egressDatabase } from "./fixtures/egress-database.js";
import { createPlatformApp } from "../server/platform.js";
import { projectAttendanceStorage } from "../server/postgres.js";
import { HEADERS } from "../server/domain.js";

test("PostgreSQL attendance chunks stay off the database and a later batch failure rolls back the centre", async () => {
  const { engine, db, calls } = await egressDatabase({ people: 0, sessions: 0, perSession: 0 });
  const app = createPlatformApp(db, { persistentAttendanceImports: true });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise(resolve => server.once("listening", resolve));
    await app.platform.ready;
    const centre = await app.platform.workspaces.get("glow_bukit_batok");
    const origin = "http://127.0.0.1:" + server.address().port;
    const request = async (path, options = {}) => {
      const response = await fetch(origin + path, {
        ...options,
        headers: { origin, ...(options.body instanceof FormData ? {} : { "content-type": "application/json" }) },
        body: options.body instanceof FormData ? options.body : JSON.stringify(options.body),
      });
      return { status: response.status, ...(await response.json()) };
    };
    const post = (path, body) => request(path, { method: "POST", body });
    const csv = (prefix, rows) => Buffer.from([
      HEADERS.concat("Centre").join(","),
      ...Array.from({ length: rows }, (_, i) => `${prefix}-${i},FEMALE,65,CHINESE,4,YES,YES,GLOW Synthetic,Physical,"2026-07-01, 09:00 AM - 10:00 AM",Bukit Batok`),
    ].join("\n"));
    const poll = async (result, next) => {
      while (result.pending) {
        await delay(25);
        result = await next();
      }
      return result;
    };
    const preview = async (buffer) => {
      const target = "/api/import/preview?mode=merge&async=1";
      const upload = await post("/api/centres/uploads", { name: "synthetic.csv", size: buffer.length, target });
      assert.equal(upload.status, 200);
      for (let start = 0, index = 0; start < buffer.length; start += upload.chunkBytes, index++) {
        const body = { data: buffer.subarray(start, start + upload.chunkBytes).toString("base64") };
        const put = await request(`/api/centres/uploads/${upload.id}/chunks/${index}`, { method: "PUT", body });
        assert.equal(put.status, 200);
      }
      const draft = await post(target, { uploadId: upload.id });
      assert.equal(draft.pending, true);
      return poll(draft, () => request("/api/centres/import/preview-status/" + draft.id));
    };
    const confirm = async (preview) => {
      const go = () => post("/api/import/confirm", { id: preview.id, confirmed: true, step: true });
      return poll(await go(), go);
    };
    const seeded = await preview(csv("before", 1));
    assert.equal(seeded.ready, 1);
    assert.equal((await confirm(seeded)).imported, 1);
    const repeated = await preview(csv("before", 1));
    assert.equal(repeated.storageEstimate.existingRows, 1);
    assert.equal(repeated.storageEstimate.newRows, 0);
    assert.equal(repeated.storageEstimate.growthBytes, 128 * 1024);
    assert.ok(repeated.storageEstimate.temporaryBytes > 0);
    const draft = await preview(csv("rollback", 2001));
    assert.equal(draft.ready, 2001);
    assert.ok(draft.storageEstimate.projectedBytes < draft.storageEstimate.allowanceBytes);
    assert.equal((await db.prepare("SELECT count(*)::integer AS n FROM import_previews").get()).n, 0);
    assert.equal((await centre.prepare("SELECT count(*)::integer AS n FROM import_previews").get()).n, 0);
    await engine.exec(`
      CREATE FUNCTION public.inject_batch_failure() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF (SELECT count(*) FROM centre_glow_bukit_batok.attendance) > 2001 THEN
          RAISE EXCEPTION 'synthetic later batch failure';
        END IF;
        RETURN NULL;
      END $$;
      CREATE TRIGGER inject_batch_failure AFTER INSERT ON centre_glow_bukit_batok.attendance
      FOR EACH STATEMENT EXECUTE FUNCTION public.inject_batch_failure();
    `);
    assert.equal((await confirm(draft)).status, 500);
    assert.equal((await centre.prepare("SELECT count(*)::integer AS n FROM attendance").get()).n, 1);
    assert.equal((await centre.prepare("SELECT count(*)::integer AS n FROM participants").get()).n, 1);
    assert.equal((await centre.prepare("SELECT count(*)::integer AS n FROM imports").get()).n, 1);
    assert.ok(calls.every(call => call.kind !== "raw-snapshot"));
  } finally {
    await new Promise(resolve => server.close(resolve));
    await db.close();
  }
});

test("attendance storage thresholds distinguish monitor, review and insufficient capacity", () => {
  const cases = [
    [349_999_999, "normal", false],
    [350_000_000, "monitor", false],
    [425_000_000, "monitor", false],
    [425_000_001, "review", false],
    [500_000_000, "review", false],
    [500_000_001, "review", true],
  ];
  for (const [projectedBytes, level, blocked] of cases) {
    const result = projectAttendanceStorage(100_000_000, projectedBytes - 100_000_000);
    assert.equal(result.level, level);
    assert.equal(result.blocked, blocked);
    assert.equal(result.remainingBytes, 500_000_000 - projectedBytes);
  }
});
