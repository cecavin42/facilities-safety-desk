// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-search-chemical-alcohol.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: search-07. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Keyword search: a drink by name reaches the rule that says "alcohol", but
// not a chemical such as "isopropyl alcohol". All text is made up
// ("Northfield", "Example Hall").
import test from "node:test";
import assert from "node:assert/strict";
import { retrieveCandidates, sharesAWord } from "../../src/lib/search";

const holder = (text: string) => [{ id: "x", docId: "x", label: "page 1", text }];

test("[search-07 guard] chemical alcohol: a drink does not match a chemical's name", () => {
  for (const chemical of [
    "Isopropyl alcohol wipes are kept in the Example Hall lab cabinet.",
    "Ethyl alcohol, 95 percent, two litres, room 12.",
    "Denatured alcohol is stored in the flammables cabinet.",
    "Rubbing alcohol is in the first aid kit.",
  ])
    for (const drink of ["Can I have a beer at lunch?", "Is wine allowed at the party?", "liquor"])
      assert.equal(sharesAWord(drink, holder(chemical)), false, `${drink} / ${chemical}`);
});

test("[search-07] chemical alcohol: the drinking link and the chemical's own name stay", () => {
  assert.equal(sharesAWord("beer", holder("No employee works while affected by alcohol.")), true);
  assert.equal(sharesAWord("alcohol", holder("Alcoholic drinks are not served in Example Hall.")), true);
  const filler = Array.from({ length: 20 }, (_, i) => ({
    id: `filler-${i}`,
    docId: "nf",
    label: `page ${i + 1}`,
    text: `Example Hall room ${i} is cleaned every evening and its keys go back to the front desk.`,
  }));
  const wipes = { id: "wipes", docId: "nf", label: "page 30", text: "Isopropyl alcohol wipes are kept in the Example Hall lab cabinet." };
  const found = retrieveCandidates("Where is the isopropyl alcohol kept?", 1, [...filler, wipes], 0.5);
  assert.equal(found[0]?.id, "wipes");
});

// Round 1b (Claude, Nov 29, 2026): the chemical inventories name many more
// alcohols than the five of round 1 (benzyl, polyvinyl, isoamyl, t-amyl,
// reagent alcohol, "alcohol 70%", "alcohol prep pads"). Once "wine" is joined
// to "alcohol", each of those would otherwise match a question about a drink.
test("[search-07 guard] chemical alcohol: other chemical names and strengths are not drinks either", () => {
  for (const chemical of [
    "Benzyl alcohol, 500 mL, shelf 3 of the Example Hall lab.",
    "Polyvinyl alcohol powder is kept in cabinet B.",
    "T-amyl alcohol and isoamyl alcohol are stored with the flammables.",
    "Reagent alcohol is used to clean the glassware.",
    "Alcohol 70% in spray bottles, two cases.",
    "Alcohol prep pads are in the first aid kit.",
  ])
    for (const drink of ["Can I have a glass of wine at dinner?", "Is beer allowed at the party?"])
      assert.equal(sharesAWord(drink, holder(chemical)), false, `${drink} / ${chemical}`);
});
