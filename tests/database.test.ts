import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { readdirSync, readFileSync, statSync } from "node:fs";
import type { Pool } from "pg";
import { createPool } from "../src/lib/db/pool";
import { transaction } from "../src/lib/db/repository";
import { createRecords, scopedData, updateStatus } from "../src/lib/authorized-data";
import type { CurrentUser } from "../src/lib/access";
import { migrate, seed } from "../scripts/database";
import type { NewIncident } from "../src/lib/data-types";
import { startTestPostgres, type TestPostgres } from "./helpers/test-postgres";

// [rec-08] (finding database-303): until Nov 30, 2026 this file checked older helpers in
// src/lib/db/repository.ts that nothing in the product called. It now checks the code the
// product saves with (authorized-data.ts), with invented Northfield accounts.

let database: TestPostgres | undefined;
let pool: Pool;
let other: Pool;
let dbPort = 0;
const record: NewIncident = {
  eventDate: "1979-05-14", eventTime: "10:00", location: "Loading dock", buildingName: "Northfield Hall", shift: "Day",
  eventType: "Near miss", severity: "None", daysAway: null, equipment: "Forklift",
  description: "Invented database check: a blocked aisle was cleared.", immediateAction: "Supervisor notified at 555-0142.",
  reporterName: "Demo Tester", reporterEmail: "demo@northfield.example",
};
const employee: CurrentUser = { id: "nf-employee", name: "Alex Northfield", email: "alex@northfield.example", role: "user" };
const colleague: CurrentUser = { id: "nf-colleague", name: "Sam Northfield", email: "sam@northfield.example", role: "user" };
const manager: CurrentUser = { id: "nf-manager", name: "Morgan Northfield", email: "morgan@northfield.example", role: "admin" };
const count = async (db: Pool, sql: string, values: unknown[] = []) => (await db.query(sql, values)).rows[0].n as number;
const row = async (db: Pool, id: string) =>
  (await db.query("SELECT status, event_date::text AS date, updated_at::text AS at FROM incident_records WHERE id=$1", [id])).rows[0];
const refusedWith = (status: number) => (e: { status?: number }) => e.status === status;

before(async () => {
  // Folder removed on stop; a port taken in the meantime is retried (robustness-306).
  database = await startTestPostgres();
  dbPort = database.port;
  pool = createPool(database.url);
  other = createPool(database.url);
  await migrate(pool);
  await seed(pool);
  for (const u of [employee, colleague, manager])
    await pool.query(`INSERT INTO "user"(id,name,email,"emailVerified",role,banned,"createdAt","updatedAt") VALUES($1,$2,$3,true,$4,false,now(),now())`,
      [u.id, u.name, u.email, u.role]);
  // authorized-data.ts reads the shared pool from here (src/lib/database.ts).
  (globalThis as { safetyDeskPool?: Pool }).safetyDeskPool = pool;
}, { timeout: 60_000 });

after(async () => { await pool?.end(); await other?.end(); await database?.stop(); });

test("seed and migration reruns preserve shared records, statuses and stable demo dates", async () => {
  assert.equal(await count(pool, "SELECT count(*)::int AS n FROM incident_records"), 150);
  assert.equal(await count(pool, "SELECT count(*)::int AS n FROM question_log"), 80);
  const original = await row(pool, "S-0001");
  await pool.query("UPDATE incident_records SET status='Open', updated_at=now() WHERE id='S-0001'");
  await migrate(other);
  assert.equal(await seed(other, new Date("2030-01-01")), false);
  assert.equal(await count(other, "SELECT count(*)::int AS n FROM incident_records"), 150);
  const current = await row(other, "S-0001");
  assert.equal(current.status, "Open");
  assert.equal(current.date, original.date);
});

// The retired helpers saved without an owner, an audit row or the admin check, and only this
// file used them, so test:db stayed green while the real save path could break.
test("[rec-08] the unowned, unaudited write helpers are gone from db/repository and nothing imports them", () => {
  const retired = ["readData", "insertRecords", "addRecords", "changeStatus", "saveQuestion", "BatchConflict"];
  const repository = readFileSync(path.resolve("src/lib/db/repository.ts"), "utf8");
  for (const name of retired)
    assert.doesNotMatch(repository, new RegExp(`export (async )?(function|class) ${name}[^A-Za-z0-9_]`), name);
  assert.match(repository, /export async function transaction/);
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (/[.]tsx?$/.test(entry)) files.push(full);
    }
  };
  for (const dir of ["src", "scripts", "tests"]) walk(path.resolve(dir));
  const importers = files.filter(file => {
    const text = readFileSync(file, "utf8");
    return [...text.matchAll(/import[^;]*?from\s+"[^"]*db\/repository"/g)]
      .some(m => retired.some(name => new RegExp(`[^A-Za-z0-9_]${name}[^A-Za-z0-9_]`).test(m[0])));
  });
  assert.deepEqual(importers, []);
});

