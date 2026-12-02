// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-search-alcohol.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: search-07. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Keyword search: a question about a beer or a glass of wine reaches the rule
// that says "alcohol". All text is made up ("Northfield", "Example Hall").
//
// Round 1b (Claude, Nov 29, 2026), after the review of round 1: the made-up
// library now has the word frequencies of the real one (1,041 passages: "beer"
// in 10, the alcohol words in about 115, "lunch" in 3, "come" in 3, "back" in
// 8, "work" in about 90), and the rule has siblings in its own document that
// say "work" more often, as on the real library. Round 1's version put "come
// back" into 100 of 106 passages, the reverse of the real library, and passed
// although the real rule passage was never sent. The questions go through
// passagesForWriter, the way they reach the model.
import test from "node:test";
import assert from "node:assert/strict";
import { passagesForWriter } from "../../src/lib/assistant/written-answer";
import { sharesAWord } from "../../src/lib/search";
import { BUILTIN_CATALOG, catalogOf } from "../../src/lib/source-types";

type P = { id: string; docId: string; label: string; text: string };
const make = (prefix: string, docId: string, count: number, text: (i: number) => string): P[] =>
  Array.from({ length: count }, (_, i) => ({ id: `${prefix}-${i}`, docId, label: `page ${i + 1}`, text: text(i) }));

// The rule, and three passages of the same policy that say "work" more often.
const RULE: P = {
  id: "rule",
  docId: "nf-substance",
  label: "page 1",
  text: "No employee may report to work, or remain on duty, while affected by alcohol. Alcohol in any amount that impairs judgement is not allowed on Northfield property, and alcohol tests follow the steps below.",
};
const SIBLINGS = make("sibling", "nf-substance", 3, (i) =>
  `Section ${i + 2} of the substance policy: an employee whose work is affected by alcohol is sent home from work, the supervisor records the work hours lost, and alcohol tests are paid by Northfield; the employee returns to work duties after a review.`,
);
const BEER = make("beer", "nf-security", 10, (i) =>
  `Security note ${i + 1}: state law forbids selling beer to anyone under twenty-one, and a Northfield event that serves beer needs a permit from the events office and a licensed server at the door.`,
);
const WINE = make("wine", "nf-security", 4, (i) => `Event rule ${i + 1}: wine and liquor are served at Northfield receptions only by the licensed caterer, never by staff or students, and only in the rooms named on the event permit.`);
const ALCOHOL = make("alcohol", "nf-drugs", 100, (i) =>
  `Health note ${i + 1} on substances: alcohol slows reaction time and ${i % 7 === 0 ? "alcoholic drinks taken with medicine" : "alcohol taken with medicine"} can be dangerous; Northfield counselors explain the risks to students who ask.`,
);
const LUNCH = make("lunch", "nf-handbook", 3, (i) =>
  `Handbook rule ${i + 1}: staff who work a full day take an unpaid lunch break of thirty minutes at a time agreed with the department, and record it on the time sheet.`,
);
const WORK = make("work", "nf-handbook", 85, (i) =>
  `Handbook section ${i + 10}: the work schedule of each office is posted by the department, and changes to the schedule are agreed with the staff member at least one week ahead.`,
);
const COME = make("come", "nf-hall", 3, (i) => `Hall notice ${i + 1}: visitors who come to Example Hall after six in the evening sign in at the front desk and wear a visitor badge.`);
const BACK = make("back", "nf-clinic", 8, (i) => `Clinic note ${i + 1}: a back injury from lifting is reported to the clinic the same day, and the clinic decides when lifting duties can resume.`);
const FILLER = make("filler", "nf-hall", 823, (i) => `Example Hall room ${i}: the custodial staff clean the room every evening and return the keys to the front desk before the building closes for the night.`);
const PASSAGES = [RULE, ...SIBLINGS, ...BEER, ...WINE, ...ALCOHOL, ...LUNCH, ...WORK, ...COME, ...BACK, ...FILLER];
const doc = (id: string, title: string) => ({ id, title, owner: "Northfield (fictional)", dated: "2026 · version 1", url: "https://example.invalid/" + id, credit: "Fictional text for tests.", origin: "upload", scope: "Fictional policy" });
const CATALOG = catalogOf(
  [...BUILTIN_CATALOG.documents, doc("nf-substance", "Northfield Substance Policy"), doc("nf-security", "Northfield Security Report"), doc("nf-drugs", "Northfield Health Notes"), doc("nf-handbook", "Northfield Handbook"), doc("nf-hall", "Example Hall Notices"), doc("nf-clinic", "Northfield Clinic Notes")],
  [...BUILTIN_CATALOG.passages, ...PASSAGES],
);
const sent = (question: string) => passagesForWriter(question, CATALOG).map((p) => p.id);
const aboutAlcohol = (id: string) => /^(rule|sibling|beer|wine|alcohol)-?/.test(id);

