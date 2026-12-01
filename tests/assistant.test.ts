import test from "node:test";
import assert from "node:assert/strict";
import { answerFromTopics, evidenceFor, scopeGap } from "../src/lib/assistant/answer";
import { PASSAGES, TOPICS } from "../src/lib/assistant/topics";
import { parseRouting } from "../src/lib/assistant/model-protocol";
import { CASES } from "./assistant-cases";
import { driftedPassages, pinsOf } from "./passage-pins";
import CITED_PINS from "./fixtures/cited-passages.sha256.json";
import { BUNDLED_EXAMPLES, OWN_DOCUMENT_EXAMPLES } from "../src/lib/assistant/examples";
for (const c of CASES) test(c.id, () => {
  const result = answerFromTopics(c.question);
  assert.equal(result.answered, c.supported, result.message);
  const text = result.sections.map(s => s.summary).join(" ").toLowerCase();
  if (c.supported) {
    for (const phrase of c.phrases ?? []) assert.ok(text.includes(phrase.toLowerCase()), `Missing ${phrase}: ${text}`);
    if (c.docs) assert.ok(result.evidence.some(e => c.docs!.includes(e.documentId)), "Missing expected source");
    for (const section of result.sections) for (const id of section.evidenceIds) assert.ok(result.evidence.some(e => e.id === id));
  }
});
// robustness-304: this test only proves the cited ids exist and link to https
// sources (evidenceFor returns the bundled text itself); the pinned copy below
// is what fails when a cited passage's wording changes. Its name is kept so the
// keep rule still finds it.
test("every topic cites existing exact source text", () => {
  for (const topic of TOPICS) for (const id of topic.evidence) {
    const evidence = evidenceFor(id);
    assert.equal(evidence.text, PASSAGES.find(p => p.id === id)!.text);
    assert.match(evidence.url, /^https:\/\//);
  }
});
test("every cited passage still matches its pinned copy, word for word", () => {
  const cited = [...new Set(TOPICS.flatMap(t => t.evidence))];
  const passages = cited.map(id => ({ id, text: PASSAGES.find(p => p.id === id)!.text }));
  assert.deepEqual(driftedPassages(passages, CITED_PINS), [], "Cited passage text changed: check it against the published source, then update tests/fixtures/cited-passages.sha256.json");
});
test("an edited passage fails the pinned copy even though it equals itself", () => {
  const original = { id: "northfield-7", text: "Northfield trucks shall be examined every 12 hours; call 555-0142 (adopted 1979)." };
  const edited = { ...original, text: original.text.replace("12 hours", "14 hours") };
  const pins = pinsOf([original]);
  assert.equal(edited.text, edited.text); // what the old check compared
  assert.deepEqual(driftedPassages([original], pins), []);
  assert.deepEqual(driftedPassages([edited], pins), ["northfield-7"]);
  assert.deepEqual(driftedPassages([{ id: "northfield-8", text: original.text }], pins), ["northfield-8"]);
});
test("policy cannot grant individual clearance to return to work", () => {
  const result = answerFromTopics("After a forklift near miss is their certificate enough to go back to work?");
  assert.equal(result.outcome, "partial"); assert.equal(result.answered, false);
  assert.ok(result.sections.some(s => s.id === "refresher"));
});
test("training record retention is not confused with incident record retention", () => {
  const result = answerFromTopics("How long should we keep forklift training records?");
  assert.equal(result.answered, false);
  assert.ok(!result.sections.some(s => s.id === "retention"));
});
test("model cannot introduce invented sources, claims, duplicate topics or malformed routing", () => {
  for (const value of ["{}", "null", '{"topicIds":["invented"],"fullyCovered":true}', '{"topicIds":["inspection","inspection"],"fullyCovered":true}', '{"topicIds":[],"fullyCovered":"true"}', '{"topicIds":[],"fullyCovered":true,"answer":"fabricated"}']) assert.throws(() => parseRouting(value));
  assert.deepEqual(parseRouting('{"topicIds":["inspection"],"fullyCovered":true}'), { topicIds: ["inspection"], fullyCovered: true });
});
test("every example shown on a new installation is answered from the bundled documents", () => {
  for (const example of BUNDLED_EXAMPLES) {
    const result = answerFromTopics(example.question);
    assert.equal(result.answered, true, example.question);
    assert.ok(result.evidence.length > 0, example.question);
  }
});
test("no example question is declined by a scope rule, with or without uploaded documents", () => {
  for (const example of [...BUNDLED_EXAMPLES, ...OWN_DOCUMENT_EXAMPLES])
    for (const custom of [false, true])
      assert.equal(scopeGap(example.question, custom), undefined, example.question);
});
// answers-107 (backlog gate-07): the off-topic rule named "social media" and
// "harassment training" outright, so workplace questions a handbook or a
// security procedure answers were turned away. Invented fixtures (Northfield).
test("[answers-107] the off-topic rule lets harassment training and a threat on social media reach the documents", () => {
  for (const q of [
    "Is harassment training required for new employees at Northfield?",
    "Is harassment training required for supervisors?",
    "A threat against Northfield was posted on social media. Who do I report it to?",
    "I saw a threat against our building on social media. What do I do?",
  ])
    for (const custom of [false, true])
      assert.equal(scopeGap(q, custom), undefined, q);
});
test("[answers-107 guard] pets, vets and houseplants are still turned away as off topic", () => {
  for (const q of [
    "My dog was hospitalized. What must I report?",
    "Which veterinarian near Northfield takes cats?",
    "My office plant died. What should I do?",
    "How often should I water my houseplants?",
  ])
    for (const custom of [false, true])
      assert.match(
        scopeGap(q, custom) ?? "let through",
        /^That question is outside this workplace safety source collection\./,
        q,
      );
});
