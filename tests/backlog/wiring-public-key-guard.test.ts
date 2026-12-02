// wiring-704 (Claude, Nov 30, 2026): docs/DEPLOYMENT.md says the build stops
// when a NEXT_PUBLIC_ setting holds a Claude key. The guard looked only at the
// setting's name, and preview builds skipped it. Invented values only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { claudeSettings } from "../../src/lib/assistant/claude-settings";
import { embeddingSettings } from "../../src/lib/assistant/embedding-settings";

test("[wiring-704] a Claude key under a NEXT_PUBLIC_ name that does not say Claude is still caught", () => {
  const s = claudeSettings({
    NODE_ENV: "test",
    NEXT_PUBLIC_AI_KEY: "sk-ant-northfield-0000",
  });
  assert.equal(s.on, false);
  assert.ok(s.problems.some((p) => /NEXT_PUBLIC_AI_KEY/.test(p)), "a sk-ant- value in NEXT_PUBLIC_AI_KEY passes");
  assert.ok(s.problems.every((p) => !/northfield-0000/.test(p)), "the value must never be printed");

  const same = claudeSettings({
    NODE_ENV: "test",
    ASSISTANT_CLAUDE_API_KEY: "northfield-key-1979",
    NEXT_PUBLIC_HELPER: "northfield-key-1979",
  });
  assert.equal(same.on, false);
  assert.ok(same.problems.some((p) => /NEXT_PUBLIC_HELPER/.test(p)), "the Claude key copied into a NEXT_PUBLIC_ setting passes");
});

test("[wiring-704] an embeddings key under any NEXT_PUBLIC_ name is caught", () => {
  const s = embeddingSettings({
    NODE_ENV: "test",
    NEXT_PUBLIC_SEARCH: "pa-northfield-0101",
  });
  assert.ok(s.problems.some((p) => /NEXT_PUBLIC_SEARCH/.test(p)), "a pa- value in NEXT_PUBLIC_SEARCH passes");
  const same = embeddingSettings({
    NODE_ENV: "test",
    ASSISTANT_EMBEDDINGS_API_KEY: "northfield-embed-1979",
    NEXT_PUBLIC_X: "northfield-embed-1979",
  });
  assert.equal(same.on, false);
  assert.ok(same.problems.some((p) => /NEXT_PUBLIC_X/.test(p)));
});

test("[wiring-704] guard: ordinary NEXT_PUBLIC_ settings and the name rule are unchanged", () => {
  const plain: NodeJS.ProcessEnv = { NODE_ENV: "test", NEXT_PUBLIC_SITE_NAME: "Northfield", NEXT_PUBLIC_PHONE: "555-0142", NEXT_PUBLIC_EMPTY: "" };
  assert.deepEqual(claudeSettings(plain), { on: false, problems: [] });
  assert.deepEqual(embeddingSettings(plain), { on: false, problems: [] });
  const on = claudeSettings({ ...plain, ASSISTANT_CLAUDE_API_KEY: "northfield-key-1979" });
  assert.equal(on.on, true);
  const byName = claudeSettings({ NODE_ENV: "test", NEXT_PUBLIC_CLAUDE_KEY: "leaked" });
  assert.equal(byName.problems.length, 1);
  assert.match(byName.problems[0], /NEXT_PUBLIC_CLAUDE_KEY/);
});

function runCheck(extra: Record<string, string>) {
  const folder = mkdtempSync(path.join(tmpdir(), "fsd-704-"));
  try {
    const env: Record<string, string | undefined> = {};
    for (const name of ["PATH", "Path", "SystemRoot", "TEMP", "TMP", "HOME", "USERPROFILE"])
      if (process.env[name]) env[name] = process.env[name];
    Object.assign(env, { VERCEL_ENV: "preview" }, extra);
    return spawnSync(
      process.execPath,
      [
        path.resolve("node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        path.resolve("tsconfig.json"),
        path.resolve("scripts/check-deploy-config.ts"),
      ],
      { cwd: folder, env: env as NodeJS.ProcessEnv, encoding: "utf8", timeout: 60_000 },
    );
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

test("[wiring-704] a preview without its own database still stops on a browser-visible key", () => {
  const r = runCheck({ NEXT_PUBLIC_ANTHROPIC_KEY: "sk-ant-northfield-0000" });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /NEXT_PUBLIC_ANTHROPIC_KEY/);
  assert.doesNotMatch(r.stdout + r.stderr, /northfield-0000/);
});

test("[wiring-704] guard: a plain preview without its own database still passes", () => {
  const r = runCheck({ NEXT_PUBLIC_SITE_NAME: "Northfield" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /sign-in is off on this preview/);
});
