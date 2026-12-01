// Written by Claude (fix-wiring-303, Nov 30, 2026). Finding wiring-303, backlog row source-10.
// Activating a version retires the version it replaces: that retirement gets its
// own activity-log row, and asking again for the state a version is already in
// changes no date and writes no row, while an activation still gives missing
// embeddings their second chance (scripts/check-assistant-embeddings.ts relies on it).
// No database and no network: the app's pool is an in-memory stand-in with two
// versions of one made-up Northfield document, and fetch never leaves the test.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

type Version = {
  id: string;
  document_id: string;
  version: number;
  state: string;
  activated_at: number | null;
  retired_at: number | null;
};
const v1: Version = {
  id: randomUUID(),
  document_id: "northfield-boiler-1979",
  version: 1,
  state: "active",
  activated_at: 1,
  retired_at: null,
};
const v2: Version = { ...v1, id: randomUUID(), version: 2, state: "draft", activated_at: null };
const versions = [v1, v2];
const audit: { action: string; target: string; details: unknown }[] = [];
const statements: string[] = [];
let clock = 1;
const answer = (sql: string, params: unknown[] = []) => {
  clock++;
  statements.push(sql);
  if (/FROM "user"/.test(sql)) return { rowCount: 1, rows: [{ id: params[0] }] };
  if (/^SELECT document_id,state/.test(sql)) {
    const rows = versions.filter((v) => v.id === params[0]);
    return { rowCount: rows.length, rows };
  }
  if (/^SELECT passages FROM source_versions/.test(sql))
    return { rowCount: 1, rows: [{ passages: [] }] };
  if (/^UPDATE source_versions SET state='retired'/.test(sql)) {
    const rows = versions.filter(
      (v) => v.document_id === params[0] && v.state === "active" && v.id !== params[1],
    );
    for (const v of rows) {
      v.state = "retired";
      v.retired_at = clock;
    }
    return { rowCount: rows.length, rows: rows.map((v) => ({ id: v.id, version: v.version })) };
  }
  if (/^UPDATE source_versions SET state=\$2/.test(sql)) {
    const v = versions.find((v) => v.id === params[0])!;
    v.state = params[1] as string;
    if (v.state === "active") v.activated_at = clock;
    v.retired_at = v.state === "retired" ? clock : null;
    return { rowCount: 1, rows: [] };
  }
  if (/^INSERT INTO audit_log/.test(sql)) {
    const fixed = /'source\.\w+'/.exec(sql)?.[0].slice(1, -1);
    const [action, target, details] = fixed
      ? [fixed, params[1], params[2]]
      : [params[1], params[2], params[3]];
    audit.push({
      action: action as string,
      target: target as string,
      details: details === undefined ? {} : JSON.parse(details as string),
    });
    return { rowCount: 1, rows: [] };
  }
  return { rowCount: 0, rows: [] };
};
const client = {
  query: async (sql: string, params?: unknown[]) => answer(sql, params),
  release: () => {},
};
(globalThis as Record<string, unknown>).safetyDeskPool = {
  query: async (sql: string, params?: unknown[]) => answer(sql, params),
  connect: async () => client,
};

test("[wiring-303] activating version 2 writes a 'source.retired' row for version 1, then the activation row", async () => {
  const { transitionSource } = await import("../../src/lib/sources");
  await transitionSource(randomUUID(), v2.id, "active");
  assert.deepEqual(
    audit.map((a) => [a.action, a.target]),
    [
      ["source.retired", v1.id],
      ["source.activated", v2.id],
    ],
  );
  assert.deepEqual(audit[0].details, { version: 1, replacedBy: 2 });
  // Guard: the version it replaces is really retired, and only one counts.
  assert.equal(v1.state, "retired");
  assert.equal(v2.state, "active");
});

test("[wiring-303] activating an active version again moves no date and writes no row", async () => {
  const { transitionSource } = await import("../../src/lib/sources");
  const activatedAt = v2.activated_at;
  const rows = audit.length;
  await transitionSource(randomUUID(), v2.id, "active");
  assert.equal(v2.activated_at, activatedAt, "the activation date moved");
  assert.equal(audit.length, rows, "a repeat activation wrote to the activity log");
});

test("[wiring-303] retiring a retired version again moves no date and writes no row", async () => {
  const { transitionSource } = await import("../../src/lib/sources");
  const retiredAt = v1.retired_at;
  const rows = audit.length;
  await transitionSource(randomUUID(), v1.id, "retired");
  assert.equal(v1.retired_at, retiredAt, "the retirement date moved");
  assert.equal(audit.length, rows, "a repeat retirement wrote to the activity log");
});

test("[wiring-303 guard] activating an active version again still retries the missing embeddings", async () => {
  const realFetch = globalThis.fetch;
  const saved = {
    key: process.env.ASSISTANT_EMBEDDINGS_API_KEY,
    base: process.env.ASSISTANT_EMBEDDINGS_BASE_URL,
  };
  globalThis.fetch = (async () => {
    throw new TypeError("No network in this test.");
  }) as typeof fetch;
  // A made-up key and a local address; fetch above answers instead anyway.
  process.env.ASSISTANT_EMBEDDINGS_API_KEY = "made-up-test-key";
  process.env.ASSISTANT_EMBEDDINGS_BASE_URL = "http://127.0.0.1:9/v1";
  try {
    const { transitionSource } = await import("../../src/lib/sources");
    statements.length = 0;
    await transitionSource(randomUUID(), v2.id, "active");
    assert.ok(
      statements.some((s) => /^SELECT passages FROM source_versions/.test(s)),
      "the repeat activation skipped the embedding retry",
    );
  } finally {
    globalThis.fetch = realFetch;
    if (saved.key === undefined) delete process.env.ASSISTANT_EMBEDDINGS_API_KEY;
    else process.env.ASSISTANT_EMBEDDINGS_API_KEY = saved.key;
    if (saved.base === undefined) delete process.env.ASSISTANT_EMBEDDINGS_BASE_URL;
    else process.env.ASSISTANT_EMBEDDINGS_BASE_URL = saved.base;
  }
});
