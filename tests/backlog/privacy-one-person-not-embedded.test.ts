// Written by Claude (Dec 1, 2026). Found in the review of the privacy note
// (ux-207) on Dec 1, 2026. A decision about one person stops before the
// model and before the search by meaning when a model writes the answer
// (service.ts). With no model writing (no key, or the day's limit of model
// calls reached) and search by meaning on, such a question went on to the
// ranking by meaning whenever the keyword search found passages: its full
// text was sent to the embeddings service. Questions are made up; the
// passages are the bundled regulations.
import test from "node:test";
import assert from "node:assert/strict";
import { needsIndividualDecision } from "../../src/lib/assistant/answer";
import { answerWithTrace } from "../../src/lib/assistant/service";
import { memorySearch, standInEmbeddings, type EmbeddingProvider } from "../../src/lib/assistant/semantic";
import { BUILTIN_CATALOG } from "../../src/lib/source-types";
import { fake, full, point } from "./_writer-fixtures";

// Search by meaning with a stand-in provider that keeps every question it is sent.
async function listening() {
  const inner = standInEmbeddings();
  const questions: string[] = [];
  const provider: EmbeddingProvider = {
    id: inner.id,
    embed(texts, kind, signal) {
      if (kind === "query") questions.push(...texts);
      return inner.embed(texts, kind, signal);
    },
  };
  return { search: await memorySearch(provider, BUILTIN_CATALOG), questions };
}
const ONE_PERSON =
  "Is my operator okay to operate after refresher training and evaluation when the operator has been observed operating the vehicle in an unsafe manner?";
const ORDINARY = "How are batteries charged and changed?";

test("[priv-embed] with no model writing, a question about one person is not sent to the embeddings service", async () => {
  assert.equal(needsIndividualDecision(ONE_PERSON), true);
  const { search, questions } = await listening();
  const { answer, retrieval } = await answerWithTrace(ONE_PERSON, undefined, BUILTIN_CATALOG, null, search);
  assert.deepEqual(questions, [], "the question was sent to the embeddings service");
  assert.equal(retrieval, "keyword");
  // The message is the same as before. The passages shown are now the ones
  // the keyword search found: the same as when a model writes. (The ranking
  // by meaning used to add passages to them on this path.)
  assert.equal(answer.answered, false);
  assert.equal(answer.method, "source-search");
  assert.ok(answer.evidence.length > 0);
  assert.match(answer.message, /do not establish an individual's clearance to work/);
  const model = fake(full(point("Anything.", ["P1"], "x")));
  const withModel = await answerWithTrace(ONE_PERSON, undefined, BUILTIN_CATALOG, model.transport, search);
  assert.deepEqual(
    answer.evidence.map((e) => e.id),
    withModel.answer.evidence.map((e) => e.id),
  );
  assert.equal(answer.message, withModel.answer.message);
});

test("[priv-embed guard] with a model writing, a question about one person reaches neither the model nor the embeddings service", async () => {
  const { search, questions } = await listening();
  const model = fake(full(point("Anything.", ["P1"], "x")));
  const { answer } = await answerWithTrace(ONE_PERSON, undefined, BUILTIN_CATALOG, model.transport, search);
  assert.deepEqual(questions, []);
  assert.equal(model.calls.length, 0);
  assert.equal(answer.answered, false);
});

test("[priv-embed guard] with no model writing, an ordinary question is still ranked by meaning", async () => {
  assert.equal(needsIndividualDecision(ORDINARY), false);
  const { search, questions } = await listening();
  const { answer, retrieval } = await answerWithTrace(ORDINARY, undefined, BUILTIN_CATALOG, null, search);
  assert.deepEqual(questions, [ORDINARY]);
  assert.equal(retrieval, "hybrid");
  assert.equal(answer.method, "source-search");
});
