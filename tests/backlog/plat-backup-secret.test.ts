// plat-02 (finding database-503): a back-up stamps the fingerprint of
// BETTER_AUTH_SECRET and a restore refuses any other secret. Before this fix
// snapshot() stamped the fingerprint of an empty string, without a word, when
// no secret was set; on restore day the app's real secret was then refused
// with "Restore requires the original auth secret". Now a back-up with no
// secret is refused before anything is read. Invented values only (Northfield,
// 1979); the pools below are stand-ins, no database is reached.
// Written by Claude (fix-database-503, Nov 30, 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { restore, snapshot, type Snapshot } from "../../scripts/backup-lib";

const SECRET = "northfield-secret-1979-northfield-secret-1979";

function withSecret<T>(value: string | undefined, run: () => Promise<T>) {
  const saved = process.env.BETTER_AUTH_SECRET;
  if (value === undefined) delete process.env.BETTER_AUTH_SECRET;
  else process.env.BETTER_AUTH_SECRET = value;
  return run().finally(() => {
    if (saved === undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = saved;
  });
}

function countingPool() {
  const calls = { connect: 0 };
  const pool = {
    connect: async () => {
      calls.connect++;
      throw new Error("northfield stand-in: connect reached");
    },
  } as unknown as Pool;
  return { pool, calls };
}

for (const [label, value] of [
  ["unset", undefined],
  ["empty", ""],
] as const) {
  test(`plat-02: a back-up with the auth secret ${label} is refused before the database is read`, async () => {
    const { pool, calls } = countingPool();
    await withSecret(value, async () => {
      await assert.rejects(() => snapshot(pool), /BETTER_AUTH_SECRET is empty[\s\S]*No back-up was written/);
    });
    assert.equal(calls.connect, 0);
  });
}

test("plat-02 guard: with the auth secret set, a back-up still goes on to read the database", async () => {
  const { pool, calls } = countingPool();
  await withSecret(SECRET, async () => {
    await assert.rejects(() => snapshot(pool), /connect reached/);
  });
  assert.equal(calls.connect, 1);
});

function emptyTarget() {
  return {
    query: async (sql: string) => {
      if (sql.startsWith("SELECT count(*)")) return { rows: [{ count: "0" }] };
      if (sql.startsWith("SHOW server_encoding")) return { rows: [{ server_encoding: "SQL_ASCII" }] };
      throw new Error("northfield stand-in: unexpected query");
    },
  } as unknown as Pool;
}

const stamped = (secret: string) =>
  ({
    format: "fsd-authenticated-backup-v1",
    createdAt: "1979-01-01T00:00:00.000Z",
    authSecretFingerprint: createHash("sha256").update(secret).digest("hex"),
    tables: {},
    dependencies: [],
    sequences: {},
  }) satisfies Snapshot;

test("plat-02 guard: a restore under a different secret is still refused", async () => {
  await withSecret("northfield-other-secret-1979-northfield-other", async () => {
    await assert.rejects(() => restore(stamped(SECRET), emptyTarget()), /Restore requires the original auth secret/);
  });
});

test("plat-02 guard: a restore under the same secret passes the secret check", async () => {
  await withSecret(SECRET, async () => {
    // The stand-in target reports a non-UTF-8 database, so the restore stops
    // at the next check, after the secret check has passed.
    await assert.rejects(() => restore(stamped(SECRET), emptyTarget()), /must use UTF-8/);
  });
});
