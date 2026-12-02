// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-search-trouble.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: search-05. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Keyword search: "in trouble" asks about retaliation; "trouble breathing"
// does not. All text is made up ("Northfield", "Example Hall", 555-0100).
import test from "node:test";
import assert from "node:assert/strict";
import { retrieveCandidates, sharesAWord } from "../../src/lib/search";

const holder = (text: string) => [{ id: "x", docId: "x", label: "page 1", text }];
const FILLER = Array.from({ length: 20 }, (_, i) => ({
  id: `filler-${i}`,
  docId: "nf-hall",
  label: `page ${i + 1}`,
  text: `Example Hall work rule ${i}: the custodial staff clean room ${i} after work every evening and return the keys to the front desk before the building closes.`,
}));
const BREATHING = {
  id: "breathing",
  docId: "nf-first-aid",
  label: "page 1",
  text: "A person with difficulty breathing is kept still and upright. Call Northfield Campus Safety at 555-0100 at once and stay with the person.",
};
const RETALIATION = [1, 2].map((n) => ({
  id: `retaliation-${n}`,
  docId: "nf-reporting",
  label: `page ${n}`,
  text: `Rule ${n}: an employee who reports a hazard in good faith is free from retaliation and is not discharged for it. Questions go to Northfield Human Resources at 555-0100.`,
}));
const PASSAGES = [...FILLER, BREATHING, ...RETALIATION];
const writer = (question: string) =>
  retrieveCandidates(question, 3, PASSAGES, 0.34, undefined, false, true).map((p) => p.id);

test("[search-05 guard] trouble: 'trouble breathing' is not a retaliation word", () => {
  assert.equal(sharesAWord("I have trouble breathing", holder("Retaliation is prohibited.")), false);
  const found = writer("I have trouble breathing, who do I call?");
  assert.equal(found[0], "breathing");
  assert.ok(!found.some((id) => id.startsWith("retaliation")), found.join(", "));
});

test("[search-05] trouble: 'get in trouble' still asks about retaliation", () => {
  assert.equal(sharesAWord("Will I get in trouble?", holder("Retaliation is prohibited.")), true);
  assert.equal(sharesAWord("Could I get into trouble for this?", holder("Retaliation is prohibited.")), true);
  assert.match(writer("Will I get in trouble for reporting a hazard?")[0] ?? "", /^retaliation/);
});
