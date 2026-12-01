// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-check-number-words.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: check-05. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// A number written as a word is held to the same rule as digits, whatever
// follows it; a count of the documents themselves is talk about the sources.
// The page label of a passage supports "page 7", not any other 7. Made-up text.
import test from "node:test";
import assert from "node:assert/strict";
import { checkReply, type WriterPassage } from "../../src/lib/assistant/written-answer";

const MOLD =
  "Report suspected mold to Facilities Services at 555-0142 or facilities@northfield.example. Facilities inspects a reported area within 2 business days. Do not disturb visible mold. An area larger than 10 square feet is handled by a licensed contractor.";
const sent = (label = "page 2"): WriterPassage[] => [
  {
    tag: "P1",
    id: "p1",
    title: "Northfield Mold Response Procedure",
    publisher: "Northfield College (fictional)",
    dated: "Adopted March 3, 2025",
    label,
    text: MOLD,
    upload: true,
  },
];
const reasonOf = (body: string, label?: string) => {
  const r = checkReply(
    JSON.stringify({ supported: "full", points: [{ heading: "Mold", text: body, cites: ["P1"] }], not_covered: "" }),
    "How do I report mold?",
    sent(label),
  );
  return r.ok ? "ok" : r.reason;
};

test("[check-05] a number word the cited passage does not hold is held back, whatever follows it", () => {
  assert.equal(reasonOf("The college keeps a panel of nine hospitals."), "unsupported-number");
  assert.equal(reasonOf("The fee is fifty dollars."), "unsupported-number");
  assert.equal(reasonOf("Leave the room within ninety seconds."), "unsupported-number");
  assert.equal(reasonOf("You get seven warnings before a fine."), "unsupported-number");
  assert.equal(reasonOf("Twenty-five people may enter the area."), "unsupported-number");
});

test("[check-05 guard] a number word the cited passage holds passes, and counts of the sources are not facts", () => {
  assert.equal(reasonOf("Facilities comes within two business days."), "ok");
  assert.equal(reasonOf("Call within two days of the report, Facilities answers."), "unsupported-number");
  assert.equal(reasonOf("An area over ten square feet goes to a contractor."), "ok");
  assert.equal(reasonOf("The two documents differ on this."), "ok");
  assert.equal(reasonOf("The passages give two different numbers."), "ok");
  // "one" is left out: "one of them", "one person" say no amount.
  assert.equal(reasonOf("Report it to one office only."), "ok");
});

test("[check-05] a page label supports the page, not the same number elsewhere", () => {
  assert.equal(reasonOf("The safety office is on floor 7.", "page 7"), "unsupported-number");
  assert.equal(reasonOf("See page 7 of the procedure.", "page 7"), "ok");
  assert.equal(reasonOf("See page 2 of the procedure adopted March 3, 2025."), "ok");
  // A section label is part of what the passage is and may be named.
  assert.equal(reasonOf("Section 1910.178(m)(5) says so.", "1910.178(m)(5)"), "ok");
});
