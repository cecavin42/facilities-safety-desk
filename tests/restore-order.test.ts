// database-501: a refused restore must leave the target database empty, so the
// retry with the right revision is not refused as "not empty".
// Before the repair, restore() committed the schema (migrate) before it
// compared the backup's migrations and before it loaded the rows, so a wrong
// revision or a bad row left a half-built target behind.
// Needs a local throw-away PostgreSQL server: RESTORE_TEST_DATABASE_URL must
// point at 127.0.0.1 (a pool instance's sandbox database). The test creates
// three temporary databases there and drops them at the end.
// Invented fixtures only (Northfield, 555-01xx, 1979). Written by Claude, Nov 30, 2026.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { migrate } from "../scripts/database";
import { restore, snapshot, tableHashes, type Snapshot } from "../scripts/backup-lib";

process.env.BETTER_AUTH_SECRET ??= "test-only-secret-for-restore-order-0000";
const base = process.env.RESTORE_TEST_DATABASE_URL;
if (!base) throw new Error("Set RESTORE_TEST_DATABASE_URL to a local sandbox database.");
const baseUrl = new URL(base);
if (baseUrl.hostname !== "127.0.0.1") throw new Error("Restore tests run only against 127.0.0.1.");
if (baseUrl.port === "54331") throw new Error("Never against the shared library database.");

const admin = new Pool({ connectionString: base });
const stamp = Date.now();
const made: { name: string; pool: Pool }[] = [];

async function freshDatabase(label: string) {
  const name = `fsd_t501_${label}_${stamp}`;
  await admin.query(
    `CREATE DATABASE ${name} WITH TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C'`,
  );
  const url = new URL(base!);
  url.pathname = "/" + name;
  const pool = new Pool({ connectionString: url.toString() });
  made.push({ name, pool });
  return pool;
}

async function tableCount(pool: Pool) {
  return Number(
    (
      await pool.query(
        "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'",
      )
    ).rows[0].count,
  );
}

after(async () => {
  for (const { name, pool } of made) {
    await pool.end().catch(() => {});
    if (/^fsd_t501_[a-z]+_\d+$/.test(name))
      await admin.query(`DROP DATABASE IF EXISTS ${name}`).catch(() => {});
  }
  await admin.end().catch(() => {});
});

let good: Snapshot;

test("setup: a Northfield source database and its snapshot", async () => {
  const source = await freshDatabase("source");
  await migrate(source);
  await source.query(
    "INSERT INTO question_log (id, question, answered, asked_at) VALUES ($1,$2,true,$3)",
    ["Q-NF-1", "Northfield dock 3: who do we call at 555-0142?", "1979-04-02T09:00:00Z"],
  );
  good = await snapshot(source);
  assert.ok((good.tables.schema_migrations as unknown[]).length > 1);
});

test("[database-501] a wrong-revision backup is refused and the target stays empty", async () => {
  const target = await freshDatabase("wrongrev");
  const older: Snapshot = structuredClone(good);
  const migrations = older.tables.schema_migrations as { name: string }[];
  const names = migrations.map((m) => m.name).sort();
  older.tables.schema_migrations = migrations.filter((m) => m.name !== names[names.length - 1]);
  await assert.rejects(() => restore(older, target), /Migration versions differ/);
  assert.equal(await tableCount(target), 0, "the refused restore left tables behind");
  // The retry with the matching backup now works.
  await restore(good, target);
  const rows = (await target.query("SELECT question FROM question_log WHERE id='Q-NF-1'")).rows;
  assert.equal(rows.length, 1);
});

test("[database-501] a row that fails to load leaves the target empty", async () => {
  const target = await freshDatabase("badrow");
  const broken: Snapshot = structuredClone(good);
  broken.tables.question_log = [
    { id: "Q-NF-2", question: "", answered: true, asked_at: "1979-04-02T09:00:00Z" },
  ];
  await assert.rejects(() => restore(broken, target));
  assert.equal(await tableCount(target), 0, "the failed load left tables behind");
});

test("[database-501 guard] a matching backup restores exactly and a second restore is refused", async () => {
  const target = await freshDatabase("guard");
  await restore(good, target);
  const back = await snapshot(target);
  assert.deepEqual(tableHashes(back), tableHashes(good));
  assert.deepEqual(back.sequences, good.sequences);
  await assert.rejects(() => restore(good, target), /empty database/);
});

test("[database-501 guard] a backup from another auth secret is still refused before any change", async () => {
  const target = await freshDatabase("secret");
  const other: Snapshot = { ...good, authSecretFingerprint: "0".repeat(64) };
  await assert.rejects(() => restore(other, target), /original auth secret/);
  assert.equal(await tableCount(target), 0);
});
