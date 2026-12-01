// Written by Claude (fix-cost-104, Nov 30, 2026). Finding cost-104:
// migration 008 says the token columns let the running cost be reported, but
// nothing read them. The repair adds costReport, which sums the logged tokens
// per day and model with the same price table the evaluation script uses.
// Invented fixtures only (Northfield, 1979).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { costReport, PRICES, tokenCost } from "../../src/lib/assistant/model-cost";

const rows = [
  // Northfield questions on one day in 1979: two on Haiku, one on Opus.
  { model: "claude-haiku-5-5", asked_at: "1979-03-01T09:00:00Z", input_tokens: 1000, output_tokens: 200 },
  { model: "claude-haiku-5-5", asked_at: "1979-03-01T15:30:00Z", input_tokens: 3000, output_tokens: 600 },
  { model: "claude-opus-5-5", asked_at: "1979-03-01T10:00:00Z", input_tokens: 2000, output_tokens: 500 },
  // The next day, on Haiku.
  { model: "claude-haiku-5-5", asked_at: "1979-03-02T08:00:00Z", input_tokens: 500, output_tokens: 100 },
  // Answered without a model: costs nothing and is left out.
  { model: null, asked_at: "1979-03-01T11:00:00Z", input_tokens: null, output_tokens: null },
  // A model that tried but logged no tokens still counts as a question.
  { model: "claude-opus-5-5", asked_at: "1979-03-01T12:00:00Z", input_tokens: null, output_tokens: null },
  // A model with no listed price.
  { model: "northfield-model-1", asked_at: "1979-03-02T09:00:00Z", input_tokens: 10, output_tokens: 10 },
];

test("cost-104: the logged tokens are summed and priced per day and model", () => {
  const report = costReport(rows);
  assert.deepEqual(
    report.map((l) => [l.day, l.model, l.questions, l.inputTokens, l.outputTokens]),
    [
      ["1979-03-01", "claude-haiku-5-5", 2, 4000, 800],
      ["1979-03-01", "claude-opus-5-5", 2, 2000, 500],
      ["1979-03-02", "claude-haiku-5-5", 1, 500, 100],
      ["1979-03-02", "northfield-model-1", 1, 10, 10],
    ],
  );
  // Worked out by Claude: Haiku 4000 x 0.1 + 800 x 0.5 = 800 per million = $0.0008;
  // Opus 2000 x 4 + 500 x 20 = 18000 per million = $0.018; Haiku 500 x 0.1 + 100 x 0.5 = 100 per million.
  const cost = report.map((l) => l.costUsd);
  assert.ok(Math.abs(cost[0]! - 0.0008) < 1e-12);
  assert.ok(Math.abs(cost[1]! - 0.018) < 1e-12);
  assert.ok(Math.abs(cost[2]! - 0.0001) < 1e-12);
  assert.equal(cost[3], undefined, "an unlisted model has no price, not a price of zero");
});

test("cost-104 guard: an empty log gives an empty report", () => {
  assert.deepEqual(costReport([]), []);
});

test("cost-104 guard: the price table keeps the three models and their prices", () => {
  assert.deepEqual(PRICES, {
    "claude-haiku-5-5": [0.1, 0.5],
    "claude-sonnet-5-5": [2, 10],
    "claude-opus-5-5": [4, 20],
  });
  assert.equal(tokenCost("claude-sonnet-5-5", 1_000_000, 0), 2);
});

test("cost-104 guard: the evaluation script uses the shared price table, not its own copy", () => {
  const script = readFileSync("scripts/evaluate-claude.ts", "utf8");
  assert.match(script, /from "\.\.\/src\/lib\/assistant\/model-cost"/);
  assert.doesNotMatch(script, /const PRICES/);
});
