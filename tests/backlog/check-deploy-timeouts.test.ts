// wiring-709: the question route stops at 30 seconds (src/app/api/ask/route.ts).
// One question waits for its embedding, then for Claude (no retry), so the two
// allowed timeouts together must leave room for the database and the passages
// fallback. The deployment settings check must report a pair that does not fit.
// Invented fixtures only (Northfield); no real key, no network call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";

const root = path.resolve(__dirname, "..", "..");

function runCheck(extra: Record<string, string>) {
  const env: Record<string, string> = {};
  // Only the basics a child process needs; no real setting is inherited.
  for (const name of ["PATH", "Path", "SystemRoot", "TEMP", "TMP", "HOME", "USERPROFILE"])
    if (process.env[name]) env[name] = process.env[name] as string;
  // Local target: no database is opened; problems are only printed.
  Object.assign(env, extra);
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", path.join("scripts", "check-deploy-config.ts")],
    {
      cwd: root,
      env: env as NodeJS.ProcessEnv,
      encoding: "utf8",
      timeout: 60_000,
    },
  );
  return `${result.stdout}\n${result.stderr}`;
}

const keys = {
  ASSISTANT_CLAUDE_API_KEY: "northfield-test-claude-key-1979",
  ASSISTANT_EMBEDDINGS_API_KEY: "northfield-test-embeddings-key-1979",
};
const sumProblem = /together must be 25000 or less/;

test("timeouts that add up past the route limit are reported", () => {
  const out = runCheck({
    ...keys,
    ASSISTANT_CLAUDE_TIMEOUT_MS: "25000",
    ASSISTANT_EMBEDDINGS_TIMEOUT_MS: "10000",
  });
  assert.match(out, /Assistant AI writing: on/);
  assert.match(out, sumProblem);
});

test("guard: the defaults (15000 + 2500) pass without the timeout problem", () => {
  const out = runCheck({ ...keys });
  assert.match(out, /Assistant AI writing: on/);
  assert.match(out, /Assistant semantic search: on/);
  assert.doesNotMatch(out, sumProblem);
});

test("guard: a pair at exactly 25000 passes", () => {
  const out = runCheck({
    ...keys,
    ASSISTANT_CLAUDE_TIMEOUT_MS: "20000",
    ASSISTANT_EMBEDDINGS_TIMEOUT_MS: "5000",
  });
  assert.doesNotMatch(out, sumProblem);
});

test("guard: with semantic search off, the Claude upper bound alone still passes", () => {
  const out = runCheck({
    ASSISTANT_CLAUDE_API_KEY: keys.ASSISTANT_CLAUDE_API_KEY,
    ASSISTANT_CLAUDE_TIMEOUT_MS: "25000",
    ASSISTANT_EMBEDDINGS_TIMEOUT_MS: "10000",
  });
  assert.match(out, /Assistant semantic search: off/);
  assert.doesNotMatch(out, sumProblem);
});

test("guard: each setting's own range check is unchanged", () => {
  const out = runCheck({
    ...keys,
    ASSISTANT_CLAUDE_TIMEOUT_MS: "26000",
  });
  assert.match(out, /ASSISTANT_CLAUDE_TIMEOUT_MS must be 1000 to 25000/);
});
