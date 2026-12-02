// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-search-don.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: search-03. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Keyword search: what "don't" leaves is not a word, but the verb "don"
// ("don a respirator") is. All text is made up ("Northfield", "Example Hall").
import test from "node:test";
import assert from "node:assert/strict";
import { retrieveCandidates, sharesAWord } from "../../src/lib/search";

const holder = (text: string) => [{ id: "x", docId: "x", label: "page 1", text }];

test("[search-03] don: the verb stays a word of the question", () => {
  assert.equal(sharesAWord("How do I don a respirator?", holder("Don the mask and check the seal.")), true);
  const filler = Array.from({ length: 20 }, (_, i) => ({
    id: `filler-${i}`,
    docId: "nf",
    label: `page ${i + 1}`,
    text: `Each Example Hall respirator ${i} is stored in a sealed bag in cabinet ${i} and logged by the Northfield crew.`,
  }));
  const donning = {
    id: "donning",
    docId: "nf",
    label: "page 30",
    text: "To don a respirator, place it over nose and mouth, pull both straps behind the head, and check the seal before entering the area.",
  };
  const found = retrieveCandidates("How do I don a respirator?", 1, [...filler, donning], 0.5);
  assert.equal(found[0]?.id, "donning");
});

test("[search-03] don: the fragment of don't is not the verb", () => {
  assert.equal(sharesAWord("I don't know", holder("Don the mask and check the seal.")), false);
  assert.equal(sharesAWord("I don’t know", holder("Don the mask and check the seal.")), false);
  // Written out or shortened, the question is the same.
  const passages = [
    { id: "a", docId: "nf", label: "page 1", text: "A visitor who does not sign in at the Example Hall desk is not given a badge." },
    { id: "b", docId: "nf", label: "page 2", text: "The Northfield desk is open from eight to five." },
  ];
  for (const [short, long] of [
    ["Why don't visitors get a badge?", "Why do not visitors get a badge?"],
    ["Visitors won't sign in", "Visitors will not sign in"],
    ["I can't find the desk", "I can not find the desk"],
  ])
    assert.deepEqual(
      retrieveCandidates(short, 2, passages, 0).map((p) => p.id),
      retrieveCandidates(long, 2, passages, 0).map((p) => p.id),
      short,
    );
});
