// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-sources-bundled-seed.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: source-14. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
import test from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import { seedSources as seedOnLive } from "../../scripts/database";
import { laterArgs } from "./_later";
import { DOCUMENTS, PASSAGES } from "../../src/lib/assistant/topics";

// Round 2 (Claude, Nov 29, 2026): the repair adds two arguments (the bundled documents and passages); until then
// they are ignored (see _later.ts). Nothing changes at run time.
const seedSources = laterArgs(seedOnLive);

// No database: a stand-in pool keeps the source versions in memory and
// answers the statements of seedSources.
type Row = {
  document_id: string;
  version: number;
  state: string;
  content_hash: string;
  passages: string;
};
function memoryPool() {
  const rows: Row[] = [];
  const query = async (sql: string, params: unknown[] = []) => {
    if (/^INSERT INTO source_versions/.test(sql)) {
      const [, documentId] = params as string[];
      const version = /VALUES\(\$1,\$2,1,/.test(sql) ? 1 : (params.at(-1) as number);
      if (rows.some((r) => r.document_id === documentId && r.version === version))
        return { rowCount: 0, rows: [] };
      rows.push({
        document_id: documentId,
        version,
        state: /'draft'/.test(sql) ? "draft" : "active",
        passages: params[8] as string,
        content_hash: params[9] as string,
      });
      return { rowCount: 1, rows: [] };
    }
    if (/^SELECT version,state,content_hash FROM source_versions/.test(sql))
      return {
        rowCount: 0,
        rows: rows
          .filter((r) => r.document_id === params[0])
          .sort((a, b) => a.version - b.version),
      };
    return { rowCount: 0, rows: [] };
  };
  const client = { query, release: () => {} };
  return { rows, pool: { query, connect: async () => client } as unknown as Pool };
}

test("[source-14 guard] seeding twice with the same bundled text changes nothing", async () => {
  const { rows, pool } = memoryPool();
  await seedSources(pool);
  const first = rows.length;
  assert.equal(first, DOCUMENTS.length);
  await seedSources(pool);
  assert.equal(rows.length, first);
});

test("[source-14] a corrected bundled passage reaches the database as a draft for review", async () => {
  const { rows, pool } = memoryPool();
  await seedSources(pool);
  const target = PASSAGES[0];
  const corrected = PASSAGES.map((p) =>
    p.id === target.id ? { ...p, text: `${p.text} (corrected)` } : p,
  );
  const warnings: string[] = [];
  const warn = console.warn;
  console.warn = (...args: unknown[]) => void warnings.push(args.join(" "));
  try {
    await seedSources(pool, DOCUMENTS, corrected);
    // A second deployment of the same correction adds nothing more.
    await seedSources(pool, DOCUMENTS, corrected);
  } finally {
    console.warn = warn;
  }
  const versions = rows.filter((r) => r.document_id === target.docId);
  assert.deepEqual(
    versions.map((r) => [r.version, r.state]),
    [
      [1, "active"],
      [2, "draft"],
    ],
    "the reviewed version was replaced, or no draft was added",
  );
  assert.ok(versions[1].passages.includes("(corrected)"));
  const title = DOCUMENTS.find((d) => d.id === target.docId)!.title;
  assert.ok(
    warnings.some((w) => w.includes(title) && /draft/.test(w)),
    "the build log does not say that the bundled text changed",
  );
});
