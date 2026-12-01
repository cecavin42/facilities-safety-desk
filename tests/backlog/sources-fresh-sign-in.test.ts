// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-sources-fresh-sign-in.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: source-01. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// The protection stays: a change to the Source library still needs a sign-in
// from the last 15 minutes. What changes is the refusal, which must name the
// Source library and say plainly to sign in again.
test("[source-01] a stale sign-in refused at the Source library says so in plain words", async () => {
  const access = await import("../../src/lib/server-access");
  const make = (access as Record<string, unknown>).staleSignIn as
    | ((subject: "accounts" | "sources") => { message: string; status: number })
    | undefined;
  assert.equal(typeof make, "function", "no refusal that names the subject");
  const refusal = make!("sources");
  assert.equal(refusal.status, 403);
  assert.match(refusal.message, /sign in again/i);
  assert.match(refusal.message, /Source library/);
  assert.match(refusal.message, /15 minutes/);
  assert.doesNotMatch(refusal.message, /account access/);
  // Account changes keep their own sentence, which the docs quote.
  assert.equal(
    make!("accounts").message,
    "Sign out and sign in again before changing account access.",
  );
});

test("[source-01] upload, activate and retire ask for the Source library refusal", async () => {
  for (const file of [
    "src/app/api/sources/upload/route.ts",
    "src/app/api/sources/[id]/route.ts",
  ]) {
    const code = await readFile(file, "utf8");
    assert.match(
      code,
      /requireFreshAdmin\(request, "sources"\)/,
      `${file} refuses a stale sign-in with the account-access message`,
    );
  }
});

test("[source-01] the Source library page names the 15-minute rule before work is done", async () => {
  const page = (
    await readFile("src/app/(workspace)/sources/page.tsx", "utf8")
  ).replace(/\s+/g, " ");
  const mentions = page.match(/sign-in from the last 15 minutes/g) ?? [];
  // Once under the upload form, once beside Activate and Retire.
  assert.ok(mentions.length >= 2, "the page does not mention the rule");
});

// Guards (fix-wiring-302): what must not change. The 15-minute window stays,
// and the account routes keep the account-access sentence.
test("[source-01] guard: the 15-minute window and the account routes are unchanged", async () => {
  const access = (
    await readFile("src/lib/server-access.ts", "utf8")
  ).replace(/\s+/g, " ");
  assert.match(access, /> 15 \* 60_000/, "the 15-minute window changed");
  for (const file of [
    "src/app/api/admin/users/route.ts",
    "src/app/api/admin/users/[id]/route.ts",
    "src/app/api/admin/users/[id]/recovery/route.ts",
  ]) {
    const code = await readFile(file, "utf8");
    assert.match(code, /requireFreshAdmin\(request\)/, `${file} changed`);
  }
});