test("[rec-08 guard] concurrent saves get distinct ids, owned by the saver, each with an audit row", async () => {
  const before = await count(pool, "SELECT count(*)::int AS n FROM audit_log WHERE action='report.created'");
  const saved = await Promise.all(Array.from({ length: 12 }, () => createRecords(employee, [record], randomUUID())));
  const ids = saved.flatMap(r => r.ids);
  assert.equal(new Set(ids).size, 12);
  assert.equal(await count(other, "SELECT count(*)::int AS n FROM incident_records WHERE id = ANY($1) AND created_by=$2", [ids, employee.id]), 12);
  assert.equal(await count(other, "SELECT count(*)::int AS n FROM audit_log WHERE action='report.created'"), before + 12);
});

test("[rec-08 guard] a retried request returns the first ids; another person or other content is refused with 409", async () => {
  const id = randomUUID();
  const results = await Promise.all([createRecords(employee, [record, record], id), createRecords(employee, [record, record], id)]);
  assert.deepEqual(results[0].ids.slice().sort(), results[1].ids.slice().sort());
  await assert.rejects(() => createRecords(colleague, [record, record], id), refusedWith(409));
  await assert.rejects(() => createRecords(employee, [{ ...record, description: "A different invented incident." }], id), refusedWith(409));
});

test("[rec-08 guard] a failed save rolls back every record and its retry marker", async () => {
  const before = await count(pool, "SELECT count(*)::int AS n FROM incident_records");
  const id = randomUUID();
  await assert.rejects(() => createRecords(employee, [record, { ...record, severity: "Hospitalization" }], id));
  assert.equal(await count(other, "SELECT count(*)::int AS n FROM incident_records"), before);
  assert.equal((await createRecords(employee, [record], id)).ids.length, 1);
});

// plat-03 / database-301: a connection that dropped while a transaction held
// it raised an 'error' event nobody listened to, an uncaught exception on top
// of the failed request, which a host may answer by ending the process.
test("a connection dropped inside a transaction fails that request only, with no uncaught error", async () => {
  const uncaught: unknown[] = [];
  const listen = (error: unknown) => uncaught.push(error);
  process.on("uncaughtException", listen);
  const logged = console.error;
  console.error = () => {};
  try {
    const pidOf = async (client: { query: Pool["query"] }) =>
      (await client.query("SELECT pg_backend_pid() AS pid")).rows[0].pid as number;
    // Dropped between two statements.
    await assert.rejects(() => transaction(pool, async client => {
      await other.query("SELECT pg_terminate_backend($1)", [await pidOf(client)]);
      await new Promise(resolve => setTimeout(resolve, 300));
      await client.query("SELECT 1");
    }));
    // Dropped in the middle of a statement.
    await assert.rejects(() => transaction(pool, async client => {
      const pid = await pidOf(client);
      setTimeout(() => void other.query("SELECT pg_terminate_backend($1)", [pid]), 200);
      await client.query("SELECT pg_sleep(5)");
    }));
    await new Promise(resolve => setTimeout(resolve, 300));
    assert.deepEqual(uncaught, []);
  } finally {
    console.error = logged;
    process.off("uncaughtException", listen);
  }
  // Guards: the pool recovers, and a later write still commits and is seen by
  // a separate connection.
  assert.equal((await pool.query("SELECT 1 AS one")).rows[0].one, 1);
  const description = "Synthetic Northfield check from 1979: a pallet was moved.";
  const { ids: saved } = await createRecords(employee, [{ ...record, description, reporterName: "Northfield Tester" }], randomUUID());
  assert.equal(saved.length, 1);
  assert.equal(await count(other, "SELECT count(*)::int AS n FROM incident_records WHERE id=$1 AND description=$2", [saved[0], description]), 1);
});

test("[rec-08 guard] each person sees only their own reports; a manager sees all and the question log", async () => {
  const { ids: [theirs] } = await createRecords(colleague, [record], randomUUID());
  const seen = await scopedData(employee);
  assert.ok(seen.records.length > 0);
  assert.ok(!seen.records.some(r => r.id === theirs));
  assert.deepEqual(seen.questions, []);
  const all = await scopedData(manager);
  assert.ok(all.records.some(r => r.id === theirs));
  assert.equal(all.questions.length, 80);
});

test("[rec-08 guard] a status change needs a manager and the report as last seen, and leaves one audit row", async () => {
  const { ids: [id] } = await createRecords(employee, [record], randomUUID());
  const seen = (await row(pool, id)).at as string;
  await assert.rejects(() => updateStatus(employee, id, "Closed", seen), refusedWith(403));
  await assert.rejects(() => updateStatus(manager, id, "Closed", "1979-01-01T00:00:00Z"), refusedWith(409));
  const changed = await updateStatus(manager, id, "Closed", seen);
  assert.equal(changed.status, "Closed");
  assert.equal((await row(other, id)).status, "Closed");
  assert.equal(await count(other, "SELECT count(*)::int AS n FROM audit_log WHERE action='report.status_changed' AND target_id=$1", [id]), 1);
});

