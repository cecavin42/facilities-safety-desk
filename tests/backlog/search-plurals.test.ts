// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-search-plurals.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: search-04. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Keyword search: the singular and the plural of a word are one word. All
// text is made up ("Northfield", "Example Hall").
import test from "node:test";
import assert from "node:assert/strict";
import { retrieveCandidates, sharesAWord } from "../../src/lib/search";

const holder = (text: string) => [{ id: "x", docId: "x", label: "page 1", text }];

test("[search-04] plurals: each pair reaches the same word, both ways", () => {
  const pairs = [
    ["day", "days"],
    ["chemical", "chemicals"],
    ["policy", "policies"],
    ["illness", "illnesses"],
    ["rug", "rugs"],
    ["box", "boxes"],
    ["switch", "switches"],
    ["issue", "issues"],
  ];
  for (const [one, many] of pairs) {
    assert.equal(sharesAWord(one, holder(`Example Hall ${many}`)), true, `${one} -> ${many}`);
    assert.equal(sharesAWord(many, holder(`Example Hall ${one}`)), true, `${many} -> ${one}`);
  }
});

test("[search-04 guard] plurals: words that only end in s are left alone", () => {
  // "gas" is not the plural of "ga", "bus" not of "bu".
  assert.equal(sharesAWord("gas", holder("The ga unit.")), false);
  assert.equal(sharesAWord("bus", holder("The bu line.")), false);
});

test("[search-04] plurals: a question in the plural finds the passage in the singular", () => {
  const filler = Array.from({ length: 30 }, (_, i) => ({
    id: `filler-${i}`,
    docId: "nf-hall",
    label: `page ${i + 1}`,
    text: `Example Hall rule ${i}: the custodial staff clean room ${i} every evening and return the keys to the front desk before the building closes.`,
  }));
  const rug = {
    id: "rug",
    docId: "nf-cords",
    label: "page 1",
    text: "An extension cord never runs under a rug or a carpet, where the cord heats up unseen and the wear goes unnoticed by Northfield staff.",
  };
  const found = retrieveCandidates("Can cords run under rugs?", 3, [...filler, rug], 0.5).map((p) => p.id);
  assert.deepEqual(found, ["rug"]);
});
