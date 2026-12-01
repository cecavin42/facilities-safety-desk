// wiring-107 / backlog row priv-02 (written by Claude, Nov 30, 2026).
// A question turned away as personal (pay, medical, a decision about one
// person) must not be listed word for word to Safety managers under the
// unanswered questions. It is still counted. Invented fixtures only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { assistantWindow } from "../src/lib/analytics";
import { answerFromTopics, logRule } from "../src/lib/assistant/answer";

const now = new Date("2026-11-03T12:00:00Z");
const MEDICAL =
  "My doctor at Northfield Clinic (555-0100) put me on medication, should I take ibuprofen with it?";
const PAY = "How much do forklift operators at Northfield get paid since 1979?";
const PERSON = "Is Dana cleared to return to work after her concussion?";
const GAP = "How do I report mold in Northfield Hall?";

test("a question turned away as pay or medical is logged with that reason", () => {
  for (const q of [MEDICAL, PAY]) {
    const answer = answerFromTopics(q);
    assert.equal(answer.answered, false, q);
    assert.equal(logRule(q, answer), "pay-medical", q);
  }
});

test("a decision about one person is logged as such; ordinary questions keep no reason", () => {
  assert.equal(logRule(PERSON, answerFromTopics(PERSON)), "individual");
  // Guards: an ordinary question, answered or not, names no reason, so it
  // stays in the review list as before.
  for (const q of ["How often does a forklift need inspection?", GAP])
    assert.equal(logRule(q, answerFromTopics(q)), null, q);
});

test("personal questions are counted but not listed to managers; a gap in the documents still is", () => {
  const result = assistantWindow(
    [
      { question: MEDICAL, answered: false, askedAt: "2026-11-02T10:00:00Z", scopeRule: "pay-medical" },
      { question: PERSON, answered: false, askedAt: "2026-11-02T11:00:00Z", scopeRule: "individual" },
      { question: GAP, answered: false, askedAt: "2026-11-02T12:00:00Z", scopeRule: null },
      { question: GAP, answered: false, askedAt: "2026-11-02T12:30:00Z" },
      { question: "How often does a forklift need inspection?", answered: true, askedAt: "2026-11-02T13:00:00Z", scopeRule: null },
    ],
    now,
  );
  // Still in the chart and the answered share: they were not answered.
  assert.equal(result.selected.length, 5);
  assert.equal(result.answered, 1);
  assert.equal(result.weeks.at(-1)!.values[1], 4);
  // Only the gap in the documents is listed; rows without the new field
  // (older log rows) are listed as before.
  assert.deepEqual(result.declined, [[GAP, 2]]);
  const listed = JSON.stringify(result.declined);
  for (const words of ["555-0100", "ibuprofen", "Dana"])
    assert.ok(!listed.includes(words), `${words} is shown to managers`);
});
