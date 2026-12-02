// Written by Claude (big run, task fix-rag-302, Nov 30, 2026).
// Finding rag-302 (backlog row source-15, second path): the index command,
// which the Vercel build runs as `embeddings:index -- --build`, sent the text
// of draft versions to the embeddings provider, though search reads active
// versions only and activation embeds what it needs.
// No database and no outside call: pg's Pool is answered by a stand-in that
// applies the command's own WHERE clause, and fetch is replaced by a recorder
// that answers like the provider and never reaches any network. All text is
// made up ("Northfield", "Example Hall", 555-0100, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";

const ACTIVE = "00000000-0000-4000-8000-0000000000a1";
const DRAFT = "00000000-0000-4000-8000-0000000000d1";
const RETIRED = "00000000-0000-4000-8000-0000000000e1";
const passagesOf = (versionId: string, text: string) => [
  { id: `${versionId}:1`, docId: "nf", label: "page 1", text },
];
const VERSIONS = [
  {
    id: ACTIVE,
    title: "Northfield Eyewash Rules",
    state: "active",
    version: 1,
    passages: passagesOf(ACTIVE, "ACTIVE-TEXT: The Example Hall eyewash station is tested every 7 days; call Northfield Facilities at 555-0100."),
  },
  {
    id: DRAFT,
    title: "Northfield Draft Upload",
    state: "draft",
    version: 2,
    passages: passagesOf(DRAFT, "DRAFT-TEXT: Unreviewed notes from 1979 for the Example Hall basement; call 555-0101."),
  },
  {
    id: RETIRED,
    title: "Northfield Old Rules",
    state: "retired",
    version: 1,
    passages: passagesOf(RETIRED, "RETIRED-TEXT: The 1979 rule for Example Hall, replaced long ago."),
  },
];

// Applies the command's WHERE clause to VERSIONS, so the test checks which
// versions the command asks for, not a copy of its query.
function selectVersions(sql: string) {
  const where = /WHERE\s+(.*?)\s+ORDER BY/i.exec(sql)?.[1];
  if (!where) return VERSIONS;
  const not = /^state\s*<>\s*'(\w+)'$/.exec(where);
  if (not) return VERSIONS.filter((v) => v.state !== not[1]);
  const is = /^state\s*=\s*'(\w+)'$/.exec(where);
  if (is) return VERSIONS.filter((v) => v.state === is[1]);
  throw new Error(`Unexpected WHERE clause: ${where}`);
}

async function runIndexer(args: string[], tag: string) {
  const sent: string[] = [];
  const stored = new Set<string>();
  const logged: string[] = [];
  let ended!: () => void;
  const done = new Promise<void>((resolve) => (ended = resolve));
  const real = {
    query: Pool.prototype.query,
    end: Pool.prototype.end,
    fetch: globalThis.fetch,
    argv: process.argv,
    log: console.log,
    error: console.error,
    exitCode: process.exitCode,
  };
  const env = {
    key: process.env.ASSISTANT_EMBEDDINGS_API_KEY,
    base: process.env.ASSISTANT_EMBEDDINGS_BASE_URL,
    db: process.env.DATABASE_URL,
    unpooled: process.env.DATABASE_URL_UNPOOLED,
    vercelEnv: process.env.VERCEL_ENV,
  };
  (Pool.prototype as { query: unknown }).query = async (sql: string, params: unknown[] = []) => {
    if (/FROM source_versions/.test(sql)) return { rows: selectVersions(sql) };
    if (/^SELECT passage_id, text_hash/.test(sql)) return { rows: [] };
    if (/^INSERT INTO passage_embeddings/.test(sql)) {
      stored.add(params[0] as string);
      return { rows: [] };
    }
    throw new Error("Unexpected statement");
  };
  (Pool.prototype as { end: unknown }).end = async () => {
    ended();
  };
  globalThis.fetch = (async (_input: unknown, init?: { body?: unknown }) => {
    const body = String(init?.body ?? "");
    sent.push(body);
    const input = (JSON.parse(body) as { input: string[] }).input;
    return new Response(
      JSON.stringify({
        data: input.map((_, index) => ({ index, embedding: [1, 0, 0, 0, 0, 0, 0, index + 1] })),
        usage: { total_tokens: input.length * 10 },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;
  // A made-up key and a local address; the recorder above answers instead.
  process.env.ASSISTANT_EMBEDDINGS_API_KEY = "made-up-test-key";
  process.env.ASSISTANT_EMBEDDINGS_BASE_URL = "http://127.0.0.1:9/v1";
  process.env.DATABASE_URL = "postgresql://nobody:made-up@127.0.0.1:9/none";
  delete process.env.DATABASE_URL_UNPOOLED;
  delete process.env.VERCEL_ENV;
  process.argv = [real.argv[0], "embeddings-index.ts", ...args];
  console.log = (...a: unknown[]) => void logged.push(a.map(String).join(" "));
  console.error = (...a: unknown[]) => void logged.push(a.map(String).join(" "));
  try {
    await import(`../../scripts/embeddings-index.ts?${tag}`);
    await Promise.race([
      done,
      new Promise((_, reject) => setTimeout(() => reject(new Error(`the index command did not finish: ${logged.join(" | ")}`)), 10_000).unref()),
    ]);
  } finally {
    (Pool.prototype as { query: unknown }).query = real.query;
    (Pool.prototype as { end: unknown }).end = real.end;
    globalThis.fetch = real.fetch;
    process.argv = real.argv;
    console.log = real.log;
    console.error = real.error;
    process.exitCode = real.exitCode;
    for (const [name, value] of [
      ["ASSISTANT_EMBEDDINGS_API_KEY", env.key],
      ["ASSISTANT_EMBEDDINGS_BASE_URL", env.base],
      ["DATABASE_URL", env.db],
      ["DATABASE_URL_UNPOOLED", env.unpooled],
      ["VERCEL_ENV", env.vercelEnv],
    ] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
  return { sent: sent.join("\n"), stored, logged };
}

test("[rag-302] the build's index run never sends a draft's text, and still indexes active versions", async () => {
  const { sent, stored, logged } = await runIndexer(["--build"], "build");
  assert.ok(!sent.includes("DRAFT-TEXT"), "a draft's text was sent to the embeddings provider");
  assert.ok(!sent.includes("RETIRED-TEXT"), "a retired version's text was sent");
  // Guard: the active version is still embedded and stored.
  assert.ok(sent.includes("ACTIVE-TEXT"), "the active version was not sent for indexing");
  assert.deepEqual([...stored], [ACTIVE]);
  // Guard: the summary counts what search uses, and says the index is complete.
  const summary = logged.find((line) => line.startsWith("Semantic index"));
  assert.match(summary ?? "", /: 1 of 1 passages in 1 source versions\. Embedded 1 now/);
  assert.doesNotMatch(summary ?? "", /Stopped early/);
});

test("[rag-302] guard: --all still embeds every version on purpose, drafts and retired included", async () => {
  // With --build so no local settings file is read.
  const { sent, stored } = await runIndexer(["--all", "--build"], "all");
  for (const marker of ["ACTIVE-TEXT", "DRAFT-TEXT", "RETIRED-TEXT"])
    assert.ok(sent.includes(marker), `${marker} was not sent with --all`);
  assert.deepEqual([...stored].sort(), [ACTIVE, DRAFT, RETIRED].sort());
});
