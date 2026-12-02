// Written by Claude (big run task fix-wiring-404, Nov 30, 2026).
// Backlog row: auth-06; run finding: wiring-404.
// The check itself lives in updateAccount (tests/backlog/auth-account-changes.test.ts).
// This file checks the wiring around it: the Team access page must send what
// it showed for the account, and the PATCH route must pass it on. Without
// both, a page loaded before another manager switched an account off still
// switches it back on when any field of that row is saved.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const src = (...parts: string[]) =>
  readFileSync(path.join(__dirname, "..", "..", "src", ...parts), "utf8");
const page = src("app", "(workspace)", "admin", "page.tsx");
const route = src("app", "api", "admin", "users", "[id]", "route.ts");

test("[auth-06] the Team access page sends the role and state it showed for the account", () => {
  const save = page.match(/async function access\([\s\S]*?\r?\n  \}\r?\n/)?.[0] ?? "";
  assert.ok(save, "the access() handler is found");
  assert.match(save, /expected:\s*\{\s*role:\s*user\.role,\s*active:\s*!user\.banned\s*\}/);
});

test("[auth-06] the PATCH route passes what the page showed on to updateAccount", () => {
  assert.match(route, /body\.expected/);
  assert.match(route, /updateAccount\([\s\S]*?body\.active,\s*\n\s*expected/);
});

test("[auth-06 guard] the route still requires role and active, and still checks a fresh manager sign-in", () => {
  assert.match(route, /requireFreshAdmin\(request\)/);
  assert.match(
    route,
    /typeof body\.role !== "string" \|\| typeof body\.active !== "boolean"/,
  );
});
