import ExcelJS from "exceljs";
import { mkdtemp, readFile, rm, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { egressDatabase } from "../tests/fixtures/egress-database.js";
import { createPlatformApp } from "../server/platform.js";
import { ensureAnalyticsRevisions } from "../server/analytics-revisions.js";
import { HEADERS, RISK_HEADER } from "../server/domain.js";

const xlsx = process.argv.includes("--xlsx");
const sizes = process.argv.slice(2).filter(arg => arg !== "--xlsx").map(Number);
for (const size of sizes.length ? sizes : [150000, 250000, 500000]) {
  const { engine, db, calls } = await egressDatabase({ people: 0, sessions: 0, perSession: 0 });
  const app = createPlatformApp(db, { persistentAttendanceImports: true });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise(resolve => server.once("listening", resolve));
    await app.platform.ready;
    const centre = await app.platform.workspaces.get("glow_bukit_batok");
    await ensureAnalyticsRevisions(centre);
    const origin = "http://127.0.0.1:" + server.address().port;
    async function request(path, body) {
      const response = await fetch(origin + path, body === undefined ? {} : {
        method: "POST",
        headers: body instanceof FormData ? { origin } : { origin, "content-type": "application/json" },
        body: body instanceof FormData ? body : JSON.stringify(body),
      });
      const json = await response.text();
      assert.ok(response.ok, json);
      return { value: JSON.parse(json), bytes: Buffer.byteLength(json) };
    }
    const relationSizes = async () => (await engine.query(`
      SELECT c.relname AS name, pg_table_size(c.oid)::integer AS table_bytes,
        pg_indexes_size(c.oid)::integer AS index_bytes
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='centre_glow_bukit_batok' AND c.relkind='r' ORDER BY c.relname
    `)).rows;
    const databaseSize = async () => Number((await engine.query("SELECT pg_database_size(current_database()) AS bytes")).rows[0].bytes);
    const before = await databaseSize(), emptyTables = await relationSizes();
    const people = Math.min(size, Math.max(50, Math.ceil(size / 100)));
    const headers = HEADERS.concat(["Centre", RISK_HEADER]);
    function sourceRow(index) {
      const person = index % people;
      const session = Math.floor(index / 50);
      const date = new Date(Date.UTC(2024,0,1 + Math.floor(session / 32))).toISOString().slice(0,10);
      return [`synthetic-${person}`, person % 2 ? "FEMALE" : "MALE", 60 + person % 30, "CHINESE", "4", "YES",
        "YES", `GLOW Synthetic ${session % 32}`, "Physical", `${date}, 09:00 AM - 10:00 AM`, "Bukit Batok", person % 3];
    }
    let file;
    if (xlsx) {
      const dir = await mkdtemp(join(tmpdir(), "glow-bench-xlsx-"));
      try {
        const filename = join(dir, "synthetic.xlsx");
        const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ filename, useSharedStrings: true });
        const sheet = workbook.addWorksheet("Attendance");
        sheet.addRow(headers).commit();
        for (let index = 0; index < size; index++) sheet.addRow(sourceRow(index)).commit();
        await workbook.commit();
        file = new Blob([await readFile(filename)]);
      } finally {
        await rm(join(dir, "synthetic.xlsx"), { force: true });
        await rmdir(dir);
      }
    } else {
      const csv = [headers.join(",")];
      for (let index = 0; index < size; index++)
        csv.push(sourceRow(index).map(value => String(value).includes(",") ? '"' + value + '"' : value).join(","));
      file = new Blob([csv.join("\n")]);
    }
    async function runImport(repeat) {
      const start = performance.now();
      calls.length = 0;
      const form = new FormData();
      form.append("file", file, xlsx ? "synthetic.xlsx" : "synthetic.csv");
      const { value: preview, bytes: previewBytes } = await request("/api/import/preview?mode=merge", form);
      const previewMs = performance.now() - start;
      assert.equal(preview.ready, repeat ? 0 : size);
      assert.equal(preview.duplicates, repeat ? size : 0);
      assert.equal(preview.storageEstimate.blocked, false);
      const confirmation = { id: preview.id, confirmed: true, step: true };
      const confirmStart = performance.now();
      let response, confirmBytes = 0;
      do {
        response = await request("/api/import/confirm", confirmation);
        confirmBytes += response.bytes;
        if (response.value.pending) await delay(250);
      } while (response.value.pending);
      assert.equal(response.value.imported, repeat ? 0 : size);
      assert.ok(calls.every(call => call.kind !== "raw-snapshot"));
      return { previewMs: Math.round(previewMs), confirmMs: Math.round(performance.now() - confirmStart),
        estimatedGrowthBytes: preview.storageEstimate.growthBytes,
        databaseResultBytes: calls.reduce((total, call) => total + call.bytes, 0),
        previewBytes, confirmBytes, peakRssSnapshotBytes: process.memoryUsage().rss };
    }
    const first = await runImport(false);
    const after = await databaseSize();
    const tables = await relationSizes();
    const repeat = await runImport(true);
    assert.equal((await centre.prepare("SELECT count(*)::integer AS n FROM attendance").get()).n, size);
    assert.equal((await centre.prepare("SELECT count(*)::integer AS n FROM participants").get()).n, people);
    calls.length = 0;
    const chart = await request("/api/dashboard?centre=glow_bukit_batok&view=overview");
    assert.ok(calls.every(call => call.kind !== "raw-snapshot"));
    assert.equal(chart.value.summary.attendance, size);
    console.log(JSON.stringify({ size, people, format: xlsx ? "xlsx" : "csv", fileBytes: file.size, processPeakRssBytes: process.resourceUsage().maxRSS * 1024, before, after, growth: after - before,
      repeatGrowth: (await databaseSize()) - after, first, repeat, chartBytes: chart.bytes,
      chartDatabaseResultBytes: calls.reduce((total, call) => total + call.bytes, 0),
      tables: tables.map((table, index) => ({ name: table.name,
        tableBytes: table.table_bytes - emptyTables[index].table_bytes,
        indexBytes: table.index_bytes - emptyTables[index].index_bytes,
      })).filter(table => table.tableBytes || table.indexBytes) }));
  } finally {
    await new Promise(resolve => server.close(resolve));
    await db.close();
  }
}
