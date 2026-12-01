// Written by Claude (big run, task fix-answers-201, Nov 30, 2026). Finding
// answers-201, backlog row check-02: the answer check used the question as
// proof, so a number, quotation or address the asker typed passed as if a
// cited passage held it. These are the finding's own probe cases.
// Made-up text only ("Northfield", 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { checkReply, type WriterPassage } from "../../src/lib/assistant/written-answer";

const SENT: WriterPassage[] = [
  {
    tag: "P1",
    id: "p1",
    title: "Northfield Injury Reporting Procedure",
    publisher: "Northfield College (fictional)",
    dated: "Adopted May 1, 1979",
    label: "page 4",
    text: "Report an injury to your supervisor within 24 hours. Call Safety Services at 555-0117 or write to safety@northfield.example. Lockout must be applied before any repair.",
    upload: true,
  },
];
const reasonOf = (body: string, question: string, heading = "Injury") => {
  const r = checkReply(
    JSON.stringify({ supported: "full", points: [{ heading, text: body, cites: ["P1"] }], not_covered: "" }),
    question,
    SENT,
  );
  return r.ok ? "ok" : r.reason;
};

test("[answers-201] a figure only the question holds is not proof", () => {
  assert.equal(reasonOf("You have 90 days to report an injury.", "We have 90 days to report an injury, right?"), "unsupported-number");
  assert.equal(reasonOf("Report it", "We have 90 days to report an injury, right?", "90 days"), "unsupported-number");
  assert.equal(reasonOf("Call 555-0188 to report an injury.", "Is 555-0188 the injury line?"), "unsupported-number");
});

test("[answers-201] a quotation only the question holds is not proof", () => {
  assert.equal(
    reasonOf('The procedure says "lockout may be skipped for quick jobs".', 'Does the rule say "lockout may be skipped for quick jobs"?'),
    "unsupported-quote",
  );
});

test("[answers-201] an address only the question holds is not proof", () => {
  assert.equal(
    reasonOf("Write to injury@northfield-safety.example.", "Is injury@northfield-safety.example where I report an injury?"),
    "unsupported-contact",
  );
});

test("[answers-201 guard] what the cited passage holds still passes", () => {
  assert.equal(reasonOf("Report an injury within 24 hours.", "We have 90 days to report an injury, right?"), "ok");
  assert.equal(reasonOf("Call 555-0117 or write to safety@northfield.example.", "Who do I tell about an injury?"), "ok");
  assert.equal(reasonOf('The procedure says "lockout must be applied before any repair".', "Can I skip lockout?"), "ok");
  assert.equal(reasonOf("See page 4 of the procedure adopted May 1, 1979.", "Where is the injury rule?"), "ok");
});

test("[answers-201 guard] a reply may still repeat the question's figure to deny it", () => {
  assert.equal(reasonOf("It is not 90 days; report an injury within 24 hours.", "We have 90 days to report an injury, right?"), "ok");
  assert.equal(reasonOf("The procedure does not give 90 days. It gives 24 hours.", "We have 90 days to report an injury, right?"), "ok");
});
