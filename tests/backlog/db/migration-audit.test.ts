// database-202: migration 007 retired three reference documents with a bare
// UPDATE, so the administrator's audit page (it reads only audit_log) never
// shows those retirements. A follow-up migration must write one system entry
// ('source.retired', no actor) per version 007 retired, and nothing else.
// The test starts its own throw-away PostgreSQL (port BACKLOG_DB_PORT, default
// 54346 like _db.ts), applies migrations 001-006, adds made-up versions
// (organisation Northfield, year 1979) under the three document ids 007
// names, then applies the rest. Written by Claude (fix-database-202, Nov 30, 2026).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { cp, mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import type { Pool } from "pg";
import { createPool } from "../../../src/lib/db/pool";
import { migrate } from "../../../scripts/database";

const PORT = Number(process.env.BACKLOG_DB_PORT ?? 54346);
const RETIRED_BY_007 = ["ut-sags130-k", "ut-saad022-k", "ut-saad021-k"];
const home = process.cwd();
const dir = path.resolve(`.test-db/migration-audit-${randomUUID()}`);
let server: EmbeddedPostgres | undefined;
let pool: Pool | undefined;
let folder: string | undefined;

async function portFree(port: number) {
  return new Promise<boolean>((resolve) => {
    const s = createServer();
    s.once("error", () => resolve(false));
    s.listen(port, "127.0.0.1", () => s.close(() => resolve(true)));
  });
}

before(async () => {
  if (!(await portFree(PORT))) throw new Error(`port ${PORT} is in use: not starting a test database`);
  server = new EmbeddedPostgres({
    databaseDir: dir, user: "postgres", password: "test-only", port: PORT, persistent: false,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    postgresFlags: ["-c", "listen_addresses=127.0.0.1"], onLog: () => {}, onError: () => {},
  });
  await server.initialise();
  await server.start();
  pool = createPool(`postgresql://postgres:test-only@127.0.0.1:${PORT}/postgres`);
  folder = await mkdtemp(path.join(tmpdir(), "fsd-migration-audit-"));
  await mkdir(path.join(folder, "db/migrations"), { recursive: true });
}, { timeout: 120_000 });
after(async () => {
  process.chdir(home);
  await pool?.end().catch(() => {});
  await server?.stop().catch(() => {});
  if (folder) await rm(folder, { recursive: true, force: true });
  await rm(dir, { recursive: true, force: true });
});

async function migrateUpTo(last: string | null) {
  const all = (await readdir(path.join(home, "db/migrations"))).filter((f) => f.endsWith(".sql")).sort();
  for (const f of all.filter((f) => last === null || f <= last))
    await cp(path.join(home, "db/migrations", f), path.join(folder!, "db/migrations", f));
  process.chdir(folder!);
  try {
    await migrate(pool!);
  } finally {
    process.chdir(home);
  }
}

async function version(documentId: string, state: "active" | "retired", retiredAt: string | null = null) {
  const id = randomUUID();
  await pool!.query(
    `INSERT INTO source_versions(id,document_id,version,title,publisher,revision,source_url,scope,credit,origin,state,passages,content_hash,activated_at,retired_at)
     VALUES($1,$2,(SELECT COALESCE(max(version),0)+1 FROM source_versions WHERE document_id=$2),$3,'Northfield Facilities','1979','https://northfield.example/doc','Northfield campus','Northfield','bundled',$4,'[]','hash-1979',now(),$5)`,
    [id, documentId, `Northfield procedure ${documentId}`, state, retiredAt],
  );
  return id;
}

const retiredEntries = async () =>
  (await pool!.query("SELECT count(*)::int AS n FROM audit_log WHERE action='source.retired'")).rows[0].n as number;

test("[database-202] versions retired by migration 007 get a 'source.retired' audit entry; others are left alone", { timeout: 120_000 }, async () => {
  await migrateUpTo("006_session_mfa_assurance.sql");
  const active = await Promise.all(RETIRED_BY_007.map((d) => version(d, "active")));
  // Guard: a version retired earlier in the app already has its own entry and keeps only that one.
  const earlier = await version(RETIRED_BY_007[0], "retired", "1979-06-01T12:00:00Z");
  await pool!.query("INSERT INTO audit_log(actor_id,action,target_id,occurred_at) VALUES(NULL,'source.retired',$1,'1979-06-01T12:00:00Z')", [earlier]);
  // Guard: a document 007 does not name stays active, with no entry.
  const other = await version("northfield-ladder-1979", "active");

  await migrateUpTo(null);

  const { rows } = await pool!.query(
    "SELECT a.target_id, a.actor_id, a.details, a.occurred_at, v.retired_at FROM audit_log a JOIN source_versions v ON v.id::text=a.target_id WHERE a.action='source.retired'",
  );
  const byTarget = new Map(rows.map((r) => [r.target_id as string, r]));
  for (const id of active) {
    const row = byTarget.get(id);
    assert.ok(row, "a version retired by migration 007 has no audit entry, so the audit page never shows it");
    assert.equal(row.actor_id, null, "the entry is a system entry, not tied to a person");
    assert.equal(new Date(row.occurred_at).getTime(), new Date(row.retired_at).getTime(), "the entry carries the time the version was retired");
    assert.match(JSON.stringify(row.details), /007/, "the entry says the migration did it");
  }
  assert.equal(rows.filter((r) => r.target_id === earlier).length, 1, "a version retired earlier got a second entry");
  assert.equal(byTarget.has(other), false, "a document 007 does not name got an entry");
  assert.equal(rows.length, 4);
  const { rows: [state] } = await pool!.query("SELECT state FROM source_versions WHERE id=$1", [other]);
  assert.equal(state.state, "active", "a document 007 does not name was retired");

  // Guard: running the migrations again adds nothing.
  await migrateUpTo(null);
  assert.equal(await retiredEntries(), 4, "running the migrations again added entries");
});

test("[database-202 guard] on a database without those documents the migrations write no retirement entry", async () => {
  await pool!.query("CREATE DATABASE northfield_empty");
  const outer = pool!;
  pool = createPool(`postgresql://postgres:test-only@127.0.0.1:${PORT}/northfield_empty`);
  try {
    await migrateUpTo(null);
    assert.equal(await retiredEntries(), 0);
  } finally {
    await pool.end();
    pool = outer;
  }
});
