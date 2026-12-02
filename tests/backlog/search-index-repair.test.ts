// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-search-index-repair.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: search-12. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Search by meaning: a version whose embeddings could not be made at upload
// and activation (the provider was down) is indexed again by the running app
// at its recheck, without anyone running the indexer. Stand-ins only; all
// text is made up ("Northfield", "Example Hall", 555-0100).
import test from "node:test";
import assert from "node:assert/strict";
import { indexVersion, storedSearch as storedSearchOnLive } from "../../src/lib/assistant/embedding-store";
import { laterArgs } from "./_later";

// Round 2 (Claude, Nov 29, 2026): the repair adds a fourth argument (the repair budget); until then
// it is ignored (see _later.ts). Nothing changes at run time.
const storedSearch = laterArgs(storedSearchOnLive);
import {
  EmbeddingError,
  semanticRanking,
  standInEmbeddings,
  type EmbeddingProvider,
} from "../../src/lib/assistant/semantic";
import { catalogOf } from "../../src/lib/source-types";

const VERSION = "00000000-0000-4000-8000-00000000000a";
const PASSAGES = [
  "Report suspected mold in any room of Example Hall to Northfield Facilities at 555-0100. Facilities inspects the area within two business days.",
  "A lost room key is reported to the Northfield front desk the same day. A replacement key costs ten dollars and the old lock is changed.",
  "Firearms are not allowed in any Northfield building. A person who sees one calls Campus Safety at 555-0100 and keeps away from the carrier.",
].map((text, i) => ({ id: `${VERSION}:${i + 1}`, docId: "nf-rules", label: `page ${i + 1}`, text }));
const CATALOG = catalogOf(
  [
    {
      id: "nf-rules",
      title: "Northfield Building Rules",
      owner: "Northfield (fictional)",
      dated: "2026",
      url: "https://example.invalid/rules",
      credit: "Fictional text for tests.",
      origin: "upload",
      scope: "Fictional rules",
      versionId: VERSION,
    },
  ],
  PASSAGES,
);

// A database stand-in for the passage_embeddings statements.
function fakeDatabase() {
  const rows = new Map<string, { version_id: string; passage_id: string; model: string; text_hash: string; embedding: number[] }>();
  const db = {
    async query(sql: string, params: unknown[]) {
      if (/^SELECT passage_id, text_hash/.test(sql))
        return { rows: [...rows.values()].filter((r) => r.model === params[0] && r.version_id === params[1]) };
      if (/^SELECT version_id, passage_id, text_hash, embedding/.test(sql))
        return { rows: [...rows.values()].filter((r) => r.model === params[0] && (params[1] as string[]).includes(r.version_id)) };
      if (/^INSERT INTO passage_embeddings/.test(sql)) {
        const [versionId, model, , payload] = params as [string, string, number, string];
        for (const item of JSON.parse(payload) as { passage_id: string; text_hash: string; embedding: number[] }[])
          rows.set(`${versionId}|${item.passage_id}|${model}`, { version_id: versionId, passage_id: item.passage_id, model, text_hash: item.text_hash, embedding: item.embedding });
        return { rows: [] };
      }
      throw new Error("Unexpected statement");
    },
  };
  return { db: db as never, rows };
}

// Lets the background repair finish (the stand-ins answer at once).
const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
};

test("[search-12] index repair: a provider that recovers fills the index at the next recheck, with no admin action", async (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (...args: unknown[]) => void warnings.push(args.map(String).join(" "));
  t.after(() => {
    console.warn = original;
  });
  const store = fakeDatabase();
  const inner = standInEmbeddings();
  let down = true;
  const calls: number[] = [];
  const provider: EmbeddingProvider = {
    id: inner.id,
    async embed(texts, kind, signal) {
      calls.push(texts.length);
      if (down) throw new EmbeddingError("server");
      return inner.embed(texts, kind, signal);
    },
  };
  // Upload and activation: the provider is down, nothing is stored.
  for (let i = 0; i < 2; i++) {
    const result = await indexVersion(store.db, provider, VERSION, PASSAGES);
    assert.equal(result.stopped, "server");
  }
  assert.equal(store.rows.size, 0);
  down = false;
  calls.length = 0;
  const search = storedSearch(() => store.db, provider, 2500);
  const question = "Who do I tell about mold in my room?";
  // The first question after the start reads the store: incomplete.
  assert.equal(await semanticRanking(question, CATALOG, search), undefined);
  // A minute later the recheck finds it still incomplete and repairs it.
  t.mock.timers.tick(61_000);
  assert.equal(await semanticRanking(question, CATALOG, search), undefined);
  await settle();
  assert.equal(store.rows.size, PASSAGES.length, "The index is complete");
  assert.ok(warnings.some((w) => /semantic index repair done: 3 of 3/.test(w)), warnings.join("\n"));
  // The next question uses search by meaning.
  const ranking = await semanticRanking(question, CATALOG, search);
  assert.equal(ranking?.ids[0], `${VERSION}:1`);
});

test("[search-12] index repair: a provider still down is tried once a minute, not on every question", async (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  const original = console.warn;
  console.warn = () => {};
  t.after(() => {
    console.warn = original;
  });
  const store = fakeDatabase();
  const calls: number[] = [];
  const provider: EmbeddingProvider = {
    id: "stand-in",
    async embed(texts) {
      calls.push(texts.length);
      throw new EmbeddingError("server");
    },
  };
  const search = storedSearch(() => store.db, provider, 2500);
  await search.vectors(CATALOG);
  t.mock.timers.tick(61_000);
  for (let i = 0; i < 5; i++) await search.vectors(CATALOG);
  await settle();
  // One repair (the batch sent once, no retry), however many questions.
  assert.deepEqual(calls, [3]);
  // Turned off: no repair at all.
  const off = storedSearch(() => store.db, provider, 2500, 0);
  calls.length = 0;
  await off.vectors(CATALOG);
  t.mock.timers.tick(61_000);
  await off.vectors(CATALOG);
  await settle();
  assert.deepEqual(calls, []);
});
