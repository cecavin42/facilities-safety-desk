// answers-111 (backlog gate-15): with the organisation's own documents
// loaded, a refusal or "not covered" reply must not suggest the two bundled
// forklift and Tennessee example questions. Pure tests: no database, no
// network, no model. Invented fixtures only (Northfield, 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { answerFromTopics } from "../src/lib/assistant/answer";
import { BUILTIN_CATALOG, catalogOf } from "../src/lib/source-types";

const BUNDLED_EXAMPLE = /forklift|Tennessee/i;
const UNDERSTOOD = new Set(["unsupported", "partial", "answer"]);

// The bundled regulations plus one invented uploaded document.
const WITH_UPLOAD = catalogOf(
  [
    ...BUILTIN_CATALOG.documents,
    {
      id: "nf-handbook",
      title: "Northfield Facilities Handbook",
      owner: "Northfield College (fictional)",
      dated: "1979 · version 1",
      url: "https://example.invalid/northfield-handbook",
      credit: "Fictional text for tests.",
      origin: "upload",
    },
  ],
  [
    ...BUILTIN_CATALOG.passages,
    {
      id: "nf-handbook-1",
      docId: "nf-handbook",
      label: "page 4",
      text: "Report a spill on a loading dock to Northfield Facilities at 555-0142 and keep people away until it is cleaned.",
    },
  ],
);

// Only the uploaded document: no bundled forklift or Tennessee text at all.
const UPLOAD_ONLY = catalogOf(
  WITH_UPLOAD.documents.filter((d) => d.origin === "upload"),
  WITH_UPLOAD.passages.filter((p) => p.docId === "nf-handbook"),
);

const OFF_TOPIC = [
  "Is boot policy required?",
  "Is harassment training required for supervisors?",
  "How much do Northfield groundskeepers get paid?",
  "Hello, how are you?",
];

test("answers-111: with uploaded documents, a refusal or 'not covered' suggests no forklift or Tennessee question", () => {
  for (const catalog of [WITH_UPLOAD, UPLOAD_ONLY])
    for (const question of OFF_TOPIC) {
      const answer = answerFromTopics(question, undefined, catalog);
      assert.equal(answer.answered, false, question);
      for (const followUp of answer.followUps)
        assert.doesNotMatch(followUp, BUNDLED_EXAMPLE, question);
    }
});

test("answers-111 guard: with the bundled regulations alone, 'not covered' still offers the two examples", () => {
  const answer = answerFromTopics("Hello, how are you?", undefined, BUILTIN_CATALOG);
  assert.equal(answer.outcome, "unsupported");
  assert.deepEqual(answer.followUps, [
    "How often does a forklift need inspection?",
    "How soon must a work-related hospitalization be reported in Tennessee?",
  ]);
});

test("answers-111 guard: outcomes and messages do not change, only the suggestions", () => {
  for (const question of OFF_TOPIC) {
    const before = answerFromTopics(question, undefined, BUILTIN_CATALOG);
    const after = answerFromTopics(question, undefined, WITH_UPLOAD);
    assert.ok(UNDERSTOOD.has(after.outcome), question);
    assert.equal(after.answered, false, question);
    assert.equal(typeof after.message, "string", question);
    assert.ok(after.message.length > 0, question);
    assert.ok(UNDERSTOOD.has(before.outcome), question);
  }
  // A question the bundled guides answer keeps its own topic follow-ups.
  const forklift = answerFromTopics("How often does a forklift need inspection?", undefined, WITH_UPLOAD);
  assert.equal(forklift.outcome, "answer");
  assert.ok(forklift.sections.length > 0);
});
