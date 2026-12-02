// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-search-semantic-fallbacks.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: search-11. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Search by meaning: each fall-back to keyword search leaves a trace in the
// server log, and a provider whose vectors no longer fit is left alone like
// any failing provider. Stand-ins only; all text is made up ("Northfield").
import test from "node:test";
import assert from "node:assert/strict";
import {
  memorySearch,
  semanticRanking,
  standInEmbeddings,
  type EmbeddingProvider,
} from "../../src/lib/assistant/semantic";
import { catalogOf } from "../../src/lib/source-types";

const doc = (id: string, title: string) => ({
  id,
  title,
  owner: "Northfield (fictional)",
  dated: "2026",
  url: "https://example.invalid/" + id,
  credit: "Fictional text for tests.",
  origin: "upload",
  scope: "Fictional policy",
});
const CATALOG = catalogOf(
  [doc("nf-mold", "Northfield Mold Procedure"), doc("nf-keys", "Northfield Key Rules")],
  [
    {
      id: "mold-1",
      docId: "nf-mold",
      label: "page 1",
      text: "Report suspected mold in any room of Example Hall to Northfield Facilities at 555-0100. Facilities inspects the area within two business days and posts a notice.",
    },
    {
      id: "keys-1",
      docId: "nf-keys",
      label: "page 1",
      text: "A lost room key is reported to the Northfield front desk the same day. A replacement key costs ten dollars and the old lock is changed within a week.",
    },
  ],
);
const QUESTIONS = [
  "Who do I tell about mold in my room?",
  "What happens when I lose my room key?",
  "How fast is mold in a room inspected?",
];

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

function captureWarnings(t: { after(fn: () => void): void }) {
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (...args: unknown[]) => void warnings.push(args.map(String).join(" "));
  t.after(() => {
    console.warn = original;
  });
  return warnings;
}

test("[search-11] fall-back: a passage without a vector is said once in the log, and nothing is sent", async (t) => {
  const warnings = captureWarnings(t);
  const complete = await memorySearch(standInEmbeddings(), CATALOG);
  const stored = new Map(await complete.vectors(CATALOG));
  stored.delete("keys-1");
  const { provider, calls } = counting(standInEmbeddings());
  const search = { provider, timeoutMs: 2500, vectors: async () => stored };
  for (const question of QUESTIONS)
    assert.equal(await semanticRanking(question, CATALOG, search), undefined, question);
  assert.equal(calls.length, 0);
  assert.equal(warnings.length, 1, warnings.join("\n"));
  assert.match(warnings[0], /semantic search fell back to keywords/);
});

test("[search-11] fall-back: vectors of another size pause the provider like a failure, and are said in the log", async (t) => {
  const warnings = captureWarnings(t);
  // Stored with 256 numbers a vector; the provider now answers with 128.
  const stored = await memorySearch(standInEmbeddings([], 256), CATALOG);
  const { provider, calls } = counting(standInEmbeddings([], 128));
  const search = { ...stored, provider };
  for (const question of QUESTIONS)
    assert.equal(await semanticRanking(question, CATALOG, search), undefined, question);
  assert.equal(calls.length, 1, "Only the first question is sent; the provider is then left alone");
  assert.equal(warnings.length, 1, warnings.join("\n"));
  assert.match(warnings[0], /semantic search fell back to keywords/);
});

// rag-201 (written by Claude, Nov 30, 2026): the same id, a new vector size.
test("[rag-201] vectors of another size: one paid call, a 'size' line in the log, keywords answer", async (t) => {
  const warnings = captureWarnings(t);
  const stored = await memorySearch(standInEmbeddings([], 256, "nf-model-1979"), CATALOG);
  const { provider, calls } = counting(standInEmbeddings([], 128, "nf-model-1979"));
  const search = { ...stored, provider };
  for (const question of [...QUESTIONS, "Who fixes a broken lock at Northfield?"])
    assert.equal(await semanticRanking(question, CATALOG, search), undefined, question);
  assert.equal(calls.length, 1, calls.join("\n"));
  assert.equal(warnings.length, 1, warnings.join("\n"));
  assert.match(warnings[0], /semantic search fell back to keywords: .*size/);
});

test("[rag-201] guard: vectors of the same size still rank by meaning, with no warning", async (t) => {
  const warnings = captureWarnings(t);
  const stored = await memorySearch(standInEmbeddings([], 256, "nf-model-1979"), CATALOG);
  const { provider, calls } = counting(standInEmbeddings([], 256, "nf-model-1979"));
  const search = { ...stored, provider };
  const ranking = await semanticRanking(QUESTIONS[0], CATALOG, search);
  assert.ok(ranking, "a ranking by meaning");
  assert.equal(ranking.model, "nf-model-1979");
  assert.equal(ranking.ids[0], "mold-1");
  assert.equal(calls.length, 1);
  assert.equal(warnings.length, 0, warnings.join("\n"));
});
