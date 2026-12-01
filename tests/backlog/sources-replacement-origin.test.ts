// Written by Claude (big run task fix-rag-403, Nov 30, 2026). Finding rag-403.
// A new version of a bundled regulation must stay a regulation: it keeps the
// origin of its earlier versions, so it never passes for the organisation's
// own procedure in local-fact questions. A brand-new upload stays "upload".
// No database: the app's pool is a stand-in that keeps versions in memory.
// Made-up text only (Northfield, 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { eligiblePassages, type Catalog } from "../../src/lib/source-types";

type Version = {
  id: string;
  documentId: string;
  version: number;
  origin: string;
  hash: string;
};
const versions: Version[] = [
  {
    id: "seed-cfr",
    documentId: "cfr-1910-178",
    version: 1,
    origin: "bundled",
    hash: "seed-hash-cfr",
  },
];
const answer = (sql: string, params: unknown[] = []) => {
  if (/FROM "user"/.test(sql)) return { rowCount: 1, rows: [{ id: params[0] }] };
  if (/max\(version\)/.test(sql))
    return {
      rowCount: 1,
      rows: [
        {
          version:
            versions.filter((v) => v.documentId === params[0]).length + 1,
        },
      ],
    };
  if (/INSERT INTO source_versions/.test(sql)) {
    // The origin is either a literal in the SQL or a bound parameter.
    const literal = /'(upload|bundled)','draft'/.exec(sql)?.[1];
    versions.push({
      id: params[0] as string,
      documentId: params[1] as string,
      version: params[2] as number,
      origin: literal ?? (params.at(-1) as string),
      hash: params[10] as string,
    });
    return { rowCount: 1, rows: [] };
  }
  if (/FROM source_versions WHERE document_id=\$1 AND content_hash=\$2/.test(sql)) {
    const rows = versions.filter(
      (v) => v.documentId === params[0] && v.hash === params[1],
    );
    return { rowCount: rows.length, rows };
  }
  if (/FROM source_versions WHERE content_hash=\$1/.test(sql)) {
    const rows = versions.filter((v) => v.hash === params[0]);
    return { rowCount: rows.length, rows };
  }
  if (/FROM source_versions WHERE document_id=\$1/.test(sql)) {
    const rows = versions
      .filter((v) => v.documentId === params[0])
      .sort((a, b) => a.version - b.version);
    return { rowCount: rows.length, rows };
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

const fields = (title: string, documentId = "") => ({
  title,
  publisher: "Northfield",
  revision: "1979-01-01",
  sourceUrl: "https://example.invalid/northfield",
  scope: "Fictional test only",
  credit: "Original fictional text.",
  documentId,
});
const file = (text: string) =>
  new File([text], "northfield.txt", { type: "text/plain" });

test("[rag-403] a new version of a bundled regulation stays bundled", async () => {
  const { createSource } = await import("../../src/lib/sources");
  await createSource(
    "admin-1",
    fields("Powered industrial trucks (corrected 1979 text)", "cfr-1910-178"),
    file(
      "Fictional corrected rule text for powered industrial trucks. Operators are trained and evaluated before driving.",
    ),
  );
  const added = versions.filter((v) => v.documentId === "cfr-1910-178");
  assert.equal(added.length, 2);
  assert.equal(added[1].origin, "bundled");
});

test("[rag-403] guard: a brand-new upload is still the organisation's own document", async () => {
  const { createSource } = await import("../../src/lib/sources");
  await createSource(
    "admin-1",
    fields("Northfield acid spill procedure"),
    file(
      "Northfield acid spill procedure. Call Northfield Facilities at 555-0142 and use the spill kit in room 1979.",
    ),
  );
  const own = versions.find((v) => v.documentId !== "cfr-1910-178");
  assert.ok(own);
  assert.equal(own.origin, "upload");
});

test("[rag-403] guard: a new version of an own document stays an upload", async () => {
  const { createSource } = await import("../../src/lib/sources");
  const own = versions.find((v) => v.documentId !== "cfr-1910-178")!;
  await createSource(
    "admin-1",
    fields("Northfield acid spill procedure (revised)", own.documentId),
    file(
      "Northfield acid spill procedure, revised. Call Northfield Facilities at 555-0143 before cleanup.",
    ),
  );
  const all = versions.filter((v) => v.documentId === own.documentId);
  assert.equal(all.length, 2);
  assert.equal(all[1].origin, "upload");
});

test("[rag-403] guard: a bundled regulation stays out of a local-fact question", () => {
  const doc = (id: string, origin: string, title: string) => ({
    id,
    title,
    owner: "Northfield (fictional)",
    dated: "1979 · version 2",
    url: "https://example.invalid/" + id,
    credit: "Fictional text for tests.",
    origin,
    scope: "Fictional",
  });
  const catalog = {
    documents: [
      doc("cfr-1910-178", "bundled", "Powered industrial trucks"),
      doc("northfield-spill", "upload", "Northfield acid spill procedure"),
    ],
    passages: [
      {
        id: "cfr-1910-178:1",
        docId: "cfr-1910-178",
        label: "Section 1",
        text: "Fictional rule text about acid spill cleanup near battery charging areas for trucks.",
      },
      {
        id: "northfield-spill:1",
        docId: "northfield-spill",
        label: "Section 1",
        text: "Northfield acid spill cleanup: call 555-0142 and use the spill kit.",
      },
    ],
  } as unknown as Catalog;
  const ids = new Set(
    eligiblePassages("How do we clean up an acid spill?", catalog).map(
      (p) => p.docId,
    ),
  );
  assert.ok(ids.has("northfield-spill"));
  assert.ok(!ids.has("cfr-1910-178"));
});
