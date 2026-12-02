// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-search-small-library.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: search-09. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Keyword search on a small library (10 to 45 passages): a word that one
// passage mentions once still finds it. All text is made up ("Northfield",
// "Example Hall").
import test from "node:test";
import assert from "node:assert/strict";
import { retrieveCandidates } from "../../src/lib/search";

const ITEMS = [
  "fire blanket", "first aid kit", "ladder", "spill kit", "defibrillator",
  "fume hood", "gas cylinder", "kiln", "band saw", "lathe", "drill press",
  "glove box", "autoclave", "centrifuge", "freezer", "printer", "projector",
  "kettle", "vacuum pump", "soldering iron", "heat gun", "paint booth",
  "battery charger", "dust collector", "forge", "pallet jack", "floor scrubber",
  "pressure washer", "sander", "grinder", "welder", "laser cutter", "router",
  "planer", "jointer", "compressor", "generator", "hoist", "scissor lift",
  "boom lift", "chainsaw", "mower", "trimmer", "blower", "snow plow",
];
const library = (n: number) => [
  {
    id: "eyewash",
    docId: "nf-lab",
    label: "page 1",
    text: "The lab technician of Example Hall is responsible for the eyewash station and records each weekly flush on the tag beside the door.",
  },
  ...ITEMS.slice(0, n - 1).map((item, i) => ({
    id: `item-${i}`,
    docId: "nf-lab",
    label: `page ${i + 2}`,
    text: `The Northfield workshop keeps the ${item} in its marked place, and staff return the ${item} there at the end of each shift.`,
  })),
];

test("[search-09] small library: the eyewash question finds its passage at every size", () => {
  for (const n of [5, 9, 10, 12, 15, 20, 29, 30, 46]) {
    const found = retrieveCandidates("Who looks after the eyewash?", 3, library(n)).map((p) => p.id);
    assert.equal(found[0], "eyewash", `${n} passages`);
  }
});

test("[search-09 guard] small library: a word in no passage still finds nothing", () => {
  for (const n of [10, 20, 46])
    assert.deepEqual(retrieveCandidates("Where is the trampoline?", 3, library(n)), [], `${n} passages`);
});
