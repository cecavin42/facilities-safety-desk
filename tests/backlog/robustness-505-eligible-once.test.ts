// robustness-505: one question worked out which passages may be searched
// (eligiblePassages, a documents.find per passage) up to six times: in every
// answerFromTopics call, in both passagesForWriter calls and in the ranking by
// meaning. Written by Claude (fix-robustness-505, Nov 30, 2026). Every text is
// invented (Northfield). Tests marked [guard] pass before and after the fix.
import test from "node:test";
import assert from "node:assert/strict";
import { answerWithTrace } from "../../src/lib/assistant/service";
import { memorySearch, standInEmbeddings } from "../../src/lib/assistant/semantic";
import { WriterError } from "../../src/lib/assistant/written-answer";
import { CATALOG, fake, full, point, reply } from "./_writer-fixtures";

// The catalog's passages, with a count of how often the list is filtered.
// Only eligiblePassages filters it for a question with one part.
function counted() {
  const passages = [...CATALOG.passages];
  const count = { runs: 0 };
  const filter = passages.filter;
  Object.defineProperty(passages, "filter", {
    value(this: typeof passages, ...args: Parameters<typeof filter>) {
      count.runs++;
      return filter.apply(this, args);
    },
  });
  return { catalog: { ...CATALOG, passages }, count };
}

// The hospitalization guide matches, the uploaded injury guide is on top, so
// the guide is set aside and the question goes to the model.
const SET_ASIDE = "Who does the supervisor report to when an employee is admitted to a hospital?";
const SAME = [["admitted", "hospitalized", "hospital"]];

test("[robustness-505] a question whose guide is set aside, with search by meaning on, works out the searchable passages once", async () => {
  const { catalog, count } = counted();
  const search = await memorySearch(standInEmbeddings(SAME), catalog);
  const model = fake(full(point("The supervisor calls within 9 days.", ["P1"], "Who to call")));
  const { retrieval } = await answerWithTrace(SET_ASIDE, undefined, catalog, model.transport, search);
  assert.equal(retrieval, "hybrid", "search by meaning took part");
  assert.equal(model.calls.length, 1);
  assert.equal(count.runs, 1, `eligiblePassages ran ${count.runs} times`);
});

test("[robustness-505] keywords only: the searchable passages are worked out once", async () => {
  const { catalog, count } = counted();
  const model = fake(full(point("The supervisor calls within 9 days.", ["P1"], "Who to call")));
  await answerWithTrace(SET_ASIDE, undefined, catalog, model.transport, null);
  assert.equal(count.runs, 1, `eligiblePassages ran ${count.runs} times`);
});

test("[robustness-505 guard] with search by meaning on, the set-aside guide still never comes back, and the same passages reach the model", async () => {
  for (const make of [
    () => fake(reply({ supported: "none", points: [], not_covered: "" })),
    () =>
      fake(() => {
        throw new WriterError("timeout");
      }),
    () => fake(full(point("The supervisor calls within 9 days.", ["P1"], "Who to call"))),
  ]) {
    const { catalog } = counted();
    const search = await memorySearch(standInEmbeddings(SAME), catalog);
    const model = make();
    const { answer, retrieval } = await answerWithTrace(SET_ASIDE, undefined, catalog, model.transport, search);
    assert.equal(retrieval, "hybrid");
    assert.equal(model.calls.length, 1);
    assert.deepEqual(answer.sections, []);
    assert.equal(answer.answered, false);
    // The plain catalog (no counting) sends the model the same passages.
    const plain = make();
    await answerWithTrace(SET_ASIDE, undefined, CATALOG, plain.transport, await memorySearch(standInEmbeddings(SAME), CATALOG));
    assert.deepEqual(model.calls[0], plain.calls[0]);
  }
});

test("[robustness-505 guard] a question with no searchable passage still gets the honest answer without the model", async () => {
  const { catalog } = counted();
  const model = fake(full(point("Anything.", ["P1"], "x")));
  const { answer } = await answerWithTrace("hello there", undefined, catalog, model.transport, null);
  assert.equal(model.calls.length, 0);
  assert.equal(answer.answered, false);
});
