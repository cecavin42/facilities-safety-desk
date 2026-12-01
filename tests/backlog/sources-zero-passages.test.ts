// Written by Claude (big run, Nov 30, 2026) for finding wiring-301:
// Activate accepted a version with zero passages and retired the working
// version of that document. Invented fixtures only (Northfield, 555-01xx, 1979).
// No database and no outside call: the app's pool is a stand-in that answers
// the queries of createSource and transitionSource and records them.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

type Row = Record<string, unknown>;
type Version = { documentId: string; passages: unknown[]; state: string };
const versions = new Map<string, Version>();
const queries: string[] = [];
const answer = (sql: string, params: unknown[] = []) => {
  queries.push(sql);
  if (/FROM "user"/.test(sql)) return { rowCount: 1, rows: [{ id: params[0] }] };
  if (/max\(version\)/.test(sql)) return { rowCount: 1, rows: [{ version: 2 }] };
  if (
    /^SELECT id(,origin)? FROM source_versions WHERE document_id=\$1( ORDER BY version)?$/.test(
      sql,
    )
  ) {
    const rows = [...versions]
      .filter(([, v]) => v.documentId === params[0])
      .map(([id]) => ({ id, origin: "upload" }));
    return { rowCount: rows.length, rows };
  }
  if (/INSERT INTO source_versions/.test(sql)) {
    versions.set(params[0] as string, {
      documentId: params[1] as string,
      passages: JSON.parse(params[9] as string),
      state: "draft",
    });
    return { rowCount: 1, rows: [] };
  }
  if (/FROM source_versions WHERE id=\$1 FOR UPDATE/.test(sql)) {
    const v = versions.get(params[0] as string);
    if (!v) return { rowCount: 0, rows: [] as Row[] };
    return {
      rowCount: 1,
      rows: [
        {
          document_id: v.documentId,
          state: v.state,
          passageCount: v.passages.length,
          passage_count: v.passages.length,
        },
      ],
    };
  }
  if (/SET state='retired',retired_at=now\(\) WHERE document_id/.test(sql)) {
    for (const [id, v] of versions)
      if (v.documentId === params[0] && v.state === "active" && id !== params[1])
        v.state = "retired";
    return { rowCount: 1, rows: [] };
  }
  if (/UPDATE source_versions SET state=\$2/.test(sql)) {
    const v = versions.get(params[0] as string);
    if (v) v.state = params[1] as string;
    return { rowCount: v ? 1 : 0, rows: [] };
  }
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
// Search by meaning stays off: no embeddings key in this test.
delete process.env.ASSISTANT_EMBEDDINGS_API_KEY;

const passage = (doc: string, ver: string) => ({
  id: `${ver}:1`,
  docId: doc,
  label: "page 1",
  text: "Northfield Hall fire doors stay closed. Report a blocked door to Northfield Facilities at 555-0142. Policy adopted 1979.",
});
const fields = (documentId: string) => ({
  title: "Northfield fire door rules",
  publisher: "Northfield",
  revision: "1979-03-01",
  sourceUrl: "https://example.invalid/northfield-fire-doors",
  scope: "Fictional test only",
  credit: "Original fictional text.",
  documentId,
});
// A working document: version 1 active with one passage.
const seed = () => {
  versions.clear();
  const documentId = randomUUID();
  const working = randomUUID();
  versions.set(working, {
    documentId,
    passages: [passage(documentId, working)],
    state: "active",
  });
  return { documentId, working };
};

test("[wiring-301] pages that hold only blank lines give no passages and are refused", async () => {
  const { chunkPages } = await import("../../src/lib/sources");
  // 20 pages of two newlines: 40 characters in all, so the length guard passes.
  const pages = Array.from({ length: 20 }, (_, i) => ({
    page: i + 1,
    text: "\n\n",
  }));
  assert.throws(() => chunkPages("doc", "ver", pages), /No usable text/);
});

test("[wiring-301] a replacement TXT of 50 newlines is not saved as a draft", async () => {
  const { createSource } = await import("../../src/lib/sources");
  const { documentId, working } = seed();
  await assert.rejects(
    createSource(
      randomUUID(),
      fields(documentId),
      new File(["\n".repeat(50)], "northfield-blank.txt", { type: "text/plain" }),
    ),
    /No usable text/,
  );
  assert.equal(versions.size, 1, "a draft with no passages was saved");
  assert.equal(versions.get(working)!.state, "active");
});

test("[wiring-301] activating a stored version with no passages is refused and the working version stays active", async () => {
  const { transitionSource } = await import("../../src/lib/sources");
  const { documentId, working } = seed();
  // A draft with no passages, as an older upload could have stored it.
  const blank = randomUUID();
  versions.set(blank, { documentId, passages: [], state: "draft" });
  queries.length = 0;
  await assert.rejects(
    transitionSource(randomUUID(), blank, "active"),
    (e: { status?: number; message?: string }) =>
      e.status === 409 && /no readable text/i.test(e.message ?? ""),
  );
  assert.equal(versions.get(working)!.state, "active", "the working version was retired");
  assert.equal(versions.get(blank)!.state, "draft");
  assert.ok(
    !queries.some((q) => /SET state='retired'/.test(q)),
    "a retire query ran before the refusal",
  );
});

test("[wiring-301] guard: a version with passages still replaces the working version", async () => {
  const { createSource, transitionSource } = await import("../../src/lib/sources");
  const { documentId, working } = seed();
  const text =
    "Northfield Hall fire doors stay closed at all times.\n\nReport a blocked door to Northfield Facilities at 555-0142.";
  const draft = await createSource(
    randomUUID(),
    fields(documentId),
    new File([text], "northfield-doors.txt", { type: "text/plain" }),
  );
  assert.ok(draft.passageCount > 0);
  await transitionSource(randomUUID(), draft.id, "active");
  assert.equal(versions.get(draft.id)!.state, "active");
  assert.equal(versions.get(working)!.state, "retired");
});

test("[wiring-301] guard: a version with no passages can still be retired", async () => {
  const { transitionSource } = await import("../../src/lib/sources");
  const { documentId } = seed();
  const blank = randomUUID();
  versions.set(blank, { documentId, passages: [], state: "draft" });
  await transitionSource(randomUUID(), blank, "retired");
  assert.equal(versions.get(blank)!.state, "retired");
});
