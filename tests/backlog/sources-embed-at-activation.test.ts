// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-sources-embed-at-activation.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: source-15. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

// No database and no outside call: the app's pool is a stand-in that answers
// the queries of createSource and transitionSource, and fetch is replaced by
// a recorder that never reaches any network.
type Row = Record<string, unknown>;
const versions = new Map<string, { passages: unknown; state: string }>();
const answer = (sql: string, params: unknown[] = []) => {
  if (/FROM "user"/.test(sql)) return { rowCount: 1, rows: [{ id: params[0] }] };
  if (/max\(version\)/.test(sql)) return { rowCount: 1, rows: [{ version: 1 }] };
  if (/INSERT INTO source_versions/.test(sql)) {
    versions.set(params[0] as string, {
      passages: JSON.parse(params[9] as string),
      state: "draft",
    });
    return { rowCount: 1, rows: [] };
  }
  if (/SELECT document_id,state/.test(sql))
    return {
      rowCount: 1,
      rows: [{ document_id: "doc", state: versions.get(params[0] as string)?.state }],
    };
  if (/SELECT passages FROM source_versions/.test(sql))
    return { rowCount: 1, rows: [{ passages: versions.get(params[0] as string)?.passages }] };
  return { rowCount: 0, rows: [] as Row[] };
};
const client = {
  query: async (sql: string, params?: unknown[]) => answer(sql, params),
  release: () => {},
};
(globalThis as Record<string, unknown>).safetyDeskPool = {
  query: async (sql: string, params?: unknown[]) => answer(sql, params),
  connect: async () => client,
};

test("[source-15] a draft's text is sent for search by meaning only when it is activated", async () => {
  const sent: string[] = [];
  const realFetch = globalThis.fetch;
  const saved = {
    key: process.env.ASSISTANT_EMBEDDINGS_API_KEY,
    base: process.env.ASSISTANT_EMBEDDINGS_BASE_URL,
  };
  globalThis.fetch = (async (input: unknown, init?: { body?: unknown }) => {
    sent.push(String(init?.body ?? input));
    throw new TypeError("No network in this test.");
  }) as typeof fetch;
  // A made-up key and a local address; fetch above answers instead anyway.
  process.env.ASSISTANT_EMBEDDINGS_API_KEY = "made-up-test-key";
  process.env.ASSISTANT_EMBEDDINGS_BASE_URL = "http://127.0.0.1:9/v1";
  try {
    const { createSource, transitionSource } = await import(
      "../../src/lib/sources"
    );
    const text =
      "The Example Hall eyewash station is tested every 7 days. A failed test is reported to Northfield Facilities at 555-0100.";
    const draft = await createSource(
      randomUUID(),
      {
        title: "Made-up eyewash procedure",
        publisher: "Northfield",
        revision: "2026-11-01",
        sourceUrl: "https://example.invalid/eyewash",
        scope: "Fictional test only",
        credit: "Original fictional text.",
        documentId: "",
      },
      new File([text], "eyewash.txt", { type: "text/plain" }),
    );
    assert.equal(sent.length, 0, "the draft's text left the site at upload");
    await transitionSource(randomUUID(), draft.id, "active");
    assert.ok(sent.length > 0, "the activated text was not sent for indexing");
    assert.ok(sent.some((body) => body.includes("eyewash station")));
  } finally {
    globalThis.fetch = realFetch;
    if (saved.key === undefined) delete process.env.ASSISTANT_EMBEDDINGS_API_KEY;
    else process.env.ASSISTANT_EMBEDDINGS_API_KEY = saved.key;
    if (saved.base === undefined) delete process.env.ASSISTANT_EMBEDDINGS_BASE_URL;
    else process.env.ASSISTANT_EMBEDDINGS_BASE_URL = saved.base;
  }
});