test("[search-07] alcohol: beer, wine and liquor are words of the alcohol family", () => {
  const holder = [RULE];
  for (const word of ["beer", "beers", "wine", "liquor", "alcoholic"])
    assert.equal(sharesAWord(word, holder), true, word);
});

test("[search-07] alcohol: the beer-at-lunch question sends the rule that says 'alcohol' to the model", () => {
  const ids = sent("Can I have a beer at lunch and then come back to work?");
  assert.ok(ids.includes("rule"), ids.join(", "));
});

test("[search-07 guard] alcohol: 'Can I have a beer at lunch?' keeps its alcohol passages", () => {
  // The live code sends 5 of 8 passages about alcohol here (the literal
  // "beer" ones). Joining "beer" to the common word "alcohol" must not lose
  // them, as round 1 did: 0 here, and on the real library 0 of 3 against the
  // live code's 6 of 8.
  const ids = sent("Can I have a beer at lunch?");
  assert.ok(ids.filter(aboutAlcohol).length >= 5, ids.join(", "));
});

// Round 2 (Claude, Nov 29, 2026): most ways of asking still missed the rule:
// slang, a typo, a vague question, wine on a workday, drinks before a shift,
// Spanish and a long story. A question about drinking around work now always
// gets the organisation's passage that forbids working under the influence.
// Made-up wordings, unlike the stress questions they stand for.
const withoutRule = (questions: string[]) => questions.filter((q) => !sent(q).includes("rule"));

test("[search-07] drinking around work in other words: slang, a typo, a vague question, wine, a shift", () => {
  assert.deepEqual(withoutRule([
    "quick brewski at lunch then back to the office, ok?",
    "can i drink a beer on my lunh break",
    "lunch drinks ok?",
    "Is a glass of wine with lunch fine on a workday?",
    "I had a couple of drinks before my shift, is that a problem?",
  ]), []);
});

test("[search-07] drinking around work in Spanish and as a story", () => {
  assert.deepEqual(withoutRule([
    "¿Puedo tomar una cerveza en el almuerzo y luego volver al trabajo?",
    "We had a send-off lunch for a colleague at a place near the office. A few people shared a pitcher of beer and then went back to their desks for the afternoon. Nobody acted drunk. Is that allowed?",
  ]), []);
});

// Round 2b, after the two reviews: wordings written apart from the stress
// questions, held out from the tuning above.
test("[search-07] held-out wordings: to drink on the job or before a shift, in Spanish too", () => {
  assert.deepEqual(withoutRule([
    "Can I drink on the job?",
    "Is it okay to drink before my shift?",
    "¿Puedo beber en el trabajo?",
  ]), []);
});

test("[search-07 guard] held-out harmless questions: 'vino' meaning came, a fountain, a buzzer, a chemistry lab, a vending machine, a desk", () => {
  for (const question of [
    "Mi jefe vino al trabajo enfermo, ¿qué hago?",
    "Is there a drinking fountain in the office?",
    "The smoke detector in the office buzzed all night.",
    "Staff store alcohol in the chemistry lab cabinet.",
    "Can the vending machine in the break room sell drinks?",
    "Can I have drinks at my desk?",
    "Just turned 21, can I finally get a drink at a bar off campus?",
    "Can I drink wine at a study abroad dinner if I am over 21?",
  ])
    assert.ok(!sent(question).includes("rule"), question);
});

test("[search-07 guard] a chemical, soft drinks and the drinking age do not get the work rule", () => {
  for (const question of [
    "Do we stock rubbing alcohol in the lab?",
    "Where are the isopropyl alcohol wipes kept?",
    "Can I keep soft drinks and coffee at my desk?",
    "What is the legal drinking age in Tennessee?",
  ])
    assert.ok(!sent(question).includes("rule"), question);
});
