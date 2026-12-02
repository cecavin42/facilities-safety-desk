// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-check-question-not-proof.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: check-02. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// What the person typed is not proof. A number, amount, quotation or address
// that stands only in the question may be repeated back only to deny it ("the
// procedure does not give 30 days"). Made-up text only ("Northfield College").
import test from "node:test";
import assert from "node:assert/strict";
import { checkReply, type WriterPassage } from "../../src/lib/assistant/written-answer";

const MOLD =
  "Report suspected mold to Facilities Services at 555-0142 or facilities@northfield.example. Facilities inspects a reported area within 2 business days. Do not disturb visible mold. An area larger than 10 square feet is handled by a licensed contractor.";
const SENT: WriterPassage[] = [
  {
    tag: "P1",
    id: "p1",
    title: "Northfield Mold Response Procedure",
    publisher: "Northfield College (fictional)",
    dated: "Adopted March 3, 2025",
    label: "page 2",
    text: MOLD,
    upload: true,
  },
];
const reasonOf = (body: string, question: string) => {
  const r = checkReply(
    JSON.stringify({ supported: "full", points: [{ heading: "Mold", text: body, cites: ["P1"] }], not_covered: "" }),
    question,
    SENT,
  );
  return r.ok ? "ok" : r.reason;
};

test("[check-02] a deadline that only the question states is not supported by the question", () => {
  assert.equal(reasonOf("Yes. Facilities inspects a reported area within 30 days.", "Is the mold deadline 30 days?"), "unsupported-number");
  assert.equal(reasonOf("You have 30 days to report it.", "I heard we have 30 days to report mold, right?"), "unsupported-number");
  assert.equal(reasonOf("Yes, you have thirty days, and you do not need a form.", "Do we have thirty days to report mold?"), "unsupported-number");
  assert.equal(reasonOf("Report it no later than 30 days after you see it.", "Is the mold deadline 30 days?"), "unsupported-number");
});

test("[check-02] a phone number, address or quotation that only the question holds is not supported by it", () => {
  assert.equal(reasonOf("Call 555-0199 to report mold.", "Do I call 555-0199 to report mold?"), "unsupported-number");
  assert.equal(reasonOf("Email mold@northfield.example.", "Is mold@northfield.example the address for mold?"), "unsupported-contact");
  assert.equal(reasonOf("Use https://northfield.example/mold-form.", "Is the form at https://northfield.example/mold-form?"), "unsupported-contact");
  assert.equal(
    reasonOf('The procedure says "every staff member may remove small mold".', 'Does the rule say "every staff member may remove small mold"?'),
    "unsupported-quote",
  );
});

test("[check-02 guard] what the question holds may still be repeated back to deny it", () => {
  assert.equal(reasonOf("The procedure does not give 30 days; it gives 2 business days.", "Is the mold deadline 30 days?"), "ok");
  assert.equal(reasonOf("Facilities inspects within 2 business days, not 30 days.", "Is the mold deadline 30 days?"), "ok");
  assert.equal(reasonOf("The procedure doesn't list 555-0199; call 555-0142.", "Do I call 555-0199 to report mold?"), "ok");
  assert.equal(
    reasonOf('The procedure never says "every staff member may remove small mold".', 'Does the rule say "every staff member may remove small mold"?'),
    "ok",
  );
});

test("[check-02] denying an address or quotation once does not let a later repeat of it through", () => {
  assert.equal(
    reasonOf("The procedure does not list mold@northfield.example. Write to mold@northfield.example for a copy.", "Is mold@northfield.example the address for mold?"),
    "unsupported-contact",
  );
  assert.equal(
    reasonOf('The procedure never says "every staff member may remove small mold". Yes, "every staff member may remove small mold".', 'Does the rule say "every staff member may remove small mold"?'),
    "unsupported-quote",
  );
  assert.equal(reasonOf("The procedure does not say 30 days. Report it within 30 days.", "Is the mold deadline 30 days?"), "unsupported-number");
});

test("[check-02 guard] a number both the question and the cited passage hold passes as before", () => {
  assert.equal(reasonOf("Yes. Facilities inspects within 2 business days.", "Does Facilities inspect within 2 business days?"), "ok");
});
