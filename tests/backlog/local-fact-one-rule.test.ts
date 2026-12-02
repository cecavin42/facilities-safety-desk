// robustness-501: the "local fact" rule (chemical spill, safety data sheet,
// who holds a post) must be one rule. With no uploaded documents, a question
// that hides every bundled passage (LOCAL_FACT) must get the specific decline
// from scopeGap, not the generic "could not establish an answer" reply.
// Invented fixtures only (Northfield, 555-01xx, 1979). Written by Claude.
import assert from "node:assert/strict";
import test from "node:test";
import { answerFromTopics, scopeGap } from "../../src/lib/assistant/answer";
import { BUILTIN_CATALOG, LOCAL_FACT } from "../../src/lib/source-types";

const LOCAL_QUESTIONS = [
  "How do I handle a spill of bleach in the Northfield storeroom?",
  "How do we neutralize a battery leak?",
  "Who do I call after a spill near the acid cabinet?",
  "How do I clean up spilled acetone in building 1979?",
  "Where is the SDS for the Northfield floor cleaner?",
  "What is the contact number for the Northfield safety office, 555-0142?",
  "Who is the current safety director?",
];

// Guards: these must keep reaching the bundled documents.
const GENERAL_QUESTIONS = [
  "How often does a forklift need inspection?",
  "How soon must a work-related hospitalization be reported in Tennessee?",
];

test("robustness-501: every LOCAL_FACT question gets the specific decline when nothing is uploaded", () => {
  for (const q of LOCAL_QUESTIONS) {
    assert.ok(LOCAL_FACT.test(q), `fixture is a local fact: ${q}`);
    assert.match(scopeGap(q, false) ?? "", /^That needs a Lipscomb procedure/, q);
    const result = answerFromTopics(q, undefined, BUILTIN_CATALOG);
    assert.equal(result.answered, false, q);
    assert.match(result.message, /safety data sheet/, q);
    assert.doesNotMatch(result.message, /could not establish an answer/, q);
  }
});

test("robustness-501: scopeGap(q, false) declines whenever LOCAL_FACT hides the bundled passages", () => {
  const drift = [...LOCAL_QUESTIONS, ...GENERAL_QUESTIONS].filter(
    (q) => LOCAL_FACT.test(q) && scopeGap(q, false) === undefined,
  );
  assert.deepEqual(drift, []);
});

test("robustness-501 guard: general questions still reach the bundled documents", () => {
  for (const q of GENERAL_QUESTIONS) {
    assert.equal(LOCAL_FACT.test(q), false, q);
    assert.equal(scopeGap(q, false), undefined, q);
    assert.equal(answerFromTopics(q).answered, true, q);
  }
});

test("robustness-501 guard: with uploaded documents the local-fact decline does not apply", () => {
  for (const q of LOCAL_QUESTIONS) assert.equal(scopeGap(q, true), undefined, q);
});

test("robustness-501 guard: naming the campus with no uploads still gets the specific decline", () => {
  assert.match(scopeGap("What is our campus procedure for a forklift?", false) ?? "", /^That needs a Lipscomb procedure/);
});
