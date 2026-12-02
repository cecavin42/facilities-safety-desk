// rag-303 / backlog search-15. Written by Claude (fix-rag-303, Nov 30, 2026),
// reusing forrest/quality-pass 19a1dc4 (tests/quality-search-retired-embeddings).
// Search by meaning: the embeddings of a retired version are removed when it
// is retired, and an explicit clean-up removes what retired versions and other
// models left behind. Guards: other documents and the model in use keep their
// rows, and counting removes nothing.
//
// Needs a THROWAWAY database (a pool instance's sandbox database on
// 127.0.0.1): RETIRED_EMBEDDINGS_TEST_DATABASE_URL. The clean-up is global, so
// it removes every retired version's and other model's rows in that database.
// Without the variable the tests are skipped. No embeddings provider is
// configured, so nothing leaves the process. All text is made up
// ("Northfield", "Example Hall", 555-0100, 1979).
// Run: node --conditions=react-server --import tsx --test tests/retired-embeddings.test.ts
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";

const url = process.env.RETIRED_EMBEDDINGS_TEST_DATABASE_URL;
const local = !!url && /@(127\.0\.0\.1|localhost):\d+\//.test(url);
const skip = local ? false : "set RETIRED_EMBEDDINGS_TEST_DATABASE_URL to a throwaway 127.0.0.1 database";

let pool: Pool;
const ADMIN = `u-admin-${randomUUID()}`;
const MODEL = "stand-in";

before(async () => {
  if (skip) return;
  // No provider: activation embeds nothing and calls nobody.
  process.env.ASSISTANT_EMBEDDINGS_API_KEY = " ";
  delete process.env.ASSISTANT_EMBEDDINGS_OLLAMA_MODEL;
  process.env.DATABASE_URL = url;
  const { createPool } = await import("../src/lib/db/pool");
  const { migrate } = await import("../scripts/database");
  pool = createPool(url!);
  await migrate(pool);
  await pool.query(
    'INSERT INTO "user"(id,name,email,"emailVerified",role,banned) VALUES($1,$2,$3,true,$4,false)',
    [ADMIN, "Example Admin", `${ADMIN}@northfield.example`, "admin"],
  );
}, { timeout: 60_000 });

after(async () => {
  await pool?.end();
  await (globalThis as { safetyDeskPool?: Pool }).safetyDeskPool?.end();
});

async function addVersion(documentId: string, version: number, state: string) {
  const id = randomUUID();
  const passages = [
    { id: `${id}:1`, label: "page 1", text: "Example Hall ladders are checked before each use, as since 1979." },
    { id: `${id}:2`, label: "page 2", text: "A damaged ladder is tagged and reported to Northfield Facilities at 555-0100." },
  ];
  await pool.query(
    `INSERT INTO source_versions(id,document_id,version,title,publisher,revision,source_url,scope,credit,origin,state,passages,content_hash)
     VALUES($1,$2,$3,'Northfield Ladder Rules','Northfield','1979','https://example.invalid/ladders','Fictional','Fictional text.','upload',$4,$5::jsonb,$6)`,
    [id, documentId, version, state, JSON.stringify(passages), randomUUID()],
  );
  return { id };
}

async function addEmbeddings(versionId: string, model: string) {
  for (const n of [1, 2])
    await pool.query(
      `INSERT INTO passage_embeddings(version_id,passage_id,model,dimensions,text_hash,embedding)
       VALUES($1,$2,$3,8,'hash',ARRAY[1,0,0,0,0,0,0,0]::real[])`,
      [versionId, `${versionId}:${n}`, model],
    );
}

const rowsOf = async (versionId: string) =>
  Number(
    (await pool.query("SELECT count(*) AS n FROM passage_embeddings WHERE version_id=$1", [versionId]))
      .rows[0].n,
  );
const doc = (name: string) => `nf-${name}-${randomUUID().slice(0, 8)}`;

test("activating a new version removes the embeddings of the one it retires", { skip }, async () => {
  const { transitionSource } = await import("../src/lib/sources");
  const name = doc("ladders");
  const old = await addVersion(name, 1, "active");
  const next = await addVersion(name, 2, "draft");
  await addEmbeddings(old.id, MODEL);
  await addEmbeddings(old.id, "older-model");
  await addEmbeddings(next.id, MODEL);
  await transitionSource(ADMIN, next.id, "active");
  assert.equal(await rowsOf(old.id), 0);
  assert.equal(await rowsOf(next.id), 2, "the newly active version keeps its rows");
});

test("retiring a version removes its embeddings; other documents keep theirs", { skip }, async () => {
  const { transitionSource } = await import("../src/lib/sources");
  const retiring = await addVersion(doc("keys"), 1, "active");
  const other = await addVersion(doc("badges"), 1, "active");
  await addEmbeddings(retiring.id, MODEL);
  await addEmbeddings(other.id, MODEL);
  await transitionSource(ADMIN, retiring.id, "retired");
  assert.equal(await rowsOf(retiring.id), 0);
  assert.equal(await rowsOf(other.id), 2);
});

test("the clean-up counts first, then removes retired versions' and other models' rows", { skip }, async () => {
  const store = (await import("../src/lib/assistant/embedding-store")) as Record<string, unknown>;
  assert.equal(typeof store.pruneEmbeddings, "function", "there is no clean-up (pruneEmbeddings)");
  const pruneEmbeddings = store.pruneEmbeddings as (
    db: Pool,
    model: string,
    options?: { countOnly?: boolean },
  ) => Promise<{ retired: number; otherModels: number }>;
  // Start from a clean table (the clean-up is global; this database is throwaway).
  await pruneEmbeddings(pool, MODEL);

  const name = doc("gates");
  // Left behind before retiring removed them.
  const leftover = await addVersion(name, 1, "retired");
  await addEmbeddings(leftover.id, MODEL);
  const live = await addVersion(name, 2, "active");
  await addEmbeddings(live.id, MODEL);
  await addEmbeddings(live.id, "tried-model");
  const total = async () =>
    Number((await pool.query("SELECT count(*) AS n FROM passage_embeddings")).rows[0].n);
  const before = await total();

  assert.deepEqual(await pruneEmbeddings(pool, MODEL, { countOnly: true }), { retired: 2, otherModels: 2 });
  assert.equal(await total(), before, "counting removed rows");

  assert.deepEqual(await pruneEmbeddings(pool, MODEL), { retired: 2, otherModels: 2 });
  assert.equal(await rowsOf(leftover.id), 0);
  const kept = await pool.query("SELECT DISTINCT model FROM passage_embeddings WHERE version_id=$1", [live.id]);
  assert.deepEqual(kept.rows.map((r) => r.model), [MODEL]);
  assert.deepEqual(await pruneEmbeddings(pool, MODEL), { retired: 0, otherModels: 0 });
});
