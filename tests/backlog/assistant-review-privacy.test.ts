// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-assistant-review-privacy.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: priv-02. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Left out here (needs a helper the quality pass created; the row has other proof): "a question a step-1 rule turned away names that rule"
// Left out here (needs a helper the quality pass created; the row has other proof): "a decision about one person is logged as such"
import { test } from "node:test";
import assert from "node:assert/strict";
import { assistantWindow as windowOnLive } from "../../src/lib/analytics";
import type { Later } from "./_later";

// Round 2 (Claude, Nov 29, 2026): the repairs add an argument or fields
// that the live types do not have yet (see _later.ts); nothing changes
// at run time.
const assistantWindow = windowOnLive as unknown as (
  entries: Later<Parameters<typeof windowOnLive>[0][number], "scopeRule">[],
  ...rest: unknown[]
) => Later<ReturnType<typeof windowOnLive>, "declinedAll">;

const now = new Date("2026-11-03T12:00:00Z");



test("[priv-02] questions a step-1 rule turned away are counted but not listed to review", () => {
  const result = assistantWindow(
    [
      {
        question: "Should I take ibuprofen for back pain?",
        answered: false,
        askedAt: "2026-11-02T10:00:00Z",
        scopeRule: "medical",
      },
      {
        question: "Can John go back on the forklift tomorrow after his fall?",
        answered: false,
        askedAt: "2026-11-02T11:00:00Z",
        scopeRule: "individual",
      },
      {
        question: "How do I report mold in Example Hall?",
        answered: false,
        askedAt: "2026-11-02T12:00:00Z",
        scopeRule: null,
      },
    ],
    now,
  );
  // Still in the chart and the answered share: they were not answered.
  assert.equal(result.selected.length, 3);
  assert.equal(result.weeks.at(-1)!.values[1], 3);
  // Only the gap in the documents is listed, word for word.
  assert.deepEqual(result.declinedAll, [["How do I report mold in Example Hall?", 1]]);
});
