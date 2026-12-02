// robustness-401 (written by Claude, Nov 30, 2026, big run fix-robustness-401).
// npm run test:sources retires the bundled forklift rule (cfr-1910-178) to
// prove that retiring works, then switches it back on. It never read the
// answer to that PATCH, so a refused restore (403 when the admin session is
// older than 15 minutes, 404, 500) still printed 7 of 7 PASS and left the
// local library without the rule. The clean-up PATCHes were unchecked too.
// Invented fixtures only (Northfield, 1979).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { setSourceState, cleanUpSources } from "../../scripts/source-state";

type Call = { path: string; method?: string; body?: unknown };
const fakeAdmin = (answer: (call: Call) => number) => {
  const calls: Call[] = [];
  return {
    calls,
    async request(p: string, method?: string, body?: unknown) {
      const call = { path: p, method, body };
      calls.push(call);
      const status = answer(call);
      return { status, data: status === 200 ? { success: true } : { error: "Northfield fixture refusal" } };
    },
  };
};
const isRestore = (c: Call) => (c.body as { state?: string } | undefined)?.state === "active";

test("[robustness-401] a refused switch back on of the bundled rule is an error naming the source", async () => {
  const admin = fakeAdmin(() => 403);
  await assert.rejects(
    setSourceState(admin, "northfield-forklift-1979", "active"),
    /northfield-forklift-1979.*403/,
  );
  assert.deepEqual(admin.calls, [
    { path: "/api/sources/northfield-forklift-1979", method: "PATCH", body: { state: "active", reviewed: true } },
  ]);
});

test("[robustness-401] clean-up reports a bundled rule that was not switched back on, and still retires the test sources", async () => {
  const admin = fakeAdmin((c) => (isRestore(c) ? 500 : 200));
  const problems = await cleanUpSources(admin, ["northfield-draft-1979", "northfield-pdf-1979"], "northfield-forklift-1979");
  assert.equal(admin.calls.length, 3, "every test source is retired and the restore is tried once");
  assert.equal(problems.length, 1);
  assert.match(problems[0], /northfield-forklift-1979/);
  assert.match(problems[0], /NOT switched back on/);
});

test("[robustness-401] guard: a clean run reports nothing and sends the same PATCHes as before", async () => {
  const admin = fakeAdmin(() => 200);
  assert.deepEqual(await cleanUpSources(admin, ["northfield-draft-1979"], "northfield-forklift-1979"), []);
  assert.deepEqual(await cleanUpSources(admin, [], undefined), []);
  assert.deepEqual(
    admin.calls.map((c) => [c.path, c.method, c.body]),
    [
      ["/api/sources/northfield-draft-1979", "PATCH", { state: "retired", reviewed: true }],
      ["/api/sources/northfield-forklift-1979", "PATCH", { state: "active", reviewed: true }],
    ],
  );
  const ok = await setSourceState(admin, "northfield-draft-1979", "retired");
  assert.equal(ok.status, 200);
});

test("[robustness-401] check-sources reads the answer of every source PATCH and fails the run on a missed restore (source check)", () => {
  const code = readFileSync(path.join(__dirname, "..", "..", "scripts", "check-sources.ts"), "utf8");
  // No bare `await admin.request(`/api/sources/${...}`, "PATCH", ...)` statement
  // whose status nobody reads: every state change goes through setSourceState.
  assert.doesNotMatch(code, /^\s*await admin\.request\(`\/api\/sources\/\$\{[^}]+\}`,\s*"PATCH"/m);
  assert.match(code, /setSourceState\(admin,\s*originalActive,\s*"active"\)/);
  assert.match(code, /cleanUpSources\(/);
  assert.match(code, /process\.exitCode = 1/);
});
