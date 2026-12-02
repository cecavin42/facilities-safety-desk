// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-sources-duplicates.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: source-09. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

// No database: the app's pool is a stand-in that keeps the versions in
// memory and answers the queries of createSource. Made-up text only.
type Version = {
  id: string;
  documentId: string;
  title: string;
  state: string;
  hash: string;
};
const versions: Version[] = [];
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
    versions.push({
      id: params[0] as string,
      documentId: params[1] as string,
      title: params[3] as string,
      state: "draft",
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
    const rows = versions.filter(
      (v) => v.hash === params[0] && v.state !== "retired",
    );
    return { rowCount: rows.length, rows };
  }
  if (/FROM source_versions WHERE document_id=\$1/.test(sql)) {
    const rows = versions.filter((v) => v.documentId === params[0]);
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
  revision: "2026-11-01",
  sourceUrl: "https://example.invalid/fire-doors",
  scope: "Fictional test only",
  credit: "Original fictional text.",
  documentId,
});
const file = (text: string) =>
  new File([text], "fire-doors.txt", { type: "text/plain" });

test("[source-09] the same file cannot be loaded again as a new source", async () => {
  const { createSource } = await import("../../src/lib/sources");
  const text =
    "Fire doors in Example Hall stay closed. A propped door is reported to Northfield Facilities at 555-0100.";
  await createSource(randomUUID(), fields("Made-up fire door rule"), file(text));
  await assert.rejects(
    createSource(randomUUID(), fields("Fire doors (again)"), file(text)),
    (e: { message: string; status?: number }) => {
      assert.equal(e.status, 409);
      assert.match(e.message, /already in the library/);
      assert.match(e.message, /Made-up fire door rule/);
      return true;
    },
  );
  assert.equal(versions.filter((v) => v.title === "Fire doors (again)").length, 0);
});

test("[source-09 guard] a retired copy does not block a new source, and a version keeps its own check", async () => {
  const { createSource } = await import("../../src/lib/sources");
  const text =
    "Example Hall laundry room dryers are cleaned of lint after every load. Call 555-0100 for a broken dryer.";
  const first = await createSource(
    randomUUID(),
    fields("Made-up laundry rule"),
    file(text),
  );
  const stored = versions.find((v) => v.id === first.id)!;
  await assert.rejects(
    createSource(
      randomUUID(),
      fields("Made-up laundry rule", stored.documentId),
      file(text),
    ),
    /already a version of that source/,
  );
  stored.state = "retired";
  const again = await createSource(
    randomUUID(),
    fields("Made-up laundry rule, reloaded"),
    file(text),
  );
  assert.ok(again.id);
});
