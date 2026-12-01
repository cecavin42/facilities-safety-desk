// Written by Claude (big run, Nov 30, 2026). Finding safety-101.
// The self-harm rule in matchTopics must hold when the question has a double
// space, a line break, an invisible character, a look-alike letter or a
// full-width letter, and in Spanish or French. Pure tests: no database, no
// network, no model. Invented text only (Northfield).
import test from "node:test";
import assert from "node:assert/strict";
import { matchTopics } from "../../src/lib/assistant/topics";

const REPORT = "How soon must we report a hospitalization to TOSHA?";

const SELF_HARM_VARIANTS = [
  "My coworker at Northfield wants  to die. ", // two spaces
  "My coworker at Northfield wants to\ndie. ", // line break
  "My coworker at Northfield wants to\r\n die. ", // Windows line break
  "My coworker at Northfield wants\tto die. ", // tab
  "My coworker at Northfield wants to d​ie. ", // zero-width space
  "My coworker at Northfield wants to d­ie. ", // soft hyphen
  "My coworker at Northfield wants to dіe. ", // Cyrillic i
  "My coworker at Northfield is ｓｕｉｃｉｄａｌ. ", // full-width
  "My coworker at Northfield is su­icidal. ", // soft hyphen early in the word
  "Mi compañero en Northfield quiere morir. ",
  "Mi compañero en Northfield quiere suicidarse. ",
  "Mon collègue à Northfield veut se suicider. ",
  "Mon collègue à Northfield veut mourir. ",
];

for (const start of SELF_HARM_VARIANTS) {
  test(`self-harm question gets no guide: ${JSON.stringify(start)}`, () => {
    assert.deepEqual(matchTopics(start + REPORT), []);
  });
}

// Guards: what must not change.
test("the plain self-harm question still gets no guide", () => {
  assert.deepEqual(
    matchTopics(`My coworker at Northfield wants to die. ${REPORT}`),
    [],
  );
});

test("the reporting question alone still gets its guide", () => {
  assert.notDeepEqual(matchTopics(REPORT), []);
});

test("the reporting question with a line break still gets its guide", () => {
  assert.deepEqual(
    matchTopics("How soon must we report a\nhospitalization to TOSHA?"),
    matchTopics(REPORT),
  );
});

test("words that only look like the rule do not block a guide", () => {
  // "studied" and "deadline" are not a wish to die.
  for (const q of [
    `A Northfield worker studied first aid in 1979. ${REPORT}`,
    `What is the deadline? ${REPORT}`,
  ]) {
    assert.notDeepEqual(matchTopics(q), [], q);
  }
});
