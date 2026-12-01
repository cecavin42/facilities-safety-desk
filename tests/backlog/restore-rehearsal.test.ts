// database-507. Written by Claude (fix-database-507, Nov 30, 2026).
// The restore rehearsal (npm run test:restore) could only run against
// 127.0.0.1:54331, the shared developer database, and it never tried a restore
// with the wrong auth secret, so that documented safeguard had no proof.
// Every value below is invented (Northfield, throwaway passwords, port 54399).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as backupLib from "../../scripts/backup-lib";
import { laterExport } from "./_later";

const rehearsalUrl = laterExport<(env: Record<string, string | undefined>) => URL>(
  backupLib,
  "rehearsalUrl",
);
const SHARED = "postgresql://postgres:throwaway@127.0.0.1:54331/postgres";
const SANDBOX = "postgresql://postgres:throwaway@127.0.0.1:54399/northfield";

test("[database-507] the rehearsal runs on a loopback database named by RESTORE_REHEARSAL_URL", () => {
  assert.equal(typeof rehearsalUrl, "function", "no rehearsalUrl in backup-lib");
  const url = rehearsalUrl({ DATABASE_URL: SHARED, RESTORE_REHEARSAL_URL: SANDBOX });
  assert.equal(url.port, "54399");
  assert.equal(url.pathname, "/northfield");
  assert.equal(
    rehearsalUrl({ RESTORE_REHEARSAL_URL: "postgresql://postgres:throwaway@localhost:54399/postgres" }).hostname,
    "localhost",
  );
});

test("[database-507 guard] RESTORE_REHEARSAL_URL never reaches a database off this PC", () => {
  assert.equal(typeof rehearsalUrl, "function", "no rehearsalUrl in backup-lib");
  for (const away of [
    "postgresql://app:throwaway@db.northfield.example:5432/desk",
    "postgresql://app:throwaway@127.0.0.2:54399/desk",
    "postgresql://app:throwaway@10.0.0.5:5432/desk",
  ])
    assert.throws(
      () => rehearsalUrl({ DATABASE_URL: SHARED, RESTORE_REHEARSAL_URL: away }),
      /restricted to the isolated local database/,
      away,
    );
});

test("[database-507 guard] without RESTORE_REHEARSAL_URL only 127.0.0.1:54331 is accepted, as before", () => {
  assert.equal(typeof rehearsalUrl, "function", "no rehearsalUrl in backup-lib");
  assert.equal(rehearsalUrl({ DATABASE_URL: SHARED }).port, "54331");
  for (const other of [
    SANDBOX,
    "postgresql://app:throwaway@db.northfield.example:54331/desk",
  ])
    assert.throws(
      () => rehearsalUrl({ DATABASE_URL: other }),
      /restricted to the isolated local database/,
    );
  assert.throws(() => rehearsalUrl({}));
});

test("[database-507] the rehearsal tries a restore with a changed auth secret and expects the refusal (source check)", () => {
  const check = readFileSync("scripts/check-restore.ts", "utf8");
  assert.doesNotMatch(check, /54331/, "the rehearsal still fixes its own port");
  assert.match(check, /rehearsalUrl\(\)/);
  const swap = check.search(/process\.env\.BETTER_AUTH_SECRET\s*=/);
  assert.ok(swap > 0, "the rehearsal never changes BETTER_AUTH_SECRET");
  const refusal = check.indexOf("/original auth secret/", swap);
  assert.ok(refusal > swap, "no refusal expected after the secret change");
  const realRestore = check.indexOf("await restore(decoded, target)", refusal);
  assert.ok(realRestore > refusal, "the wrong-secret try must come before the real restore, on the empty target");
  assert.match(check, /wrongAuthSecretRejected: true/);
});
