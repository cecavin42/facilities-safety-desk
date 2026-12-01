// Written by Claude (big run, Nov 30, 2026). Finding robustness-503.
// Without a Claude writer (no key, or the setting off) answerWithTrace took
// the no-writer path, which never applied the emergency rule of the writer
// path: a life-threatening question that a prepared guide matches ("bleeding
// badly ... we are taking him to the hospital. How soon must we report the
// hospitalization?") got the guide with "Here is what the available sources
// support." and no emergency line. The fix adds the EMERGENCY sentence to the
// no-writer answer for an emergency happening now.
// All text is made up ("Northfield", 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { answerWithTrace } from "../../src/lib/assistant/service";
import { EMERGENCY } from "../../src/lib/assistant/answer";
import { BUILTIN_CATALOG, catalogOf } from "../../src/lib/source-types";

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

const noWriter = (question: string, catalog = BUILTIN_CATALOG) =>
  answerWithTrace(question, undefined, catalog, null, null);

const count = (text: string) => text.split(EMERGENCY).length - 1;

test("[robustness-503] no writer: a life-threatening reporting question gets the emergency line", async () => {
  for (const catalog of [BUILTIN_CATALOG, NORTHFIELD])
    for (const question of [
      "A worker is bleeding badly. How soon do we report it?",
      "My coworker is bleeding badly and we are taking him to the hospital. How soon must we report the hospitalization?",
      "My coworker collapsed and is not breathing, we are taking him to the hospital. Do we have to report it?",
    ]) {
      const { answer } = await noWriter(question, catalog);
      assert.equal(count(answer.message), 1, `${question}: ${answer.message}`);
    }
});

test("[robustness-503 guard] no writer: the prepared guide is still given for the emergency", async () => {
  const { answer, retrieval } = await noWriter(
    "My coworker is bleeding badly and we are taking him to the hospital. How soon must we report the hospitalization?",
  );
  assert.equal(answer.method, "source-guide");
  assert.ok(answer.sections.length > 0);
  assert.ok(answer.evidence.length > 0);
  assert.equal(retrieval, "keyword");
});

test("[robustness-503 guard] no writer: an emergency that is over keeps its guide message unchanged", async () => {
  for (const question of [
    "A worker collapsed and was hospitalized. How soon do we have to report it?",
    "A worker collapsed and died. How soon must we report it?",
  ]) {
    const { answer } = await noWriter(question);
    assert.equal(answer.method, "source-guide", question);
    assert.equal(count(answer.message), 0, `${question}: ${answer.message}`);
  }
});

test("[robustness-503 guard] no writer: an ordinary question is unchanged", async () => {
  const { answer } = await noWriter("How often does a forklift need inspection?");
  assert.equal(answer.message, "Here is what the available sources support.");
});

test("[robustness-503 guard] no writer: a message that already has the emergency line does not repeat it", async () => {
  for (const question of [
    "Someone collapsed and is not breathing. What is the weather in Northfield?",
    "My coworker is unconscious. What is the pay rate for overtime in Northfield?",
  ]) {
    const { answer } = await noWriter(question);
    assert.ok(count(answer.message) <= 1, `${question}: ${answer.message}`);
  }
});
