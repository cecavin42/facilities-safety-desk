// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-check-quote-pairs.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: check-06. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Quote marks are paired in order: the text between the closing mark of one
// short quotation and the opening mark of the next is not a quotation.
// Made-up text only ("Northfield College").
import test from "node:test";
import assert from "node:assert/strict";
import { checkReply, type WriterPassage } from "../../src/lib/assistant/written-answer";

const SENT: WriterPassage[] = [
  {
    tag: "P1",
    id: "p1",
    title: 'Northfield "SDS" Inventory',
    publisher: "Northfield College (fictional)",
    dated: "Adopted March 3, 2025",
    label: "page 2",
    text: "Report suspected mold to Facilities. Do not disturb visible mold. The SDS binder sits at the loading dock of Example Hall.",
    upload: true,
  },
];
const reasonOf = (body: string, question = "What do I do about mold?") => {
  const r = checkReply(
    JSON.stringify({ supported: "full", points: [{ heading: "Mold", text: body, cites: ["P1"] }], not_covered: "" }),
    question,
    SENT,
  );
  return r.ok ? "ok" : r.reason;
};

test("[check-06] a short quotation followed by a real one is checked pair by pair", () => {
  assert.equal(reasonOf('Contact "Facilities" first. The procedure says "Do not disturb visible mold."'), "ok");
  assert.equal(reasonOf('The "lye" question: see the Northfield "SDS" Inventory.', 'Where is "lye" listed?'), "ok");
});

test("[check-06 guard] an invented quotation after a short pair is still held back", () => {
  assert.equal(
    reasonOf('The "SDS" binder at the dock "requires a respirator at all times for everyone".'),
    "unsupported-quote",
  );
  assert.equal(
    reasonOf('Contact "Facilities" first and then the procedure says "everyone may remove small mold".'),
    "unsupported-quote",
  );
  assert.equal(
    reasonOf('Keep the 3" pipe clear. The procedure says "everyone may remove small mold".'),
    "unsupported-quote",
  );
});
