// Written by Claude (fix-cost-303, Nov 30, 2026). Finding cost-303: two settings
// that change spend, ASSISTANT_CLAUDE_EFFORT and ASSISTANT_CLAUDE_TIMEOUT_MS,
// were read by the code but named in no guide. Every ASSISTANT_CLAUDE_* name
// that claude-settings.ts reads must be in the settings table of
// docs/DEPLOYMENT.md, with the same default and range the code uses, and the
// Cost section must say which effort its numbers were measured at.
// Guards: the code's defaults and ranges stay as they are. Invented fixtures only
// (Northfield, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { claudeSettings } from "../../src/lib/assistant/claude-settings";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const code = read("src/lib/assistant/claude-settings.ts");
const guide = read("docs/DEPLOYMENT.md");
const section = guide.slice(
  guide.indexOf("## AI-written answers"),
  guide.indexOf("## Semantic search"),
);
const rows = section.split("\n").filter((l) => l.startsWith("| `ASSISTANT_CLAUDE_"));
const row = (name: string) => rows.find((l) => l.startsWith(`| \`${name}\``)) ?? "";

test("[cost-303] every ASSISTANT_CLAUDE_* setting the code reads is in the guide's table", () => {
  const names = [...new Set(code.match(/ASSISTANT_CLAUDE_[A-Z_]+/g) ?? [])];
  assert.ok(names.includes("ASSISTANT_CLAUDE_EFFORT"));
  assert.ok(names.includes("ASSISTANT_CLAUDE_TIMEOUT_MS"));
  for (const name of names) assert.ok(row(name), `${name} is missing from docs/DEPLOYMENT.md`);
});

test("[cost-303] the guide gives the effort and timeout defaults and ranges the code uses", () => {
  const effort = row("ASSISTANT_CLAUDE_EFFORT");
  for (const word of ["`low`", "`medium`", "`high`"]) assert.ok(effort.includes(word), word);
  assert.match(effort, /default is `low`/);
  assert.match(effort, /cost/i);
  const timeout = row("ASSISTANT_CLAUDE_TIMEOUT_MS");
  assert.match(timeout, /default is 15000/);
  assert.match(timeout, /1000 to 25000/);
});

test("[cost-303] the Cost section names the effort it was measured at", () => {
  const cost = section.slice(section.indexOf("**Cost.**"));
  assert.match(cost.split("\n")[0], /effort `?low`?/);
});

test("[cost-303] guard: the code's defaults and ranges are unchanged", () => {
  const base = { NODE_ENV: "test", ASSISTANT_CLAUDE_API_KEY: "northfield-1979-test-key" } as const;
  const plain = claudeSettings(base);
  assert.equal(plain.on, true);
  if (plain.on) {
    assert.equal(plain.effort, "low");
    assert.equal(plain.timeoutMs, 15_000);
  }
  for (const [k, v] of [
    ["ASSISTANT_CLAUDE_EFFORT", "max"],
    ["ASSISTANT_CLAUDE_TIMEOUT_MS", "999"],
    ["ASSISTANT_CLAUDE_TIMEOUT_MS", "25001"],
  ]) {
    const s = claudeSettings({ ...base, [k]: v });
    assert.equal(s.on, false, `${k}=${v}`);
    assert.match(s.problems[0], new RegExp(k));
  }
  for (const [k, v] of [
    ["ASSISTANT_CLAUDE_EFFORT", "high"],
    ["ASSISTANT_CLAUDE_TIMEOUT_MS", "1000"],
    ["ASSISTANT_CLAUDE_TIMEOUT_MS", "25000"],
  ]) assert.equal(claudeSettings({ ...base, [k]: v }).on, true, `${k}=${v}`);
});
