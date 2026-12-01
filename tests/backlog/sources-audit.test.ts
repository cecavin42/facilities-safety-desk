// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-sources-audit.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: source-10. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import * as access from "../../src/lib/access";
import { laterExport } from "./_later";

// Round 2 (Claude, Nov 29, 2026): the repair adds auditDetail; until then
// it reads as undefined (see _later.ts). Nothing changes at run time.
const auditDetail = laterExport<(action: string, details: unknown) => string>(access, "auditDetail");

// No database: the app's pool is a stand-in that keeps two versions of one
// made-up source in memory, applies the updates of transitionSource to them
// and records every activity-log row.
type Version = {
  id: string;
  document_id: string;
  version: number;
  state: string;
  retired_at: number | null;
};
const v1: Version = {
  id: randomUUID(),
  document_id: "northfield-lamps",
  version: 1,
  state: "active",
  retired_at: null,
};
const v2: Version = { ...v1, id: randomUUID(), version: 2, state: "draft" };
const versions = [v1, v2];
const audit: { action: string; target: string; details: unknown }[] = [];
let clock = 1;
const answer = (sql: string, params: unknown[] = []) => {
  clock++;
  if (/FROM "user"/.test(sql)) return { rowCount: 1, rows: [{ id: params[0] }] };
  if (/^SELECT document_id,state/.test(sql)) {
    const rows = versions.filter((v) => v.id === params[0]);
    return { rowCount: rows.length, rows };
  }
  if (/^UPDATE source_versions SET state='retired'/.test(sql)) {
    const rows = versions.filter(
      (v) =>
        v.document_id === params[0] && v.state === "active" && v.id !== params[1],
    );
    for (const v of rows) {
      v.state = "retired";
      v.retired_at = clock;
    }
    return { rowCount: rows.length, rows };
  }
  if (/^UPDATE source_versions SET state=\$2/.test(sql)) {
    const v = versions.find((v) => v.id === params[0])!;
    v.state = params[1] as string;
    v.retired_at = v.state === "retired" ? clock : null;
    return { rowCount: 1, rows: [] };
  }
  if (/^INSERT INTO audit_log/.test(sql)) {
    // The action is either written in the statement or the second value.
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

test("[source-10] activating a version logs the retirement of the one it replaces", async () => {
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
  assert.deepEqual(audit[1].details, { version: 2 });
  // The activity list says which version each row is about.
  assert.equal(
    auditDetail("source.retired", audit[0].details),
    "Version 1 · Replaced by version 2",
  );
  assert.equal(auditDetail("source.activated", audit[1].details), "Version 2");
});

test("[source-10] asking again for the state a version is in changes nothing", async () => {
  const { transitionSource } = await import("../../src/lib/sources");
  const retiredAt = v1.retired_at;
  const rows = audit.length;
  await transitionSource(randomUUID(), v1.id, "retired");
  assert.equal(v1.retired_at, retiredAt, "the retirement date moved");
  await transitionSource(randomUUID(), v2.id, "active");
  assert.equal(audit.length, rows, "a repeat call wrote to the activity log");
});
