// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-assistant-review-accounts.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: rec-16. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Left out here (needs a helper the quality pass created; the row has other proof): "among texts asked by as many accounts"
// Left out here (needs a helper the quality pass created; the row has other proof): "a row without the server's count counts as one account"
// review#assistant-1 (from lens-security#5): one Employee account could fill
// "Questions to review" by asking the same unanswered text again and again
// (up to 60 an hour), and the answered share gave no hint that it rested on
// one or two accounts. Stand-in database only; the questions are made up.
//
// Follow-up (November 26, 2026): the first fix sent every question row with an
// "asker" number, so a Safety manager's browser could group all of one
// person's questions, answered and turned-away ones included. The server now
// sends only counts: how many accounts asked each unanswered text, and how
// many accounts asked in the window. tests/quality-platform-records.test.ts
// runs the same query on a throwaway database.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { CurrentUser } from "../../src/lib/access";
import { scopedData } from "../../src/lib/authorized-data";
import { assistantWindow as windowOnLive } from "../../src/lib/analytics";
import type { Later } from "./_later";

// Round 2 (Claude, Nov 29, 2026): the repairs add an argument or fields
// that the live types do not have yet (see _later.ts); nothing changes
// at run time.
const assistantWindow = windowOnLive as unknown as (
  ...args: [...Parameters<typeof windowOnLive>, ...unknown[]]
) => Later<ReturnType<typeof windowOnLive>, "declinedAll" | "counted" | "accounts">;

const now = new Date("2026-12-09T12:00:00Z");
const row = (
  question: string,
  askersForText: number | null,
  minute: number,
  answered = false,
) => ({
  question,
  answered,
  askedAt: new Date(Date.UTC(2026, 11, 8, 10, minute)).toISOString(),
  askersForText,
});

test("[rec-16] a text asked by more accounts comes before one account's many repeats", () => {
  const flood = Array.from({ length: 22 }, (_, i) =>
    row("Where is the Example Hall breakroom key kept?", 1, 30 + i),
  );
  const result = assistantWindow(
    [
      row("How do I report mold in Example Hall?", 2, 1),
      row("How do I report mold in Example Hall?", 2, 2),
      row("Who inspects the Example Hall fume hoods?", 1, 3),
      ...flood,
    ],
    now,
  );
  assert.deepEqual(result.declinedAll, [
    ["How do I report mold in Example Hall?", 2],
    // One account's 22 repeats count as one asker; the count shown stays 22.
    ["Where is the Example Hall breakroom key kept?", 22],
    ["Who inspects the Example Hall fume hoods?", 1],
  ]);
});



test("[rec-16] the answered share says how many accounts it rests on, as the server counted them", () => {
  const rows = [
    row("How often does a forklift need inspection?", null, 1, true),
    row("How do I report mold in Example Hall?", 1, 3),
  ];
  const result = assistantWindow(rows, now, 3);
  assert.equal(result.answered, 1);
  assert.equal(result.counted, 2);
  assert.equal(result.accounts, 3);
  // No figure from the server: no note.
  assert.equal(assistantWindow(rows, now).accounts, null);
});

function standIn() {
  const calls: { text: string; values: unknown[] }[] = [];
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

test("[rec-16] the manager's data reply carries no per-person value, only counts", async () => {
  const calls = standIn();
  await scopedData(manager);
  const reads = calls.filter((c) => /FROM question_log/.test(c.text));
  assert.ok(reads.length > 0, "the manager's reply reads the question log");
  for (const { text } of reads) {
    // Nothing that numbers or ranks rows or people.
    assert.doesNotMatch(text, /\b(dense_rank|rank|row_number|ntile)\s*\(/i);
    // The columns sent to the browser: the last top-level SELECT list.
    const output = text.slice(text.lastIndexOf("\nSELECT "));
    const columns = output.slice(0, output.indexOf(" FROM "));
    assert.doesNotMatch(columns, /asked_by|asker\b/, columns);
  }
  const rows = reads.find((c) => /"askersForText"/.test(c.text));
  assert.ok(rows, "each row says how many accounts asked its text");
  // Distinct accounts per text are counted in a grouped sub-query.
  assert.match(rows.text, /count\(DISTINCT asked_by\)/);
  assert.match(rows.text, /GROUP BY key/);
  // The same normalisation as the page's review groups.
  assert.match(rows.text, /regexp_replace\(question, '\\s\+', ' ', 'g'\)/);
  assert.match(rows.text, /lower\(/);
  assert.match(rows.text, /'\[\\s\?!\.\]\+\$'/);
  assert.ok(
    reads.some((c) => /AS "questionAccounts"/.test(c.text)),
    "the window's number of accounts is one figure",
  );
});

test("[rec-16] an Employee's reply carries no account figure", async () => {
  standIn();
  const reply = await scopedData({ ...manager, id: "employee-a", role: "user" });
  assert.equal((reply as Later<typeof reply, "questionAccounts">).questionAccounts, null);
});

test("[rec-16] the insights page says the list is ordered by how many people asked", () => {
  const page = readFileSync(
    path.join(__dirname, "..", "..", "src", "app", "(workspace)", "reports", "page.tsx"),
    "utf8",
  );
  assert.match(page, /asked by the\s+most people first/);
  assert.match(page, /assistant\.accounts/);
  assert.match(page, /questionAccounts/);
});
