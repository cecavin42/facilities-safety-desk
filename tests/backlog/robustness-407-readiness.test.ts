// robustness-407: test:concurrency and test:sources could only run on the
// fixed ports 54331 and 3103, cleared every sign-in lockout, and
// test:concurrency left its synthetic reports in the register. Written by
// Claude (big run, Nov 30, 2026). No server and no database: the cleanup is
// checked with a stand-in pool that records each statement. Invented
// fixtures only (Northfield, 555-01xx, 1979).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import * as client from "../../scripts/readiness-client";

const root = path.join(__dirname, "..", "..");
const read = (...p: string[]) => readFileSync(path.join(root, ...p), "utf8");
const api = client as unknown as Record<string, (...a: unknown[]) => unknown>;
const TAG = "SYNTHETIC CONCURRENCY 1979aaaa-0101-4555-8555-000000000155";

function recordingPool(rows: { id: string }[] = []) {
  const calls: { sql: string; params: unknown[] }[] = [];
  return {
    calls,
    query: async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      return { rows: /RETURNING/.test(sql) ? rows : [] };
    },
  };
}

test("[robustness-407] the checks can be pointed at an isolated copy on other local ports", () => {
  assert.equal(typeof api.readinessTarget, "function", "the app address and database port are fixed in the code");
  assert.deepEqual(
    api.readinessTarget({ READINESS_BASE_URL: "http://127.0.0.1:3261", READINESS_DB_PORT: "54461" }),
    { base: "http://127.0.0.1:3261", dbPort: "54461" },
  );
  const url = api.requireLocalDatabase("postgresql://northfield:test-only@127.0.0.1:54461/postgres", "54461") as URL;
  assert.equal(url.port, "54461");
});

test("[robustness-407] cleanup clears only the review accounts' lockouts, not every account's", async () => {
  assert.equal(typeof api.clearTestLockouts, "function", "localSetup deletes every rateLimit and auth_attempts row");
  const pool = recordingPool();
  const emails = ["Safety.Lead@Northfield.example", "crew.0155@northfield.example"];
  await api.clearTestLockouts(pool, emails, "northfield-test-secret-1979");
  for (const c of pool.calls) assert.match(c.sql, /^DELETE FROM \S+ WHERE /, `unscoped delete: ${c.sql}`);
  const attempts = pool.calls.find((c) => /auth_attempts/.test(c.sql));
  const expected = emails.map((e) =>
    createHmac("sha256", "northfield-test-secret-1979").update(e.trim().toLowerCase()).digest("hex"),
  );
  assert.deepEqual(attempts?.params, [expected]);
  const limits = pool.calls.find((c) => /"rateLimit"/.test(c.sql));
  assert.ok(limits, "the library's rate-limit rows for this machine are still cleared");
  await assert.rejects(api.clearTestLockouts(recordingPool(), emails, "") as Promise<unknown>, /BETTER_AUTH_SECRET/);
});

test("[robustness-407] test:concurrency removes the reports it made, and only those", async () => {
  assert.equal(typeof api.removeSyntheticReports, "function", "the synthetic reports stay in the register after each run");
  const pool = recordingPool([{ id: "R-1979" }, { id: "R-1980" }]);
  assert.equal(await api.removeSyntheticReports(pool, TAG), 2);
  assert.deepEqual(pool.calls[0].params, [TAG, TAG + " %"]);
  assert.match(pool.calls[1].sql, /DELETE FROM record_batches WHERE record_ids && /);
  assert.deepEqual(pool.calls[1].params, [["R-1979", "R-1980"]]);
  for (const tag of ["SYNTHETIC CONCURRENCY", "SYNTHETIC CONCURRENCY %", "Northfield dock 555-0155"]) {
    const other = recordingPool();
    await assert.rejects(api.removeSyntheticReports(other, tag) as Promise<unknown>, /run tag/);
    assert.equal(other.calls.length, 0, tag);
  }
  const script = read("scripts", "check-concurrency.ts");
  const fin = script.slice(script.indexOf("} finally"));
  assert.match(fin, /removeSyntheticReports\(pool, runTag\)/);
  assert.match(script, /description: runTag,/);
  assert.doesNotMatch(script, /DELETE FROM "rateLimit";DELETE FROM auth_attempts/);
});

test("[robustness-407 guard] without settings the checks keep the original local ports", () => {
  assert.deepEqual(api.readinessTarget({}), { base: "http://127.0.0.1:3103", dbPort: "54331" });
  assert.equal(client.BASE, (api.readinessTarget(process.env) as { base: string }).base);
});

test("[robustness-407 guard] anything that is not this machine is still refused", () => {
  for (const address of [
    "http://northfield.example:3261",
    "http://localhost:3261",
    "https://127.0.0.1:3261",
    "http://127.0.0.1:3261/api",
    "http://127.0.0.1:3261/?x=1",
    "http://crew@127.0.0.1:3261",
    "http://127.0.0.1",
    "not an address",
  ])
    assert.throws(() => api.readinessTarget({ READINESS_BASE_URL: address }), /READINESS_BASE_URL/, address);
  for (const port of ["0", "65536", "54461;", "abc"])
    assert.throws(() => api.readinessTarget({ READINESS_DB_PORT: port }), /READINESS_DB_PORT/, port);
  for (const db of [
    "postgresql://northfield:test-only@10.0.0.55:54331/postgres",
    "postgresql://northfield:test-only@localhost:54461/postgres",
    "postgresql://northfield:test-only@127.0.0.1:54462/postgres",
    undefined,
  ])
    assert.throws(() => api.requireLocalDatabase(db, "54461"), /isolated local database/, String(db));
});
