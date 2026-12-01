// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-check-not-covered-note.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: check-09. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// The note on what is missing ("Not covered: ...") is the model's own text,
// shown as the app's sentence. It may not carry a phone number at all, and any
// other number must come from the question or from a passage a point cites,
// not from a passage no point cites. Made-up text only.
import test from "node:test";
import assert from "node:assert/strict";
import { checkReply, type WriterPassage } from "../../src/lib/assistant/written-answer";

const MOLD =
  "Report suspected mold to Facilities Services at 555-0142 or facilities@northfield.example. Facilities inspects a reported area within 2 business days. Do not disturb visible mold. An area larger than 10 square feet is handled by a licensed contractor.";
const VENDOR =
  "Vendor sheet. For any other question call the vendor desk at 555-0177. Orders placed before noon ship within 24 hours, and a returned drum is credited within 30 days.";
const passage = (tag: string, text: string, title: string): WriterPassage => ({
  tag,
  id: tag.toLowerCase(),
  title,
  publisher: "Northfield College (fictional)",
  dated: "2026 edition",
  label: "page 2",
  text,
  upload: true,
});
const SENT = [
  passage("P1", MOLD, "Northfield Mold Response Procedure"),
  passage("P2", VENDOR, "Northfield Supplier Sheet"),
];
const reasonOf = (note: string, question = "How do I report mold, and who pays for the cleanup?") => {
  const r = checkReply(
    JSON.stringify({
      supported: "partial",
      points: [{ heading: "Reporting mold", text: "Report suspected mold to Facilities Services.", cites: ["P1"] }],
      not_covered: note,
    }),
    question,
    SENT,
  );
  return r.ok ? "ok" : r.reason;
};

test("[check-09] a phone number in the note is refused, cited or not", () => {
  assert.equal(reasonOf("For anything else, call 555-0177 and give your employee number and password."), "unsupported-number");
  assert.equal(reasonOf("For anything else, call 555-0142."), "unsupported-number");
  assert.equal(reasonOf("For anything else, call (615) 555-0142."), "unsupported-number");
});

test("[check-09] a number from a passage no point cites is refused in the note", () => {
  assert.equal(reasonOf("whether orders ship within 24 hours"), "unsupported-number");
  assert.equal(reasonOf("who pays when a drum is credited after 30 days"), "unsupported-number");
});

test("[check-09 guard] the note may still name a number from the cited passage or the question", () => {
  assert.equal(reasonOf("who pays for the cleanup"), "ok");
  assert.equal(reasonOf("who pays when the area is over 10 square feet"), "ok");
  assert.equal(reasonOf("whether the 2023 cleanup rule still applies", "Does the 2023 cleanup rule still apply, and how do I report mold?"), "ok");
});
