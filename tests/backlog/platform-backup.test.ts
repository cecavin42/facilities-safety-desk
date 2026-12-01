// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-platform-backup.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: plat-02. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Left out here (needs a helper the quality pass created; the row has other proof): "the result line names the database without its password"
// Which auth secret a back-up records. Before November 26, 2026 `npm run
// backup` loaded .env.local first and then stamped the fingerprint of
// whatever BETTER_AUTH_SECRET it then held, or of an empty one: run from a
// development folder against a hosted database, it recorded the development
// secret, and on restore day the real deployment's secret was refused.
// Every value below is a made-up, throwaway value.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Pool } from "pg";
import * as backupLib from "../../scripts/backup-lib";
import type { Snapshot } from "../../scripts/backup-lib";
import { laterExport } from "./_later";

// Round 2 (Claude, Nov 29, 2026): the repair adds assertBackupSettings; until
// then it reads as undefined (see _later.ts).
const { restore } = backupLib;
const assertBackupSettings = laterExport<(url: string, secret: string | undefined) => void>(backupLib, "assertBackupSettings");

const HOSTED = "postgresql://app:throwaway@db.example.test:5432/desk";
const LOCAL = "postgresql://postgres:throwaway@127.0.0.1:54399/postgres";

test("[plat-02] a hosted back-up needs the auth secret set in the shell", () => {
  assert.throws(
    () => assertBackupSettings(HOSTED, undefined),
    /BETTER_AUTH_SECRET/,
  );
  assert.throws(() => assertBackupSettings(HOSTED, ""), /BETTER_AUTH_SECRET/);
  assert.doesNotThrow(() =>
    assertBackupSettings(HOSTED, "throwaway-secret-".repeat(3)),
  );
});

// Round 2b, after the review: a guard. On the live code there is no settings
// check at all, so a local back-up works; the repair must keep it working.
test("[plat-02 guard] a local back-up keeps working without a shell secret", () => {
  if (typeof assertBackupSettings === "function")
    assert.doesNotThrow(() => assertBackupSettings(LOCAL, undefined));
});


test("[plat-02] npm run backup refuses a hosted database whose secret only .env.local holds", () => {
  const folder = mkdtempSync(path.join(tmpdir(), "fsd-backup-test-"));
  try {
    // A development file with a throwaway secret, as in a dev folder.
    writeFileSync(
      path.join(folder, ".env.local"),
      "BETTER_AUTH_SECRET=development-only-throwaway-secret-0000\n",
    );
    const env: NodeJS.ProcessEnv = { ...process.env };
    delete env.BETTER_AUTH_SECRET;
    // 127.0.0.2 is not the local database address the scripts accept, so it
    // stands for a hosted one; nothing listens on port 1, so no call leaves
    // this PC even if the script went on to connect.
    env.DATABASE_URL = "postgresql://app:throwaway@127.0.0.2:1/desk";
    env.FSA_BACKUP_KEY = randomBytes(32).toString("base64");
    const result = spawnSync(
      process.execPath,
      [
        path.resolve("node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        path.resolve("tsconfig.json"),
        path.resolve("scripts/backup.ts"),
      ],
      { cwd: folder, env, encoding: "utf8", timeout: 60_000 },
    );
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /BETTER_AUTH_SECRET/);
    assert.doesNotMatch(result.stderr + result.stdout, /throwaway/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("[plat-02] a restore refusal says when the back-up recorded no auth secret", async () => {
  const emptyPool = {
    query: async () => ({ rows: [{ count: "0" }] }),
  } as unknown as Pool;
  const data = {
    format: "fsd-authenticated-backup-v1",
    createdAt: "2026-11-26T00:00:00.000Z",
    authSecretFingerprint: createHash("sha256").update("").digest("hex"),
    tables: {},
    dependencies: [],
    sequences: {},
  } satisfies Snapshot;
  const saved = process.env.BETTER_AUTH_SECRET;
  process.env.BETTER_AUTH_SECRET = "throwaway-secret-".repeat(3);
  try {
    await assert.rejects(
      () => restore(data, emptyPool),
      /original auth secret[\s\S]*made with no auth secret/,
    );
  } finally {
    if (saved === undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = saved;
  }
});
