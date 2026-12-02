// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-assistant-model-health.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: plat-13. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// lens-reliability#7: a model that keeps failing (a revoked key, a model name
// that does not exist) looked like a passing hiccup, and no screen showed it.
// Stand-in model and stand-in database only; the documents are made up.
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
) => Later<ReturnType<typeof windowOnLive>, "aiWriting">;
import { answerWithTrace } from "../../src/lib/assistant/service";
import { BUILTIN_CATALOG, catalogOf } from "../../src/lib/source-types";
import { WriterError, type Transport } from "../../src/lib/assistant/written-answer";

const MOLD =
  "Report suspected mold in Example Hall to Facilities Services at 555-0100. Facilities inspects a reported area within 2 business days. Do not disturb visible mold. An area larger than 10 square feet is handled by a licensed contractor.";
const CATALOG = catalogOf(
  [
    ...BUILTIN_CATALOG.documents,
    {
      id: "nf-mold",
      title: "Northfield Mold Response Procedure",
      owner: "Northfield College (fictional)",
      dated: "2025 · version 1",
      url: "https://example.invalid/nf-mold",
      credit: "Fictional text for tests.",
      origin: "upload",
      scope: "Fictional college policy",
    },
  ],
  [
    ...BUILTIN_CATALOG.passages,
    { id: "nf-mold-1", docId: "nf-mold", label: "page 2", text: MOLD },
  ],
);

const failing =
  (reason: string): Transport =>
  async () => {
    throw new WriterError(reason);
  };

for (const reason of ["auth", "model-not-found", "bad-request"])
  test(`[plat-13] a lasting failure (${reason}) is not called a passing one`, async () => {
    const { answer, trace } = await answerWithTrace(
      "How fast does Facilities inspect suspected mold?",
      undefined,
      CATALOG,
      failing(reason),
      null,
    );
    assert.equal(trace!.outcome, reason);
    assert.ok(answer.evidence.length > 0, "the passages are still shown");
    assert.match(answer.notice!, /AI writing is not working/);
    assert.doesNotMatch(answer.notice!, /right now/);
  });

test("[plat-13 guard] a time-out is still called a passing failure", async () => {
  const { answer } = await answerWithTrace(
    "Who handles mold larger than 10 square feet?",
    undefined,
    CATALOG,
    failing("timeout"),
    null,
  );
  assert.match(answer.notice!, /AI writing is unavailable right now/);
});

test("[plat-13] a Safety manager's data reply carries how each model attempt ended", async () => {
  const calls: string[] = [];
  const query = async (text: string) => {
    calls.push(text);
    return { rows: [], rowCount: 0 };
  };
  (globalThis as { safetyDeskPool?: unknown }).safetyDeskPool = {
    query,
    connect: async () => ({ query, release() {} }),
  };
  const manager: CurrentUser = {
    id: "manager-1",
    name: "Morgan Manager",
    email: "morgan@northfield.example",
    role: "admin",
  };
  await scopedData(manager);
  const questions = calls.find((text) => /FROM question_log/.test(text));
  assert.ok(questions);
  assert.match(questions, /model_outcome AS "modelOutcome"/);
  assert.match(questions, /"modelOutcome"/);
});

test("[plat-13] the coverage figures say how AI writing went in the last 7 days", () => {
  const now = new Date("2026-12-09T12:00:00Z");
  const row = (askedAt: string, modelOutcome: string | null) => ({
    question: "How do I report mold in Example Hall?",
    answered: false,
    askedAt,
    modelOutcome,
  });
  const result = assistantWindow(
    [
      // Eight days back: outside the 7 days.
      row("2026-12-01T10:00:00Z", "timeout"),
      row("2026-12-03T10:00:00Z", "written"),
      row("2026-12-04T10:00:00Z", "cached"),
      row("2026-12-05T10:00:00Z", "unsupported-number"),
      row("2026-12-06T10:00:00Z", "timeout"),
      row("2026-12-07T10:00:00Z", "auth"),
      // The model said the passages do not answer; a cancelled question.
      row("2026-12-08T10:00:00Z", "no-support"),
      row("2026-12-08T11:00:00Z", "aborted"),
      // No model attempt (a rule decline, AI writing off).
      row("2026-12-08T12:00:00Z", null),
    ],
    now,
  );
  assert.deepEqual(result.aiWriting, {
    written: 2,
    withheld: 1,
    unavailable: 2,
    latestFailure: "auth",
  });
});

test("[plat-13] the Assistant coverage card prints the AI writing line", () => {
  const page = readFileSync(
    path.join(__dirname, "..", "..", "src", "app", "(workspace)", "reports", "page.tsx"),
    "utf8",
  );
  assert.match(page, /AI writing, last 7 days/);
  assert.match(page, /assistant\.aiWriting\.latestFailure/);
});

test("[plat-13] with no model attempt in the last 7 days there is nothing to say", () => {
  const result = assistantWindow(
    [
      {
        question: "How do I report mold in Example Hall?",
        answered: false,
        askedAt: "2026-12-08T12:00:00Z",
      },
    ],
    new Date("2026-12-09T12:00:00Z"),
  );
  assert.equal(result.aiWriting, null);
});
