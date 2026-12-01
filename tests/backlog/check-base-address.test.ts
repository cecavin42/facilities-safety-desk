// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-check-base-address.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: check-11. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// A base address for the model is a plain address: no query, no fragment, no
// user name or password, and not the API's own /v1 path (the SDK adds it).
// Each such address turns the feature off with a plain problem line that never
// repeats the address. Made-up addresses only.
import test from "node:test";
import assert from "node:assert/strict";
import { claudeSettings } from "../../src/lib/assistant/claude-settings";

const base = { NODE_ENV: "test", ASSISTANT_CLAUDE_API_KEY: "test-key" } as const;

test("[check-11] an address with a query, fragment, user name or /v1 is refused", () => {
  for (const address of [
    "https://gateway.northfield.example/claude?team=a",
    "https://gateway.northfield.example/claude#x",
    "https://user:secret@gateway.northfield.example/claude",
    "https://user@gateway.northfield.example",
    "https://gateway.northfield.example/v1",
    "https://gateway.northfield.example/claude/v1/",
  ]) {
    const s = claudeSettings({ ...base, ASSISTANT_CLAUDE_BASE_URL: address });
    assert.equal(s.on, false, address);
    assert.equal(s.problems.length, 1, address);
    assert.match(s.problems[0], /ASSISTANT_CLAUDE_BASE_URL/);
    assert.doesNotMatch(s.problems[0], /gateway|secret|team=a|test-key/);
  }
});

test("[check-11 guard] a plain gateway address and the local stand-in still work", () => {
  for (const [address, expected] of [
    ["https://gateway.northfield.example/claude/", "https://gateway.northfield.example/claude"],
    ["https://gateway.northfield.example/v1beta", "https://gateway.northfield.example/v1beta"],
    ["http://127.0.0.1:3997", "http://127.0.0.1:3997"],
  ]) {
    const s = claudeSettings({ ...base, ASSISTANT_CLAUDE_BASE_URL: address });
    assert.ok(s.on, address);
    assert.equal(s.baseURL, expected);
  }
});
