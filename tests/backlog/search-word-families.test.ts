// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-search-word-families.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: search-04. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Keyword search: the forms of one word reach the same passages. All text is
// made up ("Northfield", "Example Hall"); no real policy text is in this file.
//
// Round 1 of the overhaul (Claude, Nov 28, 2026): the two retaliation pairs
// ("retaliated" and "retaliate" against "retaliation") moved to row search-05,
// whose test already has them. Retaliation is one of the word families of that
// row (with "trouble", "punished", "disciplined"), and joining its word forms
// alone, without search-05's repair, makes "trouble breathing" read as a
// retaliation question, which a search-05 guard forbids. So search-04's test
// now proves search-04 alone.
import test from "node:test";
import assert from "node:assert/strict";
import { retrieveCandidates, sharesAWord } from "../../src/lib/search";

const passage = (id: string, text: string) => ({
  id,
  docId: "nf-" + id,
  label: "page 1",
  text,
});

// Each pair: a word as a person writes it, and the form a policy uses.
const FAMILIES: [string, string][] = [
  ["sexually", "sexual misconduct"],
  ["sexual", "sexually explicit"],
  ["harassed", "harassment"],
  ["harassing", "harassment"],
  ["discriminated", "discrimination"],
  ["threatened", "threat"],
  ["threatening", "threats"],
  ["raped", "rape"],
  ["intoxicated", "intoxication"],
  ["evacuate", "evacuation"],
  ["evacuating", "evacuate"],
  ["notified", "notification"],
  ["notify", "notified"],
];

test("[search-04] word families: a question word meets the other forms of the same word", () => {
  for (const [asked, written] of FAMILIES)
    assert.equal(
      sharesAWord(asked, [passage("x", written)]),
      true,
      `${asked} / ${written}`,
    );
});

test("[search-04] word families: the verb form of a question finds the noun form of the policy", () => {
  const others = Array.from({ length: 20 }, (_, i) =>
    passage(
      "other-" + i,
      `Example Hall room ${i} is cleaned every evening by the custodial staff, and keys are returned to the front desk before closing time.`,
    ),
  );
  const policy = passage(
    "complaint",
    "A complaint of sexual harassment is filed with the Northfield Equity Office, Example Hall room 2, or by telephone at 555-0100.",
  );
  const passages = [...others, policy];
  const noun = retrieveCandidates(
    "Where do I file a sexual harassment complaint?",
    8,
    passages,
    0.34,
  ).map((p) => p.id);
  const verb = retrieveCandidates(
    "I was sexually harassed. Where do I file a complaint?",
    8,
    passages,
    0.34,
  ).map((p) => p.id);
  assert.equal(noun[0], "complaint");
  assert.equal(verb[0], "complaint");
});
