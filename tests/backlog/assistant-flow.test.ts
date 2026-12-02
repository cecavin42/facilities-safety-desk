// Backlog tests for the assistant's flow (which documents are searched, what
// comes back after a failed or withheld AI answer). Written by Claude (task 06,
// Nov 28, 2026) from test cases the local branch forrest/quality-pass added to
// tests/source-catalog.test.ts and tests/assistant-claude.test.ts. Every text
// is made up. Each test fails on the live code (0f07525) for the reason in its
// name; tests marked [guard] pass there and must keep passing.
// Rows: gate-02, gate-16, gate-17 in 06_overhaul_backlog/BACKLOG.md.
import test from "node:test";
import assert from "node:assert/strict";
import { answerFromTopics } from "../../src/lib/assistant/answer";
import { answerWithTrace } from "../../src/lib/assistant/service";
import { BUILTIN_CATALOG, catalogOf, eligiblePassages } from "../../src/lib/source-types";
import { WriterError } from "../../src/lib/assistant/written-answer";
import { CATALOG, fake, full, point, reply } from "./_writer-fixtures";

const WITH_HANDBOOK = catalogOf(
  [
    ...BUILTIN_CATALOG.documents,
    {
      id: "nf-handbook",
      title: "Northfield Staff Handbook",
      owner: "Northfield College (fictional)",
      dated: "2026 edition · version 1",
      url: "https://example.invalid/handbook",
      credit: "Fictional text for tests.",
      origin: "upload",
    },
  ],
  [
    ...BUILTIN_CATALOG.passages,
    {
      id: "nf-handbook-1",
      docId: "nf-handbook",
      label: "page 12",
      text: "The federal Family and Medical Leave Act gives eligible employees unpaid leave. Ask Human Resources for the medical leave form.",
    },
    {
      id: "nf-handbook-2",
      docId: "nf-handbook",
      label: "page 37",
      text: "An employee hurt at work in Tennessee tells a supervisor at once and completes the college accident report by the next business day.",
    },
    {
      id: "nf-handbook-3",
      docId: "nf-handbook",
      label: "page 40",
      text: "Safety data sheets for every chemical are kept in the Facilities office. The safety office phone number is 615-555-0100.",
    },
  ],
);
const fromHandbook = (question: string) =>
  eligiblePassages(question, WITH_HANDBOOK).some((p) => p.docId === "nf-handbook");

test("[gate-02] the organisation's own documents are searched whatever regulation a question names", () => {
  for (const question of [
    "What federal law covers family and medical leave here?",
    "Does OSHA require a medical leave form?",
    "Under Tennessee rules, how do I report an injury at work?",
    "What does the CFR say about the medical leave form?",
  ])
    assert.ok(fromHandbook(question), question);
});

test("[gate-02] 'OSHA' alone does not hide the Tennessee reporting rule or its guide", () => {
  const question = "When do I have to report a hospitalization to OSHA?";
  assert.ok(eligiblePassages(question, WITH_HANDBOOK).some((p) => p.docId === "tn-0800-01-03-05"));
  assert.deepEqual(
    answerFromTopics(question, undefined, WITH_HANDBOOK).sections.map((s) => s.id),
    ["hospital"],
  );
});

test("[gate-02] naming the campus does not hide the regulations or the guides", () => {
  assert.deepEqual(
    answerFromTopics("How often does a forklift need inspection at our campus?", undefined, WITH_HANDBOOK).sections.map(
      (s) => s.id,
    ),
    ["inspection"],
  );
  assert.ok(
    eligiblePassages("How often does a forklift need inspection on this campus?", WITH_HANDBOOK).some(
      (p) => p.docId === "cfr-1910-178",
    ),
  );
});

test("[gate-02 guard] a question for a local fact is answered from the organisation's own documents only", () => {
  for (const question of [
    "What is the phone number of the safety office?",
    "Where is the safety data sheet for the floor cleaner?",
    "Who is the current safety director?",
  ]) {
    const eligible = eligiblePassages(question, WITH_HANDBOOK);
    assert.ok(eligible.length > 0 && eligible.every((p) => p.docId === "nf-handbook"), question);
  }
});

test("[gate-16] a guide set aside for the organisation's own passage never comes back after the model says none, fails or is withheld", async () => {
  // The hospitalization guide matches, the uploaded injury guide is on top, so
  // the question goes to the model. If the model then says "none", fails, or
  // its reply is withheld, the person must not get the guide after all.
  const question = "Who does the supervisor report to when an employee is admitted to a hospital?";
  for (const model of [
    fake(reply({ supported: "none", points: [], not_covered: "" })),
    fake(() => {
      throw new WriterError("timeout");
    }),
    fake(full(point("The supervisor calls within 9 days.", ["P1"], "Who to call"))),
  ]) {
    const { answer } = await answerWithTrace(question, undefined, CATALOG, model.transport);
    assert.equal(model.calls.length, 1);
    assert.deepEqual(answer.sections, [], JSON.stringify(answer.sections.map((s) => s.id)));
    assert.equal(answer.answered, false);
  }
});

test("[gate-17] after a withheld or failed AI answer, the passages the notice speaks of are on the page", async () => {
  // The page's own search wants half of the question; the model is sent
  // passages that share a third. So a question can reach the model while the
  // page's search alone finds nothing.
  const question = "Does the choice of provider form need a signature from my department chair and the dean?";
  assert.equal(answerFromTopics(question, undefined, CATALOG).evidence.length, 0);
  for (const model of [
    fake(full(point("Bring the form within 9 days.", ["P1"], "The form"))),
    fake(() => {
      throw new WriterError("timeout");
    }),
  ]) {
    const { answer } = await answerWithTrace(question, undefined, CATALOG, model.transport);
    assert.equal(model.calls.length, 1);
    assert.match(answer.notice!, /passages are shown instead|shows the matching passages instead/);
    assert.ok(answer.evidence.length > 0 && answer.evidence.length <= 3, String(answer.evidence.length));
    assert.equal(answer.outcome, "partial");
    assert.equal(answer.answered, false);
    assert.equal(answer.method, "source-search");
  }
});
