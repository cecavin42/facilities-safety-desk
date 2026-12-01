// slow-path (written by Claude, Nov 30, 2026). The quiet switch-off of
// search by meaning, made visible without changing any answer.
// One active passage with no stored vector (the embeddings service refused
// it, or indexing stopped part way) turns search by meaning off for every
// question that may use that passage, which is nearly every question. Before
// this fix nothing said so: no log line on the ask path, the assistant page
// still said "Search by meaning is on", and only the Source library marked the
// version. Now the fall-back is counted and logged once per library version
// with its reason, and a Safety manager sees it on the assistant page.
// Stand-ins only; every text is invented (Northfield fixtures).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  meaningSearchGap,
  meaningSearchStatus,
  memorySearch,
  semanticRanking,
  standInEmbeddings,
  type EmbeddingProvider,
  type SemanticSearch,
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
  let calls = 0;
  const provider: EmbeddingProvider = {
    id: inner.id,
    async embed(texts, kind, signal) {
      calls++;
      return inner.embed(texts, kind, signal);
    },
  };
  return { provider, calls: () => calls };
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

async function withGap(): Promise<{ search: SemanticSearch; calls: () => number }> {
  const complete = await memorySearch(standInEmbeddings(), CATALOG);
  const stored = new Map(await complete.vectors(CATALOG));
  stored.delete("keys-1");
  const { provider, calls } = counting(standInEmbeddings());
  return { search: { provider, timeoutMs: 2500, vectors: async () => stored }, calls };
}

test("[slow-path] a passage without a vector: the fall-back is counted, logged once per library version with its reason, and nothing is sent", async (t) => {
  const warnings = captureWarnings(t);
  const { search, calls } = await withGap();
  for (const question of QUESTIONS)
    assert.equal(await semanticRanking(question, CATALOG, search), undefined, question);
  assert.equal(calls(), 0, "no question was sent to the embeddings service");
  assert.equal(warnings.length, 1, warnings.join("\n"));
  assert.match(warnings[0], /semantic search fell back to keywords: missing-vectors/);
  assert.match(warnings[0], /1 of 2 active passages/);
  // The same scale as the page tells a Safety manager.
  assert.match(warnings[0], /nearly every question finds its passages by keyword search only/);
  // Passage ids only, never passage text.
  assert.match(warnings[0], /keys-1/);
  assert.doesNotMatch(warnings[0], /replacement key/);
  const status = meaningSearchStatus(search);
  assert.equal(status.missingVectors, 3, "each question answered by keywords for this reason is counted");
  assert.equal(status.lastReason, "missing-vectors");
});

test("[slow-path] the gap is measured for the page: how many active passages have no vector", async () => {
  const { search } = await withGap();
  assert.deepEqual(await meaningSearchGap(CATALOG, search), { missing: 1, total: 2 });
});

test("[slow-path guard] with every passage indexed there is no gap, no warning, and questions are ranked by meaning", async (t) => {
  const warnings = captureWarnings(t);
  const search = await memorySearch(standInEmbeddings(), CATALOG);
  assert.equal(await meaningSearchGap(CATALOG, search), undefined);
  for (const question of QUESTIONS) assert.ok(await semanticRanking(question, CATALOG, search), question);
  assert.equal(warnings.length, 0, warnings.join("\n"));
  assert.equal(meaningSearchStatus(search).missingVectors, 0);
});

test("[slow-path guard] a new library version with the same gap is said again, once", async (t) => {
  const warnings = captureWarnings(t);
  const { search } = await withGap();
  const next = { ...CATALOG, version: `${CATALOG.version}-next` };
  for (const catalog of [CATALOG, CATALOG, next, next])
    assert.equal(await semanticRanking(QUESTIONS[0], catalog, search), undefined);
  assert.equal(warnings.length, 2, warnings.join("\n"));
});

test("[slow-path] the assistant page shows the gap to Safety managers only, next to the search-by-meaning line", () => {
  const page = readFileSync(
    new URL("../../src/app/(workspace)/assistant/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(page, /meaningSearchGap\(/);
  // The page itself still needs only a sign-in (the home-page guard in
  // tests/backlog/ui/assistant-home.test.ts): the manager check sits on the
  // one line, through isAdmin, and the page never reads a role itself.
  assert.match(page, /if \(!\(await pageUser\(\)\)\) redirect\("\/sign-in"\)/);
  assert.match(page, /meaningGap=\{\s*user && isAdmin\(user\)/);
  assert.doesNotMatch(page, /\.role\b/);
});
