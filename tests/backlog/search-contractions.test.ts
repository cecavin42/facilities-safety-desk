// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-search-contractions.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: search-03. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Keyword search: a contraction ("I've", "doesn't", "won't") searches like the
// words written out. All text is made up ("Northfield", "Example Hall").
import test from "node:test";
import assert from "node:assert/strict";
import { retrieveCandidates, sharesAWord } from "../../src/lib/search";

const FILLER = Array.from({ length: 20 }, (_, i) => ({
  id: `filler-${i}`,
  docId: "nf-hall",
  label: `page ${i + 1}`,
  text: `Example Hall work rule ${i}: the custodial staff clean room ${i} after work every evening and return the keys to the front desk before the building closes.`,
}));
const INJURY = {
  id: "injury",
  docId: "nf-injury",
  label: "page 1",
  text: "An employee who is injured at work tells the supervisor at once and fills in the Northfield injury report the same day, even when the injury seems small.",
};
const BADGE = {
  id: "badge",
  docId: "nf-badge",
  label: "page 1",
  text: "When an identification card does not open the door of Example Hall, the holder takes it to the Northfield card office, which replaces it the same day.",
};
const PASSAGES = [...FILLER, INJURY, BADGE];
const ids = (question: string) =>
  retrieveCandidates(question, 3, PASSAGES, 0.5).map((p) => p.id);

test("[search-03] contractions: the short form finds what the long form finds", () => {
  const pairs: [string, string][] = [
    ["I've been hurt at work. What do I do?", "I have been hurt at work. What do I do?"],
    ["I’ve been hurt at work. What do I do?", "I have been hurt at work. What do I do?"],
    ["My card doesn't open the door. Who replaces it?", "My card does not open the door. Who replaces it?"],
    ["My card won’t open the door. Who replaces it?", "My card will not open the door. Who replaces it?"],
    ["We're hurt at work and we'll need a report.", "We are hurt at work and we will need a report."],
  ];
  for (const [short, long] of pairs) {
    assert.ok(ids(long).length > 0, long);
    assert.deepEqual(ids(short), ids(long), short);
  }
});

test("[search-03] contractions: what an apostrophe leaves is not a word of its own", () => {
  for (const fragment of ["ve", "re", "ll", "doesn", "won", "isn", "didn"]) {
    const holder = [{ id: "x", docId: "x", label: "x", text: `A passage that holds ${fragment} as a word.` }];
    assert.equal(sharesAWord(`I've, we're, we'll, it doesn't, it won't, it isn't, I didn't`, holder), false, fragment);
  }
  // A possessive keeps its word.
  assert.equal(sharesAWord("the card's office", [BADGE]), true);
});
