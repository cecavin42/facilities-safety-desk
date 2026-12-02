// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-sources-detail-text.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: source-11. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

// No database: the app's pool is a stand-in holding one made-up version whose
// stored text has a control character where the PDF had a space.
const id = randomUUID();
const passages = [
  {
    id: `${id}:1`,
    docId: "northfield-forms",
    label: "PDF page 1",
    text: "Send\u0003one copy of the form to the Example Hall office.",
  },
];
(globalThis as Record<string, unknown>).safetyDeskPool = {
  query: async (sql: string, params: unknown[] = []) =>
    /FROM source_versions WHERE id=\$1/.test(sql) && params[0] === id
      ? { rowCount: 1, rows: [{ id, state: "active", passages }] }
      : { rowCount: 0, rows: [] },
  connect: async () => {
    throw new Error("No transaction in this test.");
  },
};

test("[source-11] the Source library shows a passage as the assistant reads it", async () => {
  const { sourceDetail } = await import("../../src/lib/sources");
  const detail = await sourceDetail(id, true);
  assert.equal(
    detail.passages[0].text,
    "Send one copy of the form to the Example Hall office.",
  );
});
