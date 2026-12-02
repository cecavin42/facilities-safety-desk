// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-check-denied-number.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: check-02. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// A number that only the question holds may be repeated back only where the
// reply denies that number itself ("not 30 days", "does not give 30 days"). A
// negative word elsewhere in the clause ("Do not wait more than 30 days",
// "if you can't reach the office") does not make it a denial.
// Made-up text only ("Northfield College").
import test from "node:test";
import assert from "node:assert/strict";
import { checkReply, type WriterPassage } from "../../src/lib/assistant/written-answer";

const SENT: WriterPassage[] = [
  {
    tag: "P1",
    id: "p1",
    title: "Northfield Mold Response Procedure",
    publisher: "Northfield College (fictional)",
    dated: "Adopted March 3, 2025",
    label: "page 2",
    text: "Report suspected mold to Facilities Services at 555-0142. Facilities inspects a reported area within 2 business days. Do not disturb visible mold.",
    upload: true,
  },
];
const QUESTION = "We have 30 days, right?";
const reasonOf = (body: string, question = QUESTION) => {
  const r = checkReply(
    JSON.stringify({ supported: "full", points: [{ heading: "Mold", text: body, cites: ["P1"] }], not_covered: "" }),
    question,
    SENT,
  );
  return r.ok ? "ok" : r.reason;
};

test("[check-02] a negative word elsewhere in the clause does not deny the number", () => {
  assert.equal(reasonOf("Yes. Do not wait more than 30 days to report it."), "unsupported-number");
  assert.equal(reasonOf("Report within 30 days if you can't reach the office."), "unsupported-number");
  assert.equal(reasonOf("Never wait; report within 30 days."), "unsupported-number");
  assert.equal(reasonOf("You have 30 days, and nobody may disturb visible mold."), "unsupported-number");
});

test("[check-02 guard] a reply that denies the number itself still passes", () => {
  assert.equal(reasonOf("No. It is not 30 days; Facilities inspects within 2 business days."), "ok");
  assert.equal(reasonOf("Facilities inspects within 2 business days, not 30 days."), "ok");
  assert.equal(reasonOf("The procedure does not give 30 days. It gives 2 business days."), "ok");
  assert.equal(reasonOf("The procedure isn't 30 days: Facilities inspects within 2 business days."), "ok");
  assert.equal(reasonOf("Facilities inspects within 2 business days rather than 30 days."), "ok");
});
