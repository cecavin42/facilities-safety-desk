// cost-301: the question's embedding wait and the Claude wait run one after
// the other on the ask route. Their allowed maxima together, plus a margin
// for the catalog reads and the question log, must stay inside the route's
// maxDuration; otherwise the platform stops the function after the paid
// Claude call is sent and before its question_log row is written.
// Invented values only (Northfield test keys).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { claudeSettings } from "@/lib/assistant/claude-settings";
import { embeddingSettings } from "@/lib/assistant/embedding-settings";

const MARGIN_MS = 3000;
function routeMaxDurationMs() {
  const route = readFileSync(
    new URL("../../src/app/api/ask/route.ts", import.meta.url),
    "utf8",
  );
  const m = /export const maxDuration = (\d+);/.exec(route);
  assert.ok(m, "the ask route states its maxDuration");
  return Number(m[1]) * 1000;
}
function claudeAt(ms: string) {
  return claudeSettings({
    NODE_ENV: "test",
    ASSISTANT_CLAUDE_API_KEY: "northfield-test-key",
    ASSISTANT_CLAUDE_TIMEOUT_MS: ms,
  });
}
function embeddingsAt(ms: string) {
  return embeddingSettings({
    NODE_ENV: "test",
    ASSISTANT_EMBEDDINGS_API_KEY: "northfield-test-key",
    ASSISTANT_EMBEDDINGS_TIMEOUT_MS: ms,
  });
}

test("[cost-301] the largest allowed Claude and embedding waits together stay inside the ask route's limit", () => {
  const claude = claudeAt("25000");
  const embeddings = embeddingsAt("10000");
  assert.ok(claude.on && embeddings.on, "the highest accepted values still turn the features on");
  assert.ok(
    claude.timeoutMs + embeddings.timeoutMs + MARGIN_MS <= routeMaxDurationMs(),
    `${claude.timeoutMs} + ${embeddings.timeoutMs} + ${MARGIN_MS} must be at most ${routeMaxDurationMs()}`,
  );
});

test("[cost-301 guard] the defaults and ordinary values are unchanged", () => {
  const claude = claudeSettings({ NODE_ENV: "test", ASSISTANT_CLAUDE_API_KEY: "northfield-test-key" });
  const embeddings = embeddingSettings({ NODE_ENV: "test", ASSISTANT_EMBEDDINGS_API_KEY: "northfield-test-key" });
  assert.ok(claude.on && embeddings.on);
  assert.equal(claude.timeoutMs, 15_000);
  assert.equal(embeddings.timeoutMs, 2500);
  for (const ms of [1000, 3000, 15_000, 20_000]) {
    const s = claudeAt(String(ms));
    assert.ok(s.on);
    assert.equal(s.timeoutMs, ms);
  }
  for (const ms of [300, 2500, 5000]) {
    const s = embeddingsAt(String(ms));
    assert.ok(s.on);
    assert.equal(s.timeoutMs, ms);
  }
});

test("[cost-301 guard] values outside the stated ranges are still refused", () => {
  for (const ms of ["999", "25001", "90000", "1979.5", "soon"]) {
    const s = claudeAt(ms);
    assert.equal(s.on, false, ms);
    assert.match(s.problems.join(" "), /1000 to 25000/);
  }
  for (const ms of ["299", "10001", "60000", "soon"]) {
    const s = embeddingsAt(ms);
    assert.equal(s.on, false, ms);
    assert.match(s.problems.join(" "), /300 to 10000/);
  }
});
