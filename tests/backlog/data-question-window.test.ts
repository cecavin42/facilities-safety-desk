// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-data-question-window.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: rec-09. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { CurrentUser } from "../../src/lib/access";
import { scopedData } from "../../src/lib/authorized-data";
import { assistantWindow } from "../../src/lib/analytics";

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
  id: "manager-1",
  name: "Morgan Manager",
  email: "morgan@northfield.example",
  role: "admin",
};

test("[rec-09] a Safety manager's data reply holds only the last 13 weeks of questions, newest 5,000 at most", async () => {
  const calls = standIn();
  await scopedData(manager);
  const questions = calls.find((c) => /FROM question_log/.test(c.text));
  assert.ok(questions, "the manager's reply reads the question log");
  assert.match(questions.text, /asked_at >= now\(\) - interval '13 weeks'/);
  assert.match(questions.text, /ORDER BY asked_at DESC LIMIT 5000/);
  // The page still receives them oldest first, as before.
  assert.match(questions.text, /ORDER BY "askedAt"\s*$/);
});

test("[rec-09 guard] 13 weeks covers every question the insights page counts", () => {
  // The page's window starts on the Monday 11 weeks before this week's
  // Monday: at most 83 days back, inside 91 days.
  for (const day of ["2026-11-23", "2026-11-29", "2026-12-06T23:59:59Z"]) {
    const now = new Date(day);
    const from = new Date(assistantWindow([], now).from + "T00:00:00Z");
    const days = (now.getTime() - from.getTime()) / 86_400_000;
    assert.ok(days < 91, `${day}: the window reaches ${days} days back`);
  }
});

test("[rec-09 guard] an Employee's reply still reads no questions at all", async () => {
  const calls = standIn();
  await scopedData({ ...manager, id: "employee-a", role: "user" });
  assert.equal(calls.filter((c) => /question_log/.test(c.text)).length, 0);
});
