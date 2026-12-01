// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-search-family-words.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: search-05. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Keyword search: a word family joins the forms of its own words and no
// other word that merely starts the same way. All text is made up
// ("Northfield", "Example Hall").
import test from "node:test";
import assert from "node:assert/strict";
import { retrieveCandidates, sharesAWord } from "../../src/lib/search";

const holder = (text: string) => [{ id: "x", docId: "x", label: "page 1", text }];
const same = (a: string, b: string) => sharesAWord(a, holder(b));

test("[search-05] families: the forms of a family's own words meet", () => {
  const pairs = [
    ["retaliation", "retaliate"],
    ["retaliated", "retaliation"],
    ["died", "death"],
    ["killed", "deaths"],
    ["allowed", "permitted"],
    ["allow", "permission"],
    ["fired", "termination"],
    ["fired", "terminated"],
    ["punished", "retaliation"],
  ];
  for (const [a, b] of pairs) assert.equal(same(a, b), true, `${a} / ${b}`);
});

test("[search-05] families: a word that only starts like a family word stays outside", () => {
  const pairs = [
    ["death", "deadline"],
    ["death", "diethyl ether"],
    ["death", "diesel fuel"],
    ["died", "weed killer"],
    ["allowed", "allowance"],
    ["retaliation", "disciplinary hearing"],
    ["retaliation", "punishable by a fine"],
  ];
  for (const [a, b] of pairs) assert.equal(same(a, b), false, `${a} / ${b}`);
});

test("[search-05] families: 'Can I be fired for reporting?' finds the passage that says termination", () => {
  const filler = Array.from({ length: 30 }, (_, i) => ({
    id: `filler-${i}`,
    docId: "nf-hall",
    label: `page ${i + 1}`,
    text: `Example Hall rule ${i}: the custodial staff clean room ${i} every evening and return the keys to the front desk before the building closes.`,
  }));
  const rule = {
    id: "no-termination",
    docId: "nf-handbook",
    label: "page 12",
    text: "No employee faces termination, demotion or any other retaliation for reporting a safety concern in good faith to Northfield.",
  };
  const found = retrieveCandidates("Can I be fired for reporting?", 3, [...filler, rule], 0.5).map((p) => p.id);
  assert.deepEqual(found, ["no-termination"]);
});
