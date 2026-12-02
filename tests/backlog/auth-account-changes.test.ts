// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-auth-account-changes.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog rows: auth-06, auth-06 guard, auth-07, auth-08, auth-08 guard.
// Recovery runs only where sign-in is configured.
process.env.BETTER_AUTH_SECRET ??= "test-secret-only-".repeat(4);
process.env.BETTER_AUTH_URL ??= "https://desk.example.invalid";

import { test } from "node:test";
import assert from "node:assert/strict";
import type { CurrentUser } from "../../src/lib/access";
import { updateAccount as updateOnLive } from "../../src/lib/authorized-data";
import { laterArgs } from "./_later";

// Round 2 (Claude, Nov 29, 2026): the repair adds a fifth argument (the
// fields as they were read); see _later.ts. Nothing changes at run time.
const updateAccount = laterArgs(updateOnLive);

// A stand-in for the database: every statement is written down and answered
// by the first rule whose pattern matches it.
type Call = { text: string; values: unknown[] };
function standIn(rules: [RegExp, unknown[]][] = []) {
  const calls: Call[] = [];
  const query = async (text: string, values: unknown[] = []) => {
    calls.push({ text, values });
    const rule = rules.find(([pattern]) => pattern.test(text));
    return { rows: rule ? rule[1] : [], rowCount: rule ? rule[1].length : 0 };
  };
  (globalThis as { safetyDeskPool?: unknown }).safetyDeskPool = {
    query,
    connect: async () => ({ query, release() {} }),
  };
  return calls;
}
const manager: CurrentUser = {
  id: "manager-a",
  name: "Morgan Manager",
  email: "morgan@northfield.example",
  role: "admin",
};
const asManager: [RegExp, unknown[]] = [
  /SELECT role, banned FROM "user"/,
  [{ role: "admin", banned: false }],
];
const target = (role: string, banned: boolean): [RegExp, unknown[]] => [
  /SELECT role,banned FROM "user" WHERE id=\$1 FOR UPDATE/,
  [{ role, banned }],
];
const wrote = (calls: Call[]) => calls.some((c) => /UPDATE "user"/.test(c.text));

test("[auth-06] a save from a page that still shows an account as active cannot switch it back on", async () => {
  // Manager C has switched X off; manager A's page, loaded earlier, still
  // shows X as an active Employee, and A saves the row with a new role.
  const calls = standIn([asManager, target("user", true)]);
  await assert.rejects(
    updateAccount(manager, "user-x", "admin", true, {
      role: "user",
      active: true,
    }),
    (e: { status?: number; message?: string }) =>
      e.status === 409 && /account changed/i.test(e.message ?? ""),
  );
  assert.equal(wrote(calls), false);
});

test("[auth-06] a save from a page that still shows the old role cannot undo a promotion", async () => {
  // Manager A made the colleague a Safety manager; B's page still shows
  // Employee and B saves that row.
  const calls = standIn([asManager, target("admin", false)]);
  await assert.rejects(
    updateAccount(manager, "user-x", "user", true, {
      role: "user",
      active: true,
    }),
    (e: { status?: number }) => e.status === 409,
  );
  assert.equal(wrote(calls), false);
});

test("[auth-06 guard] a save from a page that shows the account as it stands goes through", async () => {
  const calls = standIn([asManager, target("user", false)]);
  await updateAccount(manager, "user-x", "admin", true, {
    role: "user",
    active: true,
  });
  assert.equal(wrote(calls), true);
});

test("[auth-07] a manager switched off or made an Employee loses the recovery links they issued", async () => {
  for (const [role, active] of [
    ["admin", false],
    ["user", true],
  ] as const) {
    const calls = standIn([asManager, target("admin", false), [/count\(\*\)/, [{ n: 3 }]]]);
    await updateAccount(manager, "manager-b", role, active);
    const removed = calls.find((c) =>
      /DELETE FROM account_recovery WHERE issued_by=\$1 AND used_at IS NULL/.test(c.text),
    );
    assert.ok(removed, `links issued by a manager now ${role}/${active} are removed`);
    assert.deepEqual(removed.values, ["manager-b"]);
  }
  // A manager who stays an active manager keeps the links they issued.
  const calls = standIn([asManager, target("user", false)]);
  await updateAccount(manager, "user-x", "admin", true);
  assert.ok(!calls.some((c) => /WHERE issued_by=/.test(c.text)));
});

test("[auth-07] a recovery link works only while the manager who issued it is an active manager", async () => {
  const calls = standIn();
  const { redeemRecovery } = await import("../../src/lib/recovery");
  // No link matches in the stand-in, so the link is refused; what matters is
  // the lookup, which must ask that the issuer is still an active manager.
  await assert.rejects(
    redeemRecovery("A".repeat(43), "a brand new password of length"),
    (e: { status?: number }) => e.status === 400,
  );
  const lookup = calls.find((c) => /FROM account_recovery r/.test(c.text))!;
  assert.match(
    lookup.text,
    /JOIN "user" i ON i\.id=r\.issued_by AND i\.role='admin' AND COALESCE\(i\.banned,false\)=false/,
  );
});

test("[auth-07 guard] the recovery lookup still checks the link and the account it is for", async () => {
  // Northfield, 1979: the issuer check is added, nothing else is loosened.
  const calls = standIn();
  const { redeemRecovery } = await import("../../src/lib/recovery");
  await assert.rejects(
    redeemRecovery("B".repeat(43), "northfield safety desk 1979"),
    (e: { status?: number }) => e.status === 400,
  );
  const lookup = calls.find((c) => /FROM account_recovery r/.test(c.text))!;
  for (const part of [
    /JOIN "user" u ON u\.id=r\.user_id/,
    /r\.token_hash=\$1/,
    /r\.used_at IS NULL/,
    /r\.expires_at>now\(\)/,
    /COALESCE\(u\.banned,false\)=false/,
    /FOR UPDATE OF r,u/,
  ])
    assert.match(lookup.text, part);
  // Nothing was changed for a link that did not match.
  assert.ok(!calls.some((c) => /UPDATE "account"|DELETE FROM "session"/.test(c.text)));
});

test("[auth-08] the only active manager can change a switched-off manager's account", async () => {
  // A is the only active manager; B, a manager who left, is switched off.
  for (const [role, active] of [
    ["user", false],
    ["admin", false],
  ] as const) {
    const calls = standIn([asManager, target("admin", true), [/count\(\*\)/, [{ n: 1 }]]]);
    await updateAccount(manager, "manager-b", role, active);
    assert.equal(wrote(calls), true, `B saved as ${role}/${active}`);
  }
});

test("[auth-08 guard] the last active manager cannot be switched off or made an Employee", async () => {
  // A stand-in where the count finds a single active manager: the rule
  // still refuses to take away the last one.
  const calls = standIn([asManager, target("admin", false), [/count\(\*\)/, [{ n: 1 }]]]);
  await assert.rejects(
    updateAccount(manager, "manager-b", "user", true),
    (e: { status?: number; message?: string }) =>
      e.status === 409 && /active administrator must remain/.test(e.message ?? ""),
  );
  assert.equal(wrote(calls), false);
});
