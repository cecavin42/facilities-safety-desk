// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-assistant-model-pause.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: plat-12. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// While the model is slow or down, a question must not wait the full time
// limit every time. Stand-in model only; the documents are made up.
import test from "node:test";
import assert from "node:assert/strict";
import { claudeSettings } from "../../src/lib/assistant/claude-settings";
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
const QUESTIONS = [
  "How do I report mold, and how fast does Facilities inspect it?",
  "Who handles mold larger than 10 square feet?",
  "How fast does Facilities inspect suspected mold?",
];

function failing(reason: string) {
  let calls = 0;
  const transport: Transport = async () => {
    calls++;
    throw new WriterError(reason);
  };
  return { transport, calls: () => calls };
}

test("[plat-12] after two model outages in a row the next question does not wait for the model", async () => {
  const model = failing("timeout");
  const answers = [];
  for (const q of QUESTIONS)
    answers.push(await answerWithTrace(q, undefined, CATALOG, model.transport, null));
  assert.equal(model.calls(), 2);
  const last = answers[2];
  // The person still gets the passages and the same notice.
  assert.ok(last.answer.evidence.length > 0);
  assert.match(last.answer.notice!, /AI writing is unavailable right now/);
  assert.equal(last.trace!.outcome, "paused");
});

test("[plat-12] the pause ends after a minute, and one more outage starts it again", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-10T15:00:00Z") });
  const model = failing("network");
  await answerWithTrace(QUESTIONS[0], undefined, CATALOG, model.transport, null);
  await answerWithTrace(QUESTIONS[1], undefined, CATALOG, model.transport, null);
  await answerWithTrace(QUESTIONS[2], undefined, CATALOG, model.transport, null);
  assert.equal(model.calls(), 2);
  t.mock.timers.tick(60_001);
  await answerWithTrace(QUESTIONS[2], undefined, CATALOG, model.transport, null);
  assert.equal(model.calls(), 3);
  await answerWithTrace(QUESTIONS[0], undefined, CATALOG, model.transport, null);
  assert.equal(model.calls(), 3);
});

test("[plat-12 guard] a refused or unchecked reply is no outage: every question still reaches the model", async () => {
  for (const reason of ["refusal", "cut-off", "bad-request"]) {
    const model = failing(reason);
    for (const q of QUESTIONS)
      await answerWithTrace(q, undefined, CATALOG, model.transport, null);
    assert.equal(model.calls(), 3, reason);
  }
});

test("[plat-12] a time limit above 20 seconds is held to 20, inside the route's 30", () => {
  const settings = claudeSettings({
    NODE_ENV: "test",
    ASSISTANT_CLAUDE_API_KEY: "test-key",
    ASSISTANT_CLAUDE_TIMEOUT_MS: "25000",
  });
  assert.ok(settings.on);
  assert.equal(settings.timeoutMs, 20_000);
});
