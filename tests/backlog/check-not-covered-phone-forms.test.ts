// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-check-not-covered-phone-forms.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: check-09. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// The note on what is missing never gives a phone number, however its digits
// are grouped: "555-0142", "555.0142", "555 0142", "615 555 0100". The digits
// may well stand in a cited passage; the note still may not carry them as a
// number to call. Made-up text only ("Northfield College").
import test from "node:test";
import assert from "node:assert/strict";
import { checkReply, type WriterPassage } from "../../src/lib/assistant/written-answer";

const SENT: WriterPassage[] = [
  {
    tag: "P1",
    id: "p1",
    title: "Northfield Mold Response Procedure",
    publisher: "Northfield College (fictional)",
    dated: "2026 edition",
    label: "page 2",
    text: "Report suspected mold to Facilities Services at 555-0142, after hours at 555.0143, or the main desk at 615 555 0100. Facilities inspects within 2 business days.",
    upload: true,
  },
];
const reasonOf = (note: string) => {
  const r = checkReply(
    JSON.stringify({
      supported: "partial",
      points: [{ heading: "Reporting mold", text: "Report suspected mold to Facilities Services.", cites: ["P1"] }],
      not_covered: note,
    }),
    "How do I report mold, and who pays for the cleanup?",
    SENT,
  );
  return r.ok ? "ok" : r.reason;
};

test("[check-09] a phone number with dots or spaces in the note is refused", () => {
  assert.equal(reasonOf("who pays; call 555 0142 to ask"), "unsupported-number");
  assert.equal(reasonOf("who pays; call 555.0143 to ask"), "unsupported-number");
  assert.equal(reasonOf("who pays; call 615 555 0100 to ask"), "unsupported-number");
  assert.equal(reasonOf("who pays; call 555-0142 to ask"), "unsupported-number");
});

test("[check-09 guard] a note without a phone number still passes", () => {
  assert.equal(reasonOf("who pays for the cleanup"), "ok");
  assert.equal(reasonOf("who pays for the cleanup within 2 business days"), "ok");
});
