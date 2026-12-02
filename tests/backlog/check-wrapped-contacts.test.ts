// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-check-wrapped-contacts.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: check-01. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// A phone number or web address that the document prints across a line break,
// or in another usual form, is still the document's own; a link cut off at the
// line break is not. Made-up text only ("Northfield College", 555 numbers).
import test from "node:test";
import assert from "node:assert/strict";
import { checkReply, type WriterPassage } from "../../src/lib/assistant/written-answer";

const passage = (text: string): WriterPassage => ({
  tag: "P1",
  id: "p1",
  title: "Northfield Campus Safety Guide",
  publisher: "Northfield College (fictional)",
  dated: "2026 edition",
  label: "page 6",
  text,
  upload: true,
});
const reasonOf = (body: string, text: string) => {
  const r = checkReply(
    JSON.stringify({ supported: "full", points: [{ heading: "Where to look", text: body, cites: ["P1"] }], not_covered: "" }),
    "Where do I report a safety concern?",
    [passage(text)],
  );
  return r.ok ? "ok" : r.reason;
};

const WRAPPED_LINK =
  "Concerns can be reported online at https://northfield.example/safety-\nform or in person at the Campus Safety office in Example Hall, which is open on weekdays.";

test("[check-01] a web address the document wraps after a hyphen passes whole", () => {
  assert.equal(reasonOf("Report it at https://northfield.example/safety-form.", WRAPPED_LINK), "ok");
});

test("[check-01] the first line of a wrapped web address alone is a dead link and is held back", () => {
  assert.equal(reasonOf("Report it at https://northfield.example/safety-", WRAPPED_LINK), "unsupported-contact");
  assert.equal(reasonOf("Report it at https://northfield.example/safety-.", WRAPPED_LINK), "unsupported-contact");
});

test("[check-01] an e-mail address the document wraps is still the document's own", () => {
  const text = "Write to the office at campus.safety@north\nfield.example with the date, the place and what you saw, and keep a copy for your own records.";
  assert.equal(reasonOf("Write to campus.safety@northfield.example.", text), "ok");
  assert.equal(reasonOf("Write to safety@northfield.example.", text), "unsupported-contact");
});

test("[check-01] a phone number the document wraps after a hyphen passes whole", () => {
  const text = "To ask for a copy of the daily fire log, call the Department of Campus Safety at 615-555-\n0100 during office hours, or visit the front desk of Example Hall.";
  assert.equal(reasonOf("Call the Department of Campus Safety at 615-555-0100.", text), "ok");
  // Still not a different number.
  assert.equal(reasonOf("Call the Department of Campus Safety at 615-555-0199.", text), "unsupported-number");
});

test("[check-01] a ten-digit phone number printed with parentheses or dots matches the same number with hyphens", () => {
  const text = "Campus Safety can be reached at (615) 555-0100 at any hour of the day or night, and the dispatcher sends an officer to any building on campus.";
  assert.equal(reasonOf("Call Campus Safety at 615-555-0100.", text), "ok");
  assert.equal(reasonOf("Call Campus Safety at (615) 555-0100.", text), "ok");
  assert.equal(reasonOf("Call Campus Safety at 615.555.0100.", text), "ok");
  const hyphens = "Campus Safety can be reached at 615-555-0100 at any hour of the day or night, and the dispatcher sends an officer to any building on campus.";
  assert.equal(reasonOf("Call Campus Safety at (615) 555-0100.", hyphens), "ok");
  // Another number in the same form is still held back.
  assert.equal(reasonOf("Call Campus Safety at (615) 555-0142.", text), "unsupported-number");
  assert.equal(reasonOf("Call Campus Safety at (616) 555-0100.", text), "unsupported-number");
});
