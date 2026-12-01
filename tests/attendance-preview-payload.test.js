import test from "node:test";
import assert from "node:assert/strict";
import { encodeAttendancePreview, decodeAttendancePreview } from "../server/attendance-preview-payload.js";

test("large attendance drafts round-trip through compact transport and older drafts still load", async () => {
  const draft = { kind: "centre-import", matrix: Array.from({ length: 30000 }, (_, i) => [i, "Synthetic programme", "Bukit Batok"]) };
  const encoded = await encodeAttendancePreview(draft);
  assert.ok(encoded.length < JSON.stringify(draft).length / 2);
  assert.deepEqual(await decodeAttendancePreview(encoded), draft);
  assert.deepEqual(await decodeAttendancePreview(JSON.stringify(draft)), draft);
});
