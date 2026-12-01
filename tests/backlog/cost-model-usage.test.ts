// Written by Claude (big run, task fix-cost-202, Nov 30, 2026).
// Finding cost-202: question_log stores model_written, input_tokens and
// output_tokens on every question (migration 008), but no business view read
// them back. These tests fail on run/integration and 0f07525 for that reason;
// [guard] tests pass there too. Invented fixtures only (Northfield, 1979).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { CurrentUser } from "../../src/lib/access";
import { scopedData } from "../../src/lib/authorized-data";
import { assistantWindow } from "../../src/lib/analytics";
import type { QuestionLogEntry } from "../../src/lib/data-types";

type Call = { text: string; values: unknown[] };
function standIn() {
  const calls: Call[] = [];
  const query = async (text: string, values: unknown[] = []) => {
    calls.push({ text, values });
    return { rows: [], rowCount: 0 };
  };
  (globalThis as { safetyDeskPool?: unknown }).safetyDeskPool = {
    query,
    connect: async () => ({ query, release() {} }),
  };
  return calls;
}
const manager: CurrentUser = {
  id: "manager-1979",
  name: "Morgan Northfield",
  email: "morgan@northfield.example",
  role: "admin",
};

// Monday 2026-11-23 and the Monday before it, inside the 12-week window.
const now = new Date("2026-11-25T12:00:00Z");
const questions: QuestionLogEntry[] = [
  { question: "Northfield ladder check?", answered: true, askedAt: "2026-11-16T10:00:00Z", modelWritten: true, inputTokens: 1000, outputTokens: 200 },
  { question: "Northfield eyewash?", answered: true, askedAt: "2026-11-17T10:00:00Z", modelWritten: false, inputTokens: null, outputTokens: null },
  { question: "Northfield forklift 1979?", answered: true, askedAt: "2026-11-23T10:00:00Z", modelWritten: true, inputTokens: 1000, outputTokens: 200 },
  { question: "Northfield parking?", answered: false, askedAt: "2026-11-24T10:00:00Z", modelWritten: true, inputTokens: 500, outputTokens: 0 },
];

test("[cost-202] the coverage window counts model-written answers and tokens per week", () => {
  const w = assistantWindow(questions, now);
  const last = w.weeks.at(-1)!;
  const before = w.weeks.at(-2)!;
  assert.equal(before.start, "2026-11-16");
  assert.deepEqual(before.usage, [1, 1000, 200]);
  assert.deepEqual(last.usage, [2, 1500, 200]);
  assert.deepEqual(w.usage, { modelWritten: 3, inputTokens: 2500, outputTokens: 400 });
});

test("[cost-202] a Safety manager's data reply carries the model usage columns", async () => {
  const calls = standIn();
  await scopedData(manager);
  const q = calls.find((c) => /FROM question_log/.test(c.text));
  assert.ok(q, "the manager's reply reads the question log");
  assert.match(q.text, /model_written AS "modelWritten"/);
  assert.match(q.text, /input_tokens AS "inputTokens"/);
  assert.match(q.text, /output_tokens AS "outputTokens"/);
});

test("[cost-202] the Assistant coverage card and summary CSV show model use (source check)", () => {
  const page = readFileSync(
    path.join(__dirname, "..", "..", "src", "app", "(workspace)", "reports", "page.tsx"),
    "utf8",
  );
  assert.match(page, /"Model-written answers"/);
  assert.match(page, /"Input tokens"/);
  assert.match(page, /"Output tokens"/);
  assert.match(page, /Assistant model-written answers/);
  assert.match(page, /Assistant input tokens/);
  assert.match(page, /Assistant output tokens/);
});

test("[cost-202 guard] answered and partial counts per week are unchanged", () => {
  const w = assistantWindow(questions, now);
  assert.deepEqual(w.weeks.at(-2)!.values, [2, 0]);
  assert.deepEqual(w.weeks.at(-1)!.values, [1, 1]);
  assert.equal(w.answered, 3);
  assert.deepEqual(w.declined, [["Northfield parking?", 1]]);
});

test("[cost-202] old rows without usage fields count as zero, not NaN", () => {
  const w = assistantWindow(
    [{ question: "Northfield old row?", answered: true, askedAt: "2026-11-23T09:00:00Z" }],
    now,
  );
  assert.deepEqual(w.usage, { modelWritten: 0, inputTokens: 0, outputTokens: 0 });
  assert.deepEqual(w.weeks.at(-1)!.usage, [0, 0, 0]);
});

test("[cost-202 guard] an Employee's reply still reads no questions at all", async () => {
  const calls = standIn();
  await scopedData({ ...manager, id: "employee-1979", role: "user" });
  assert.equal(calls.filter((c) => /question_log/.test(c.text)).length, 0);
});
