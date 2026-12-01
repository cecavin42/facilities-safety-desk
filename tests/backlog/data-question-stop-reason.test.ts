// Written by Claude (big run, Nov 30, 2026). Finding wiring-109, backlog row gate-21.
// The question log must say why a question went unanswered: a refusal rule,
// a gap in the library and a guide that covered only part of the question all
// stored answered = false with empty model columns, so the statistics could
// not tell them apart. The questions are made up (Northfield, 1979).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as answers from "../../src/lib/assistant/answer";
import { answerFromTopics } from "../../src/lib/assistant/answer";
import { BUILTIN_CATALOG, catalogOf } from "../../src/lib/source-types";

const RULE = "Is the office plant in the Northfield lobby a hazard?";
const GUIDE = "How often does a forklift need inspection?";
const NOTHING = "Which zebra mascot did Northfield choose in 1979?";

type StopReason = (
  question: string,
  answer: ReturnType<typeof answerFromTopics>,
  catalog?: typeof BUILTIN_CATALOG,
  cancelled?: boolean,
) => string;
const stopReason = (answers as unknown as { logStopReason?: StopReason })
  .logStopReason;

test("guard: the three questions still all read answered = false or true as before", () => {
  assert.equal(answerFromTopics(RULE).answered, false);
  assert.equal(answerFromTopics(NOTHING).answered, false);
  assert.equal(answerFromTopics(GUIDE).answered, true);
  assert.equal(answerFromTopics(RULE).method, "source-guide");
  assert.equal(answerFromTopics(NOTHING).method, "source-guide");
});

test("a refusal rule and a library gap get different reasons", () => {
  assert.equal(typeof stopReason, "function", "answer.ts has no logStopReason");
  const rule = stopReason!(RULE, answerFromTopics(RULE));
  const nothing = stopReason!(NOTHING, answerFromTopics(NOTHING));
  assert.equal(rule, "rule");
  assert.ok(["nothing", "search"].includes(nothing), nothing);
  assert.notEqual(rule, nothing);
});

test("guide, model, cancelled and empty-library cases are named", () => {
  assert.equal(typeof stopReason, "function", "answer.ts has no logStopReason");
  const guide = answerFromTopics(GUIDE);
  assert.equal(stopReason!(GUIDE, guide), "guide");
  assert.equal(stopReason!(GUIDE, { ...guide, method: "ai-written" }), "written");
  assert.equal(stopReason!(GUIDE, { ...guide, method: "ai-assisted" }), "assisted");
  assert.equal(stopReason!(GUIDE, guide, BUILTIN_CATALOG, true), "cancelled");
  const empty = catalogOf([], []);
  assert.equal(stopReason!(GUIDE, answerFromTopics(GUIDE, undefined, empty), empty), "no-sources");
});

test("the ask route stores the reason and a migration adds the column", () => {
  const route = readFileSync("src/app/api/ask/route.ts", "utf8");
  assert.match(route, /stop_reason/);
  assert.match(route, /logStopReason\(/);
  // guard: the existing columns are still written
  assert.match(route, /question,answered,asked_by,model_written,model,model_outcome,input_tokens,output_tokens/);
  const migrations = readdirSync("db/migrations").map((f) =>
    readFileSync(`db/migrations/${f}`, "utf8"),
  );
  assert.ok(
    migrations.some((m) => /ALTER TABLE question_log ADD COLUMN stop_reason text/.test(m)),
  );
});
