// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-assistant-scripts-sign-in.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: gate-23. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// assistant-core#18 / tests-docs#16: /api/ask answers 401 to anyone not
// signed in, so a script that asks it without signing in can never pass.
// scripts/check-assistant-api.ts did exactly that; its signed-in successor
// is scripts/evaluate-challenge.ts --live (npm run eval:challenge).
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const scripts = path.join(__dirname, "..", "..", "scripts");

test("[gate-23] every script that asks the assistant signs in first", () => {
  const asking = readdirSync(scripts)
    .filter((name) => /\.(ts|mjs|js)$/.test(name))
    .map((name) => ({ name, text: readFileSync(path.join(scripts, name), "utf8") }))
    .filter(({ text }) => text.includes("/api/ask"));
  assert.ok(asking.length > 0);
  const unsigned = asking
    .filter(({ text }) => !/login\(|sign-in\/email|signIn\(/.test(text))
    .map(({ name }) => name);
  assert.deepEqual(unsigned, []);
});
