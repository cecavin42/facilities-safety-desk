// Written by Claude (fix-rag-301, Nov 30, 2026). Finding rag-301: one passage
// the embeddings provider refuses (a 400, or a wrong answer for its text)
// used to stop its whole batch of up to 64, the rest of its version, and every
// later version in the indexer, on every build. Now the batch is split until
// the refused passage is found; it is left out and named, and everything else
// is embedded. Stand-ins only; all text is made up ("Northfield", 555-01xx,
// 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { indexVersion } from "../../src/lib/assistant/embedding-store";
import {
  EmbeddingError,
  standInEmbeddings,
  type EmbeddingProvider,
} from "../../src/lib/assistant/semantic";

const FIRST = "00000000-0000-4000-8000-0000000003a1";
const SECOND = "00000000-0000-4000-8000-0000000003a2";
const BAD = "Northfield passage n-07 that the provider refuses.";

const passagesOf = (version: string, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: `${version}:n-${String(i + 1).padStart(2, "0")}`,
    text:
      i === 6
        ? BAD
        : `Northfield Hall rule ${i + 1} (1979): report a hazard to Facilities at 555-01${String(i + 10).padStart(2, "0")}.`,
  }));

function fakeDatabase() {
  const rows = new Map<string, { version_id: string; passage_id: string; model: string; text_hash: string }>();
  const db = {
    async query(sql: string, params: unknown[]) {
      if (/^SELECT passage_id, text_hash/.test(sql))
        return { rows: [...rows.values()].filter((r) => r.model === params[0] && r.version_id === params[1]) };
      if (/^INSERT INTO passage_embeddings/.test(sql)) {
        const [versionId, model, , payload] = params as [string, string, number, string];
        for (const item of JSON.parse(payload) as { passage_id: string; text_hash: string }[])
          rows.set(`${versionId}|${item.passage_id}|${model}`, { version_id: versionId, passage_id: item.passage_id, model, text_hash: item.text_hash });
        return { rows: [] };
      }
      throw new Error("Unexpected statement");
    },
  };
  return { db: db as never, rows };
}

// Refuses (reason given) any request that holds the bad passage's text.
function refusing(reason: string) {
  const inner = standInEmbeddings();
  const calls: number[] = [];
  const provider: EmbeddingProvider = {
    id: inner.id,
    async embed(texts, kind, signal) {
      calls.push(texts.length);
      if (texts.some((t) => t.includes("n-07 that the provider refuses")))
        throw new EmbeddingError(reason);
      return inner.embed(texts, kind, signal);
    },
  };
  return { provider, calls };
}

for (const reason of ["bad-request", "bad-response"])
  test(`[rag-301] a passage refused with ${reason} is left out and named; the other passages of its version are embedded`, async () => {
    const store = fakeDatabase();
    const { provider } = refusing(reason);
    const passages = passagesOf(FIRST, 10);
    const result = await indexVersion(store.db, provider, FIRST, passages);
    assert.equal(result.embedded, 9);
    assert.equal(result.stopped, undefined);
    assert.deepEqual(result.refused, [`${FIRST}:n-07`]);
    assert.equal(store.rows.size, 9);
    assert.ok(![...store.rows.values()].some((r) => r.passage_id.endsWith(":n-07")));
  });

test("[rag-301] a larger version: the refused passage is found in few requests, and full-size batches resume after it", async () => {
  const store = fakeDatabase();
  const { provider, calls } = refusing("bad-request");
  const passages = passagesOf(FIRST, 150);
  const result = await indexVersion(store.db, provider, FIRST, passages);
  assert.equal(result.embedded, 149);
  assert.deepEqual(result.refused, [`${FIRST}:n-07`]);
  // Splitting is bounded: well under one request per passage.
  assert.ok(calls.length <= 20, `requests: ${calls.join(",")}`);
  assert.equal(calls.at(-1)! > 1, true);
  // A rerun sends only the refused passage again, and names it again.
  calls.length = 0;
  const again = await indexVersion(store.db, provider, FIRST, passages);
  assert.deepEqual([again.already, again.embedded, again.refused], [149, 0, [`${FIRST}:n-07`]]);
  assert.deepEqual(calls, [1]);
});

test("[rag-301] the next version is still embedded after a version with a refused passage (indexer contract)", async () => {
  const store = fakeDatabase();
  const { provider } = refusing("bad-request");
  // The indexer stops the run only when a result says `stopped`.
  const first = await indexVersion(store.db, provider, FIRST, passagesOf(FIRST, 10));
  assert.equal(first.stopped, undefined);
  const second = await indexVersion(
    store.db,
    provider,
    SECOND,
    passagesOf(SECOND, 10).map((p) => ({ ...p, text: p.text.replace("n-07 that the provider refuses", "n-07, Northfield annex") })),
  );
  assert.deepEqual([second.embedded, second.stopped, second.refused], [10, undefined, undefined]);
  const indexer = readFileSync("scripts/embeddings-index.ts", "utf8");
  assert.match(indexer, /if \(statusOnly \|\| stopped\)/);
  assert.match(indexer, /refused by the provider/);
  assert.match(indexer, /A redeploy will not add them until their text changes/);
});

// Guards: what must not change.
test("[rag-301] guard: when every request is refused (a setting, not a passage), the run still stops early", async () => {
  const store = fakeDatabase();
  const inner = standInEmbeddings();
  const calls: number[] = [];
  const provider: EmbeddingProvider = {
    id: inner.id,
    async embed(texts) {
      calls.push(texts.length);
      throw new EmbeddingError("bad-request");
    },
  };
  const result = await indexVersion(store.db, provider, FIRST, passagesOf(FIRST, 150));
  assert.equal(result.stopped, "bad-request");
  assert.equal(result.embedded, 0);
  assert.equal(result.refused!.length, 3);
  assert.ok(calls.length <= 25, `requests: ${calls.length}`);
});

test("[rag-301] guard: auth and model-not-found still stop at once, without splitting", async () => {
  for (const reason of ["auth", "model-not-found"]) {
    const { provider, calls } = (() => {
      const calls: number[] = [];
      const provider: EmbeddingProvider = {
        id: "stand-in",
        async embed(texts) {
          calls.push(texts.length);
          throw new EmbeddingError(reason);
        },
      };
      return { provider, calls };
    })();
    const result = await indexVersion(fakeDatabase().db, provider, FIRST, passagesOf(FIRST, 100), { retries: 3 });
    assert.deepEqual([result.embedded, result.stopped, result.refused], [0, reason, undefined]);
    assert.deepEqual(calls, [64]);
  }
});
