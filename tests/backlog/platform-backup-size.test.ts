// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-platform-backup-size.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: plat-09. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// A restore loads each table as one JSON value, and PostgreSQL refuses one
// over 268,435,455 bytes. A back-up whose table passes the limit could be
// written but never restored. The check runs with a small made-up limit here.
// Run: npx tsx --test <this file>
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import * as backupLib from "../../scripts/backup-lib";
import type { Snapshot } from "../../scripts/backup-lib";
import { laterArgs, laterExport } from "./_later";

// Round 2 (Claude, Nov 29, 2026): the repair adds these three exports and a
// third argument to restore(); until then they read as undefined and the
// argument is ignored (see _later.ts).
const assertTablesFit = laterExport<(snapshot: Snapshot, limit: number, message: string) => void>(backupLib, "assertTablesFit");
const BACKUP_TABLE_LIMIT = laterExport<number>(backupLib, "BACKUP_TABLE_LIMIT");
const RESTORE_TABLE_LIMIT = laterExport<number>(backupLib, "RESTORE_TABLE_LIMIT");
const restore = laterArgs(backupLib.restore);

const made = (rows: number): Snapshot => ({
  format: "fsd-authenticated-backup-v1",
  createdAt: "2026-11-26T00:00:00.000Z",
  authSecretFingerprint: "",
  tables: {
    incident_records: [{ id: "S-0001", location: "Example Hall" }],
    source_versions: Array.from({ length: rows }, (_, i) => ({
      id: `v-${i}`,
      passages: "x".repeat(1_000),
    })),
  },
  dependencies: [],
  sequences: {},
});

test("[plat-09] a table over the limit is refused by name, before anything is written", () => {
  assert.throws(
    () => assertTablesFit(made(50), 20_000, "No back-up was written."),
    (error: Error) =>
      /source_versions/.test(error.message) &&
      /No back-up was written/.test(error.message) &&
      !/incident_records/.test(error.message),
  );
  assert.doesNotThrow(() => assertTablesFit(made(5), 20_000, ""));
});

test("[plat-09] the back-up limit leaves room under PostgreSQL's limit", () => {
  assert.equal(RESTORE_TABLE_LIMIT, 268_435_455);
  assert.ok(BACKUP_TABLE_LIMIT <= 200 * 1024 * 1024);
});

test("[plat-09] a restore refuses an over-limit table before touching the database", async () => {
  let touched = false;
  const pool = {
    query: async () => {
      touched = true;
      return { rows: [{ count: "0" }] };
    },
  } as unknown as Pool;
  await assert.rejects(
    () => restore(made(50), pool, 20_000),
    /source_versions[\s\S]*No table was changed/,
  );
  assert.equal(touched, false);
});
