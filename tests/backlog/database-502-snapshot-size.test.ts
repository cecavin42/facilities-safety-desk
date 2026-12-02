// Written by Claude (big run, task fix-database-502, Nov 30, 2026).
// Finding database-502 (backlog row plat-09): npm run backup turns the whole
// snapshot into one string (encryptBackup, JSON.stringify(data)). Node refuses
// a string of 536,870,912 characters or more, so once the tables together pass
// that size the back-up stops with a bare "Invalid string length", even when
// every single table is under the per-table limit. The back-up must stop
// before that, naming the largest tables and saying no back-up was written.
// Run: node --conditions=react-server --import tsx --test tests/backlog/database-502-snapshot-size.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as backupLib from "../../scripts/backup-lib";
import type { Snapshot } from "../../scripts/backup-lib";
import { laterExport } from "./_later";

const assertSnapshotFits = laterExport<
  (snapshot: Snapshot, limit: number, message: string) => void
>(backupLib, "assertSnapshotFits");
const BACKUP_SNAPSHOT_LIMIT = laterExport<number>(backupLib, "BACKUP_SNAPSHOT_LIMIT");
const assertTablesFit = laterExport<
  (snapshot: Snapshot, limit: number, message: string) => void
>(backupLib, "assertTablesFit");

// Node's longest string on this PC (v24): 536,870,888 characters.
const NODE_STRING_LIMIT = 536_870_888;

const made = (rowsPerTable: number): Snapshot => ({
  format: "fsd-authenticated-backup-v1",
  createdAt: "1979-03-01T00:00:00.000Z",
  authSecretFingerprint: "",
  tables: {
    incident_records: [
      { id: "S-1979", location: "Northfield Hall", phone: "555-0142" },
    ],
    source_documents: Array.from({ length: rowsPerTable }, (_, i) => ({
      id: `d-${i}`,
      title: "Northfield safety plan 1979",
      body: "Northfield ".repeat(80),
    })),
    source_versions: Array.from({ length: rowsPerTable }, (_, i) => ({
      id: `v-${i}`,
      file_bytes: "\\x" + "4e".repeat(500),
    })),
  },
  dependencies: [],
  sequences: {},
});

const fullSize = (s: Snapshot) => Buffer.byteLength(JSON.stringify(s));

test("[database-502] a snapshot too big for one string is refused, naming the largest table, before anything is written", () => {
  const big = made(40);
  // Every table alone fits the per-table limit used here ...
  assert.doesNotThrow(() => assertTablesFit(big, 45_000, ""));
  // ... but together they do not fit the snapshot limit.
  assert.ok(fullSize(big) > 60_000);
  assert.throws(
    () => assertSnapshotFits(big, 60_000, "No back-up was written."),
    (error: Error) =>
      /No back-up was written/.test(error.message) &&
      /source_versions/.test(error.message) &&
      !/Invalid string length/.test(error.message),
  );
});

test("[database-502] guard: a snapshot under the limit passes unchanged", () => {
  const small = made(3);
  const before = JSON.stringify(small);
  assert.ok(fullSize(small) < 60_000);
  assert.doesNotThrow(() => assertSnapshotFits(small, 60_000, ""));
  assert.equal(JSON.stringify(small), before);
});

test("[database-502] the snapshot limit leaves room under Node's longest string", () => {
  assert.equal(typeof BACKUP_SNAPSHOT_LIMIT, "number");
  assert.ok(BACKUP_SNAPSHOT_LIMIT > 0);
  assert.ok(BACKUP_SNAPSHOT_LIMIT <= NODE_STRING_LIMIT - 64 * 1024 * 1024);
});

test("[database-502] npm run backup checks the snapshot before it writes a file", () => {
  const source = readFileSync("scripts/backup.ts", "utf8");
  const check = source.indexOf("assertSnapshotFits(");
  const write = source.indexOf("encryptBackup(data");
  assert.ok(check > 0, "scripts/backup.ts calls assertSnapshotFits");
  assert.ok(check < write, "the check comes before the file is written");
});