// database-102: one authenticator (twoFactor) row per account. Invented fixtures
// (Northfield, 1979). Written by Claude.
async function northfieldUser(p: Pool, id: string) {
  await p.query(`INSERT INTO "user"(id,name,email,"emailVerified") VALUES($1,'Northfield Tester',$2,true) ON CONFLICT (id) DO NOTHING`,
    [id, `${id}@northfield.example`]);
}
async function addTwoFactor(p: Pool, userId: string, secret: string, verified: boolean | null) {
  await p.query(`INSERT INTO "twoFactor"(id,secret,"backupCodes","userId",verified) VALUES($1,$2,'codes-1979',$3,$4)`,
    [randomUUID(), secret, userId, verified]);
}
async function indexNames(p: Pool) {
  const { rows } = await p.query(`SELECT indexname FROM pg_indexes WHERE tablename = 'twoFactor'`);
  return rows.map(r => r.indexname as string);
}

test("[database-102] two enable calls at once leave exactly one twoFactor row for the account", async () => {
  const userId = `northfield-mfa-${randomUUID()}`;
  await northfieldUser(pool, userId);
  // Better Auth's enable: findOne by userId, then create when nothing was found, with no lock.
  const enable = async (p: Pool, secret: string) => {
    const { rows } = await p.query(`SELECT id FROM "twoFactor" WHERE "userId" = $1`, [userId]);
    if (rows.length) return "found";
    await addTwoFactor(p, userId, secret, false);
    return "created";
  };
  const results = await Promise.allSettled([enable(pool, "secret-a-1979"), enable(other, "secret-b-1979")]);
  assert.ok(results.some(r => r.status === "fulfilled"), "one enable call succeeds");
  const { rows } = await other.query(`SELECT secret FROM "twoFactor" WHERE "userId" = $1`, [userId]);
  assert.equal(rows.length, 1);
});

test("[database-102] the unused index on the encrypted secret is gone and userId is unique", async () => {
  const names = await indexNames(pool);
  assert.ok(!names.includes("twoFactor_secret_idx"));
  assert.ok(names.includes("twoFactor_userId_key"));
});

test("[database-102 guard] a single row per account still saves, a second account is unaffected, and deleting the account removes its row", async () => {
  const first = `northfield-mfa-${randomUUID()}`;
  const second = `northfield-mfa-${randomUUID()}`;
  await northfieldUser(pool, first);
  await northfieldUser(pool, second);
  await addTwoFactor(pool, first, "same-encrypted-1979", true);
  await addTwoFactor(pool, second, "same-encrypted-1979", false);
  await assert.rejects(() => addTwoFactor(other, first, "another-1979", false), { code: "23505" });
  await pool.query(`UPDATE "twoFactor" SET verified = true WHERE "userId" = $1`, [second]);
  await pool.query(`DELETE FROM "user" WHERE id = $1`, [first]);
  const { rows } = await other.query(`SELECT "userId", verified FROM "twoFactor" WHERE "userId" = ANY($1)`, [[first, second]]);
  assert.deepEqual(rows, [{ userId: second, verified: true }]);
});

test("[database-102 guard] on a database that already holds duplicates, the migration keeps one row per account (the verified one)", async () => {
  const name = `dup_${randomUUID().replace(/-/g, "")}`;
  await pool.query(`CREATE DATABASE ${name}`);
  const dup = createPool(`postgresql://postgres:test-only@127.0.0.1:${dbPort}/${name}`);
  try {
    await migrate(dup);
    // Put the database back to its state before 010, with duplicate rows in it.
    await dup.query(`DROP INDEX "twoFactor_userId_key"`);
    await dup.query(`DELETE FROM schema_migrations WHERE name = '010_two_factor_one_per_user.sql'`);
    const userA = "northfield-a-1979";
    const userB = "northfield-b-1979";
    await northfieldUser(dup, userA);
    await northfieldUser(dup, userB);
    await addTwoFactor(dup, userA, "unverified-old", false);
    await addTwoFactor(dup, userA, "verified-one", true);
    await addTwoFactor(dup, userA, "unverified-new", false);
    await addTwoFactor(dup, userB, "only-one", null);
    await migrate(dup);
    const { rows } = await dup.query(`SELECT "userId", secret FROM "twoFactor" ORDER BY "userId"`);
    assert.deepEqual(rows, [{ userId: userA, secret: "verified-one" }, { userId: userB, secret: "only-one" }]);
    assert.ok((await indexNames(dup)).includes("twoFactor_userId_key"));
  } finally {
    await dup.end();
    await pool.query(`DROP DATABASE IF EXISTS ${name}`);
  }
});
