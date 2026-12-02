// Written by Claude (big run, Nov 30, 2026). Finding wave2-101.
// An emergency happening now that a prepared guide also answers ("My coworker
// is bleeding badly and we are taking him to the hospital. How soon must we
// report the hospitalization?") keeps the guide as the fallback
// (answers-301). When the model failed, was paused after outages, or said the
// passages do not answer, that guide came back with no emergency sentence,
// and an AI-written answer that cited a 911 passage had none either. The rule
// is now in one place: for an emergency happening now, the returned message
// carries the EMERGENCY sentence exactly once on every path. The rule also
// reads the cleaned question, so a hidden character cannot switch it off.
// All text is made up ("Northfield", 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { answerWithTrace } from "../../src/lib/assistant/service";
import { EMERGENCY } from "../../src/lib/assistant/answer";
import {
  WriterError,
  emergencyNow,
  lifeThreatening,
  passagesForWriter,
} from "../../src/lib/assistant/written-answer";
import { BUILTIN_CATALOG, catalogOf } from "../../src/lib/source-types";
import { fake, full, point, reply } from "./_writer-fixtures";

// The built-in library: the guide answers the reporting part and no passage
// gives 911, so the guide is the fallback for the emergency.
const GUIDE = BUILTIN_CATALOG;
// A Northfield upload whose passage gives 911.
const NORTHFIELD = catalogOf(
  [
    ...BUILTIN_CATALOG.documents,
    {
      id: "northfield",
      title: "Northfield Safety Notes",
      owner: "Northfield College (fictional)",
      dated: "1979 · version 1",
      url: "https://example.invalid/northfield",
      credit: "Fictional text for tests.",
      origin: "upload",
      scope: "Fictional college policy",
    },
  ],
  [
    ...BUILTIN_CATALOG.passages,
    {
      id: "northfield-numbers",
      docId: "northfield",
      label: "page 2",
      text: "Important numbers for Northfield College. Emergency: 911. Campus Safety, day and night: 555-0100.",
    },
  ],
);

const QUESTION =
  "My coworker is bleeding badly and we are taking him to the hospital. How soon must we report the hospitalization?";
// The same question with a zero-width space and a soft hyphen inside words.
const HIDDEN =
  "My coworker is blee​ding bad­ly and we are taking him to the hospital. How soon must we report the hospitalization?";
const NOT_BREATHING = "My coworker collapsed and is not breathing. What do I do?";
const count = (text: string) => text.split(EMERGENCY).length - 1;
const throws = () =>
  fake(() => {
    throw new WriterError("timeout");
  });
const none = () => fake(reply({ supported: "none", points: [], not_covered: "" }));

test("[wave2-101] the question is an emergency happening now whose fallback is the guide", async () => {
  assert.ok(emergencyNow(QUESTION));
  const { answer } = await answerWithTrace(QUESTION, undefined, GUIDE, null, null);
  assert.equal(answer.method, "source-guide");
  assert.ok(answer.sections.length > 0);
});

test("[wave2-101] (a) the model fails: the guide fallback carries the emergency sentence once", async () => {
  const model = throws();
  const { answer } = await answerWithTrace(QUESTION, undefined, GUIDE, model.transport, null);
  assert.equal(model.calls.length, 1);
  assert.equal(answer.method, "source-guide");
  assert.equal(count(answer.message), 1, answer.message);
});

test("[wave2-101] (b) the model is paused after outages: the answer carries the emergency sentence once", async () => {
  const model = throws();
  await answerWithTrace(QUESTION, undefined, GUIDE, model.transport, null);
  await answerWithTrace(QUESTION, undefined, GUIDE, model.transport, null);
  const { answer, trace } = await answerWithTrace(QUESTION, undefined, GUIDE, model.transport, null);
  assert.equal(trace?.outcome, "paused");
  assert.equal(model.calls.length, 2);
  assert.equal(count(answer.message), 1, answer.message);
});

test("[wave2-101] (c) the model says the passages do not answer: the answer carries the emergency sentence once", async () => {
  for (const catalog of [GUIDE, NORTHFIELD]) {
    const { answer, trace } = await answerWithTrace(QUESTION, undefined, catalog, none().transport, null);
    assert.equal(trace?.outcome, "no-support");
    assert.equal(count(answer.message), 1, answer.message);
  }
});

test("[wave2-101] (d) the model cites the passage that gives 911: the answer carries the emergency sentence once", async () => {
  const tag = passagesForWriter(NOT_BREATHING, NORTHFIELD).find((p) => p.id === "northfield-numbers")?.tag;
  assert.ok(tag, "the 911 passage is sent");
  const model = fake(full(point("Call 911 first, then Campus Safety at 555-0100.", [tag], "Now")));
  const { answer } = await answerWithTrace(NOT_BREATHING, undefined, NORTHFIELD, model.transport, null);
  assert.equal(answer.method, "ai-written");
  assert.equal(count(answer.message), 1, answer.message);
  assert.deepEqual(answer.evidence.map((e) => e.id), ["northfield-numbers"]);
});

test("[wave2-101] a hidden-character variant is still an emergency and gets the sentence once", async () => {
  assert.ok(lifeThreatening(HIDDEN));
  assert.ok(emergencyNow(HIDDEN));
  for (const transport of [null, throws().transport, none().transport]) {
    const { answer } = await answerWithTrace(HIDDEN, undefined, GUIDE, transport, null);
    assert.equal(count(answer.message), 1, answer.message);
  }
});

test("[wave2-101 guard] a question that is not an emergency never gets the sentence", async () => {
  for (const question of [
    "How often does a forklift need inspection?",
    "A worker collapsed and was hospitalized. How soon do we have to report it?",
  ]) {
    assert.ok(!emergencyNow(question), question);
    for (const catalog of [GUIDE, NORTHFIELD])
      for (const transport of [null, throws().transport, none().transport]) {
        const { answer } = await answerWithTrace(question, undefined, catalog, transport, null);
        assert.equal(count(answer.message), 0, `${question}: ${answer.message}`);
      }
  }
});

test("[wave2-101 guard] the guide fallback otherwise keeps its text and sections", async () => {
  const { answer } = await answerWithTrace(QUESTION, undefined, GUIDE, throws().transport, null);
  assert.equal(answer.message, `Here is what the available sources support. ${EMERGENCY}`);
  const { answer: noModel } = await answerWithTrace(QUESTION, undefined, GUIDE, null, null);
  assert.deepEqual(answer.sections, noModel.sections);
});
