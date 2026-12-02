// Written by Claude (big run, task fix-rag-205, Nov 30, 2026). Finding rag-205.
// Search by meaning: loading the stored vectors is held to the same time limit
// as the question's embedding and stops waiting when the person leaves. A slow
// load goes on in the background, so a later question can use it; a failed
// load leaves the store alone for a while, like a failed provider.
// Stand-ins only; all text is made up ("Northfield", 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import {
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
  dated: "1979",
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
      text: "A lost room key is reported to the Northfield front desk at 555-0101 the same day. A replacement key costs ten dollars and the old lock is changed within a week.",
    },
  ],
);
const QUESTION = "Who do I tell about mold in my room?";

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

function quiet(t: { after(fn: () => void): void }) {
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (...args: unknown[]) => void warnings.push(args.map(String).join(" "));
  t.after(() => {
    console.warn = original;
  });
  return warnings;
}

// Waits at most 2 s, so the old code fails here instead of hanging.
async function within<T>(work: Promise<T>): Promise<T | "too slow"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"too slow">((resolve) => {
    timer = setTimeout(() => resolve("too slow"), 2000);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

// A store whose load finishes only when the test says so (no timer is left).
async function slowStore(timeoutMs: number) {
  const stored = await (await memorySearch(standInEmbeddings(), CATALOG)).vectors(CATALOG);
  let finish!: () => void;
  const ready = new Promise<void>((resolve) => (finish = resolve));
  let loads = 0;
  const { provider, calls } = counting(standInEmbeddings());
  const search: SemanticSearch = {
    provider,
    timeoutMs,
    async vectors() {
      loads++;
      await ready;
      return stored;
    },
  };
  return { search, finish, calls, loads: () => loads };
}

test("[rag-205] a slow load of the stored vectors is held to the meaning-search time limit", async (t) => {
  const warnings = quiet(t);
  const slow = await slowStore(100);
  t.after(() => slow.finish());
  const started = Date.now();
  const ranking = await within(semanticRanking(QUESTION, CATALOG, slow.search));
  const waited = Date.now() - started;
  assert.equal(ranking, undefined, "keyword search answers alone");
  assert.ok(waited < 1500, `waited ${waited} ms for a 100 ms limit`);
  assert.equal(slow.calls.length, 0, "nothing is sent to the provider");
  assert.equal(warnings.length, 1, warnings.join("\n"));
  assert.match(warnings[0], /semantic search fell back to keywords/);
});

test("[rag-205] a person who has left does not wait for the stored vectors", async (t) => {
  quiet(t);
  const slow = await slowStore(60_000);
  t.after(() => slow.finish());
  const leaving = new AbortController();
  const asked = semanticRanking(QUESTION, CATALOG, slow.search, leaving.signal);
  leaving.abort();
  const started = Date.now();
  assert.equal(await within(asked), undefined);
  assert.ok(Date.now() - started < 1500);
  // Already gone before asking: answered at once as well.
  const gone = AbortSignal.abort();
  assert.equal(await within(semanticRanking(QUESTION, CATALOG, slow.search, gone)), undefined);
  assert.equal(slow.calls.length, 0);
});

test("[rag-205] the slow load goes on in the background, once, and a later question uses it", async (t) => {
  quiet(t);
  const slow = await slowStore(50);
  t.after(() => slow.finish());
  assert.equal(await within(semanticRanking(QUESTION, CATALOG, slow.search)), undefined);
  assert.equal(await within(semanticRanking(QUESTION, CATALOG, slow.search)), undefined);
  assert.equal(slow.loads(), 1, "a second question does not start a second load");
  slow.finish();
  await new Promise((resolve) => setImmediate(resolve));
  const ranking = await semanticRanking(QUESTION, CATALOG, slow.search);
  assert.ok(ranking, "the finished load is used");
  assert.equal(ranking!.ids[0], "mold-1");
});

test("[rag-205] a failed load leaves the store alone for a while, like a failed provider", async (t) => {
  const warnings = quiet(t);
  let loads = 0;
  const { provider, calls } = counting(standInEmbeddings());
  const search: SemanticSearch = {
    provider,
    timeoutMs: 2500,
    async vectors() {
      loads++;
      throw new Error("Northfield store is down");
    },
  };
  for (let i = 0; i < 3; i++)
    assert.equal(await semanticRanking(QUESTION, CATALOG, search), undefined);
  assert.equal(loads, 1, "only the first question tries the store");
  assert.equal(calls.length, 0);
  assert.equal(warnings.length, 1, warnings.join("\n"));
  assert.match(warnings[0], /semantic search fell back to keywords: store/);
});

// Guards: what must not change.
test("[rag-205] guard: a quick store still ranks by meaning", async () => {
  const search = await memorySearch(standInEmbeddings(), CATALOG, 2500);
  const ranking = await semanticRanking(QUESTION, CATALOG, search);
  assert.ok(ranking);
  assert.equal(ranking!.model, "stand-in");
  assert.equal(ranking!.ids[0], "mold-1");
});

test("[rag-205] guard: a greeting reaches neither the store nor the provider", async () => {
  let loads = 0;
  const { provider, calls } = counting(standInEmbeddings());
  const search: SemanticSearch = {
    provider,
    timeoutMs: 2500,
    async vectors() {
      loads++;
      return new Map();
    },
  };
  assert.equal(await semanticRanking("hello", CATALOG, search), undefined);
  assert.equal(loads, 0);
  assert.equal(calls.length, 0);
});
