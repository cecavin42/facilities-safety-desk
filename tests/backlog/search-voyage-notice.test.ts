// Written by Claude (big run, task fix-ux-206, Nov 30, 2026). Finding ux-206.
// The assistant page says "your question is sent to Voyage AI" only while a
// question can be sent. It used to need every passage of the catalog to have a
// vector, but a question is sent when every passage ELIGIBLE for it has one: a
// phone-number question searches the uploaded documents only. So with one
// bundled regulation not yet indexed, the page hid the notice while such a
// question still went to the provider. Stand-ins only; all text is made up
// ("Northfield", 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import {
  memorySearch,
  questionsMayBeSent,
  semanticRanking,
  standInEmbeddings,
  type EmbeddingProvider,
} from "../../src/lib/assistant/semantic";
import { catalogOf } from "../../src/lib/source-types";

const doc = (id: string, title: string, origin: string) => ({
  id,
  title,
  owner: "Northfield (fictional)",
  dated: "1979",
  url: "https://example.invalid/" + id,
  credit: "Fictional text for tests.",
  origin,
  scope: "Fictional policy",
});
const CATALOG = catalogOf(
  [
    doc("nf-mold", "Northfield Mold Procedure", "upload"),
    doc("nf-phones", "Northfield Phone List", "upload"),
    doc("tn-0800-01-03-05", "Fictional state rule", "bundled"),
  ],
  [
    {
      id: "mold-1",
      docId: "nf-mold",
      label: "page 1",
      text: "Report suspected mold in any room of Example Hall to Northfield Facilities. Facilities inspects the area within two business days and posts a notice.",
    },
    {
      id: "phones-1",
      docId: "nf-phones",
      label: "page 1",
      text: "The Northfield Facilities phone number is 555-0100. The Northfield front desk phone number is 555-0101, staffed since 1979.",
    },
    {
      id: "rule-1",
      docId: "tn-0800-01-03-05",
      label: "section 1",
      text: "An employer reports a work-related fatality to the state within eight hours and an in-patient hospitalization within twenty-four hours.",
    },
  ],
);
const PHONE_QUESTION = "What is the Northfield Facilities phone number?";

function counting(inner: EmbeddingProvider) {
  const calls: string[] = [];
  const provider: EmbeddingProvider = {
    id: inner.id,
    async embed(texts, kind, signal) {
      calls.push(texts[0]);
      return inner.embed(texts, kind, signal);
    },
  };
  return { provider, calls };
}

async function searchWith(drop: string[]) {
  const complete = await memorySearch(standInEmbeddings(), CATALOG);
  const stored = new Map(await complete.vectors(CATALOG));
  for (const id of drop) stored.delete(id);
  const { provider, calls } = counting(standInEmbeddings());
  return { search: { provider, timeoutMs: 2500, vectors: async () => stored }, calls };
}

test("[ux-206] a regulation without a vector: the question is sent, so the notice must show", async () => {
  const { search, calls } = await searchWith(["rule-1"]);
  const ranking = await semanticRanking(PHONE_QUESTION, CATALOG, search);
  assert.ok(ranking, "the phone question is ranked by meaning");
  assert.equal(calls.length, 1, "the question went to the provider");
  assert.equal(await questionsMayBeSent(CATALOG, search), true);
});

test("[ux-206] guard: a complete index still shows the notice", async () => {
  const { search } = await searchWith([]);
  assert.equal(await questionsMayBeSent(CATALOG, search), true);
});

test("[ux-206] guard: with no vector at all nothing is sent and no notice is shown", async () => {
  const { search, calls } = await searchWith(["mold-1", "phones-1", "rule-1"]);
  assert.equal(await semanticRanking(PHONE_QUESTION, CATALOG, search), undefined);
  assert.equal(calls.length, 0);
  assert.equal(await questionsMayBeSent(CATALOG, search), false);
});

test("[ux-206] guard: an uploaded passage without a vector still keeps the phone question local", async () => {
  const { search, calls } = await searchWith(["phones-1"]);
  assert.equal(await semanticRanking(PHONE_QUESTION, CATALOG, search), undefined);
  assert.equal(calls.length, 0, "keyword search answers alone, nothing is sent");
});

test("[ux-206] guard: vectors of passages no longer in the catalog do not count", async () => {
  const { search } = await searchWith(["mold-1", "phones-1", "rule-1"]);
  const stale = new Map([["old-passage", new Float32Array([1, 0, 0])]]);
  assert.equal(
    await questionsMayBeSent(CATALOG, { ...search, vectors: async () => stale }),
    false,
  );
});
