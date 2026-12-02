// Written by Claude (big run, task fix-answers-101, Nov 30, 2026).
// Finding answers-101: a question about whether one person may go back to work
// stops before the model. When no prepared guide matches, the reply must still
// say who decides (a responsible supervisor), not "nothing found, try a
// forklift question". It must fail on run/integration (30deb8f).
// Names, places and documents are made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  answerFromTopics,
  EMERGENCY,
  needsIndividualDecision,
  RELATED_PASSAGES,
} from "../../src/lib/assistant/answer";
import { answerWithTrace } from "../../src/lib/assistant/service";
import { BUILTIN_CATALOG, catalogOf } from "../../src/lib/source-types";
import { fake } from "./_writer-fixtures";

const ONE_PERSON = [
  "Is Maria cleared to return to work after her concussion?",
  "Can my coworker return to work tomorrow after his surgery?",
];

test("a one-person clearance question with no guide says a supervisor decides", () => {
  for (const q of ONE_PERSON) {
    assert.equal(needsIndividualDecision(q), true, q);
    const a = answerFromTopics(q);
    assert.equal(a.outcome, "partial", q);
    assert.equal(a.answered, false, q);
    assert.match(a.message, /responsible supervisor must assess/, q);
    assert.ok(a.message.includes(EMERGENCY), q);
    assert.doesNotMatch(a.message, /forklift safety|could not establish an answer/, q);
  }
});

test("the same question stops before the model and keeps the supervisor line", async () => {
  const model = fake(() => {
    throw new Error("the model must not be called");
  });
  for (const q of ONE_PERSON) {
    const { answer } = await answerWithTrace(q, undefined, BUILTIN_CATALOG, model.transport, null);
    assert.match(answer.message, /responsible supervisor must assess/, q);
    assert.equal(answer.answered, false, q);
  }
  assert.equal(model.calls.length, 0);
});

const NORTHFIELD = catalogOf(
  [
    ...BUILTIN_CATALOG.documents,
    {
      id: "nf-rtw",
      title: "Northfield Return to Work Procedure",
      owner: "Northfield College (fictional)",
      dated: "1979 · version 1",
      url: "https://example.invalid/nf-rtw",
      credit: "Fictional text for tests.",
      origin: "upload",
      scope: "Fictional return-to-work procedure",
    },
  ],
  [
    ...BUILTIN_CATALOG.passages,
    {
      id: "nf-rtw-1",
      docId: "nf-rtw",
      label: "section 2",
      text: "A Northfield employee is cleared to return to work after a concussion only with a written physician release. Call the Northfield safety office at 555-0142 with questions.",
    },
  ],
);

test("with related passages, a one-person question shows them and the supervisor line", () => {
  const a = answerFromTopics(ONE_PERSON[0], undefined, NORTHFIELD);
  assert.equal(a.outcome, "partial");
  assert.equal(a.answered, false);
  assert.ok(a.evidence.length > 0, "the related passages are still shown");
  assert.match(a.message, /responsible supervisor must assess/);
  assert.ok(a.message.includes(EMERGENCY));
});

// Guards: what must not change.
test("a general unmatched question keeps the not-found reply", () => {
  const a = answerFromTopics("What colour is the Northfield library roof?");
  assert.equal(a.outcome, "unsupported");
  assert.match(a.message, /could not establish an answer/);
});

test("a general question with related passages keeps the related-passages reply", () => {
  const q = "What does Northfield require after a concussion?";
  assert.equal(needsIndividualDecision(q), false);
  const a = answerFromTopics(q, undefined, NORTHFIELD);
  assert.equal(a.outcome, "partial");
  assert.equal(a.message, RELATED_PASSAGES);
});

test("a one-person question that a guide matches keeps the guide and its warning", () => {
  const a = answerFromTopics("Can my forklift operator go back to work after his near miss?");
  assert.equal(a.outcome, "partial");
  assert.equal(a.method, "source-guide");
  assert.ok(a.sections.length > 0);
  assert.match(a.message, /individual's clearance to work .* responsible supervisor/);
});

test("a scope gap still wins over the clearance reply", () => {
  const a = answerFromTopics("Is Maria cleared to return to work in Ohio after her concussion?");
  assert.equal(a.outcome, "unsupported");
  assert.match(a.message, /jurisdiction/);
});
