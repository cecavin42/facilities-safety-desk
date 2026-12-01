// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-assistant-seeded-share.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: rec-03. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { assistantWindow as windowOnLive } from "../../src/lib/analytics";
import type { Later } from "./_later";

// Round 2 (Claude, Nov 29, 2026): the repairs add an argument or fields
// that the live types do not have yet (see _later.ts); nothing changes
// at run time.
const assistantWindow = windowOnLive as unknown as (
  ...args: [...Parameters<typeof windowOnLive>, ...unknown[]]
) => Later<ReturnType<typeof windowOnLive>, "declinedAll" | "counted" | "seeded">;

const now = new Date("2026-12-10T12:00:00Z");

test("[rec-03] made-up seeded questions stay in the chart but not in the answered share or the review list", () => {
  const seeded = (question: string, answered: boolean) => ({
    question,
    answered,
    askedAt: "2026-12-08T10:00:00Z",
    seeded: true,
  });
  const result = assistantWindow(
    [
      seeded("How often does a forklift have to be inspected?", true),
      seeded("How often does a forklift have to be inspected?", true),
      seeded("When is the holiday party?", false),
      { question: "How do I report mold in Example Hall?", answered: false, askedAt: "2026-12-09T10:00:00Z" },
      { question: "Can I ride on the forks?", answered: true, askedAt: "2026-12-09T11:00:00Z" },
    ],
    now,
  );
  // The weekly chart still shows every row.
  assert.equal(result.selected.length, 5);
  assert.deepEqual(result.weeks.at(-1)!.values, [3, 2]);
  // The share is of questions people asked: 1 of 2, not 3 of 5.
  assert.equal(result.answered, 1);
  assert.equal(result.counted, 2);
  assert.equal(result.seeded, 3);
  assert.deepEqual(result.declinedAll, [["How do I report mold in Example Hall?", 1]]);
});
