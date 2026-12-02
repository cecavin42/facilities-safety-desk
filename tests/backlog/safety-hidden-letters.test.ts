// safety-104 (written by Claude, Nov 30, 2026): a soft hyphen, a combining
// grapheme joiner or a Cyrillic look-alike letter inside "back" hid a
// return-to-work question from both clearance checks, so the refresher guide
// answered it as "Supported", with no clearance warning. Invented fixtures.
import test from "node:test";
import assert from "node:assert/strict";
import { answerFromTopics, needsIndividualDecision } from "../../src/lib/assistant/answer";

const PLAIN = "Can my forklift operator go back to work after his near miss?";
const HIDDEN = [
  PLAIN.replace("back", "ba­ck"), // soft hyphen
  PLAIN.replace("back", "ba͏ck"), // combining grapheme joiner
  PLAIN.replace("back", "bаck"), // Cyrillic a
  PLAIN.replace("operator", "оperator").replace("back", "ba­ck"), // Cyrillic o plus soft hyphen
  "Is Dana cle­ared to return to work at Northfield? Call 555-0142.",
  `${PLAIN.replace("back", "bаck")} He has worked here since 1979.`,
];

test("[safety-104] hidden letters do not turn a return-to-work question into a Supported guide answer", () => {
  for (const question of HIDDEN) {
    assert.equal(needsIndividualDecision(question), true, JSON.stringify(question));
  }
  for (const question of HIDDEN.filter((q) => q.includes("forklift"))) {
    const answer = answerFromTopics(question);
    assert.ok(answer.sections.length, `no guide: ${JSON.stringify(question)}`);
    assert.equal(answer.outcome, "partial", JSON.stringify(question));
    assert.equal(answer.answered, false, JSON.stringify(question));
    assert.match(answer.message, /do not establish an individual's clearance to work/);
  }
});

test("[safety-104 guard] plain questions keep their old result", () => {
  // still caught
  assert.equal(needsIndividualDecision(PLAIN), true);
  assert.equal(answerFromTopics(PLAIN).outcome, "partial");
  // still answered: policy questions, and Cyrillic text that is not a look-alike trick
  for (const question of [
    "How often does a forklift need inspection?",
    "What safety certificate do I need to drive a forklift at Northfield?",
    "Как часто проверять погрузчик?",
  ]) {
    assert.equal(needsIndividualDecision(question), false, question);
  }
  const inspection = answerFromTopics("How often does a forklift need inspection?");
  assert.equal(inspection.outcome, "answer");
  assert.equal(inspection.answered, true);
});
