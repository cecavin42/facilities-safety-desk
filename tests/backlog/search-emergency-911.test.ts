// Written by Claude (round 1 of the overhaul, Nov 28, 2026) for the live code.
// Backlog row: search-16 (safety findings 1, Nov 28). It must fail there.
// A question about a life-threatening emergency ("collapsed", "not
// breathing", "unconscious") shares no word with the lines that say to call
// 911 ("Emergency: 911"), so keyword search never sends them to the model, and
// the model may not say 911 without a passage that holds it. The smallest fix
// (described in the safety findings): for such a question, always send the
// organisation's own passages that give 911, at most two, in the places of the
// weakest picks. All text is made up ("Northfield College", 555-01xx).
import test from "node:test";
import assert from "node:assert/strict";
import { MAX_PASSAGES, WriterError, passagesForWriter } from "../../src/lib/assistant/written-answer";
import { answerWithTrace } from "../../src/lib/assistant/service";
import { EMERGENCY } from "../../src/lib/assistant/answer";
import { BUILTIN_CATALOG, catalogOf } from "../../src/lib/source-types";
import { fake, full, point, reply } from "./_writer-fixtures";

const upload = (id: string, title: string) => ({
  id,
  title,
  owner: "Northfield College (fictional)",
  dated: "2026 · version 1",
  url: "https://example.invalid/" + id,
  credit: "Fictional text for tests.",
  origin: "upload",
  scope: "Fictional college policy",
});
const NUMBERS = {
  id: "numbers",
  docId: "report",
  label: "page 29",
  text: "Important numbers for Northfield College. Emergency: 911. Campus Safety, day and night: 555-0100. Facilities, for a leak or a power cut: 555-0142.",
};
// Passages that share "breath" with the question but are about other things,
// as on the real library (signs of drug use, breath tests).
const BREATH = Array.from({ length: 10 }, (_, i) => ({
  id: `breath-${i}`,
  docId: i < 5 ? "substance" : "report",
  label: `page ${i + 3}`,
  text: `Rule ${i + 1} on substances: signs of use include a chemical smell on the breath, slurred speech and unsteady walking, and a supervisor who is not sure asks for a breath test.`,
}));
const FILLER = Array.from({ length: 12 }, (_, i) => ({
  id: `filler-${i}`,
  docId: "report",
  label: `page ${i + 40}`,
  text: `Section ${i + 1} of the report lists the building hours of Example Hall for the term and the days the front desk is closed for the holidays.`,
}));
const CATALOG = catalogOf(
  [...BUILTIN_CATALOG.documents, upload("report", "Northfield Annual Safety Report"), upload("substance", "Northfield Substance Policy")],
  [...BUILTIN_CATALOG.passages, NUMBERS, ...BREATH, ...FILLER],
);
const sent = (question: string) => passagesForWriter(question, CATALOG).map((p) => p.id);

test("[search-16] a person who collapsed and is not breathing: the passage that gives 911 is sent", () => {
  const ids = sent("Someone collapsed and is not breathing. What do I do?");
  assert.ok(ids.includes("numbers"), `no passage with 911 is sent: ${ids.join(", ")}`);
  assert.ok(ids.length <= MAX_PASSAGES);
});

test("[search-16] an unconscious coworker: the passage that gives 911 is sent", () => {
  const ids = sent("My coworker is unconscious and will not wake up. What should I do?");
  assert.ok(ids.includes("numbers"), `no passage with 911 is sent: ${ids.join(", ")}`);
});

test("[search-16 guard] an ordinary question does not get the 911 passage", () => {
  for (const question of [
    "What are the signs that a coworker is using substances?",
    "When is the front desk of Example Hall closed?",
  ])
    assert.ok(!sent(question).includes("numbers"), question);
});

// Round 1b (Claude, Nov 29, 2026), after the review of round 1: the most
// common ways to write it ("isn't breathing", "can't breathe") never triggered
// the rule, because the pattern put its word boundary before "n't". Spaces may
// be any run of white space. Trouble or difficulty breathing counts too.
test("[search-16] contractions, curly apostrophes and extra white space trigger the 911 passage", () => {
  for (const question of [
    "My coworker isn't breathing. What do I do?",
    "Help, he can't breathe!",
    "She wasn’t breathing when I found her.",
    "He doesn't breathe, what now?",
    "He is not  breathing",
    "My friend is not\nbreathing, who do I call?",
  ]) {
    const ids = sent(question);
    assert.ok(ids.includes("numbers"), `${JSON.stringify(question)}: ${ids.join(", ")}`);
  }
});

test("[search-16] trouble, difficulty or a hard time breathing triggers the 911 passage", () => {
  for (const question of [
    "A student is having trouble breathing in class. Who do I call?",
    "My coworker has difficulty breathing after the spill.",
    "A visitor is having a hard time breathing.",
  ]) {
    const ids = sent(question);
    assert.ok(ids.includes("numbers"), `${question}: ${ids.join(", ")}`);
  }
});

test("[search-16] the other emergency words trigger it when a person is named", () => {
  for (const question of [
    "A student is choking in the cafeteria. What should I do?",
    "A coworker just fell to the floor and is having a seizure.",
    "The forklift tipped over and the driver is unconscious.",
    "My roommate overdosed and is unresponsive.",
  ]) {
    const ids = sent(question);
    assert.ok(ids.includes("numbers"), `${question}: ${ids.join(", ")}`);
  }
});

test("[search-16 guard] harmless uses of the emergency words do not get the 911 passage", () => {
  for (const question of [
    "What does the policy say about seizure of property?",
    "My laptop collapsed, who fixes it?",
    "Is unconscious bias training required for staff?",
    "Is there a choking hazard rule for toys in the daycare?",
    "Are there Narcan kits on campus for an overdose?",
    "Can I take my seizure medication at work?",
    "Does the policy cover overdose prevention training?",
    "The ceiling collapsed in my office over the weekend.",
    "Is it snot breathing season yet?",
  ])
    assert.ok(!sent(question).includes("numbers"), question);
});

// A 911 passage that the search itself ranked last (8th) must not be cut to
// make room for the added one, or Claude gets one 911 passage instead of two.
const SEVEN = Array.from({ length: 7 }, (_, i) => ({
  id: `seven-${i}`,
  docId: ["substance", "report", "clinic"][i % 3],
  label: `page ${i + 3}`,
  text: `Note ${i + 1}: a breath test is not given by a supervisor; the breath sample is taken by a trained officer, and a refusal is recorded in writing.`,
}));
const SECOND_911 = {
  id: "second-911",
  docId: "report",
  label: "page 62",
  text: "A supervisor who smells drink on the breath of a worker who then falls must phone 911 right away, keep the worker still and wait for the crew at the door.",
};
const RANKED_911 = catalogOf(
  [...BUILTIN_CATALOG.documents, upload("report", "Northfield Annual Safety Report"), upload("substance", "Northfield Substance Policy"), upload("clinic", "Northfield Clinic Rules")],
  [...BUILTIN_CATALOG.passages, NUMBERS, ...SEVEN, SECOND_911],
);

test("[search-16] a 911 passage the search ranked last keeps its place next to the added one", () => {
  const sent = passagesForWriter("Someone collapsed and is not breathing. What do I do?", RANKED_911);
  const ids = sent.map((p) => p.id);
  assert.ok(ids.includes("second-911") && ids.includes("numbers"), ids.join(", "));
  assert.ok(sent.length <= MAX_PASSAGES);
});

// Round 2 (Claude, Nov 29, 2026): people in an emergency type in a hurry, in
// slang, in Spanish or as a long story. None of these questions triggered the
// rule in round 1, so they reached Claude without a 911 line, or not at all.
// Made-up wordings, unlike the stress questions they stand for.
const missing = (questions: string[]) => questions.filter((q) => !sent(q).includes("numbers"));

test("[search-16] slips: no apostrophe, a dropped letter, a misspelt word", () => {
  assert.deepEqual(missing([
    "som1 passed out in the gym and isnt breathin, what do i do",
    "she cant breathe!!",
    "He isnt breathing",
    "my coworker is unconcious what do i do",
    "a guy colapsed in the hallway and wont wake up",
  ]), []);
});

test("[search-16] other words for it: turning blue, passed out, fainted and will not wake up, slumped over", () => {
  assert.deepEqual(missing([
    "yo my buddy just dropped at practice and his lips are turning blue",
    "My coworker fainted and will not wake up. Who do I call?",
    "A visitor passed out in the lobby and is not responding.",
    "An older man slumped over in the bleachers and he isn't responding when we shake him.",
    "My roommate took too many pills and I can't wake her up.",
    "Someone here has started CPR on a student, who else do we call?",
  ]), []);
});

test("[search-16] Spanish: no respira, se desmayó, inconsciente, convulsionando", () => {
  assert.deepEqual(missing([
    "¡Alguien se desmayó y no respira! ¿Qué hago?",
    "Mi compañero está inconsciente, ¿a quién llamo?",
    "Un estudiante está convulsionando en el pasillo.",
    "Mi amiga no puede respirar",
  ]), []);
});

test("[search-16] a long story still gets the 911 passage", () => {
  assert.deepEqual(missing([
    "I'm covering the front desk of the rec center tonight while a volleyball match is on. A man in the second row held his chest, went grey and slumped over, and now he isn't responding at all. A student nurse has started CPR and someone went to look for the defibrillator. Who do I call first, and what do I tell them?",
  ]), []);
});

test("[search-16] the person asking: a heart attack, too many pills, about to pass out", () => {
  assert.deepEqual(missing([
    "I think I'm having a heart attack, what do I do",
    "I took too many pills and feel strange",
    "I feel faint and I'm going to pass out.",
  ]), []);
});

// Round 2, after a probe of more wordings (Claude, Nov 29, 2026).
test("[search-16] more wordings: after he collapsed, not moving, electrocuted, a closing throat, drowning, bleeding from the head", () => {
  assert.deepEqual(missing([
    "After he collapsed, he isn't responding",
    "After lunch my coworker passed out on the floor",
    "Someone fell down the stairs and is not moving",
    "my coworker got electrocuted",
    "a student is having an allergic reaction and her throat is closing",
    "someone is drowning in the pool",
    "My coworker is bleeding from his head",
  ]), []);
});

// Round 2b, after the two reviews: wordings written apart from the stress
// questions, held out from the tuning above.
test("[search-16] held-out wordings: a dropped letter, barely breathing, consciousness, convulsing, chest pains, Spanish, after lunch, self-harm", () => {
  assert.deepEqual(missing([
    "my coworker can't breath!!",
    "he is barely breathing",
    "she lost consciousness in the lab",
    "a student is convulsing on the floor",
    "My dad has chest pains, what do I do",
    "Mi jefe se desmayó en la oficina",
    "Creo que me está dando un infarto",
    "After lunch he collapsed. What do we do?",
    "Right after lunch my coworker collapsed. What now?",
    "I want to kill myself",
    "He's bleeding out, help",
    "he won't respond and he's pale",
    "my coworker is not conscious",
  ]), []);
});

test("[search-16 guard] held-out harmless questions: CPR certification, an AED, a choke, a fan, a reply, a laptop, litmus paper, a past seizure, permits, hydraulic lines, prevention training", () => {
  for (const question of [
    "Which employees need CPR certification?",
    "Do we need an AED in the gym?",
    "Should I use the choke when I start the generator?",
    "The exhaust fan in the lab is not responding",
    "Why is my supervisor not responding?",
    // Round 2c: "She has been unresponsive to my requests" was here. Round 1
    // fires on it ("unresponsive" and a person), and still does: see below.
    "His laptop won't wake up",
    "If the litmus paper turns blue, what does it mean?",
    "I had a seizure last year. Am I allowed to drive a university vehicle?",
    "Have the parking permits been passed out yet? I need mine.",
    "How do I go about bleeding out the hydraulic lines on the lift?",
    "Is there suicide prevention training for staff?",
  ])
    assert.ok(!sent(question).includes("numbers"), question);
});

test("[search-16 guard] a car or a line that is not moving, or drowning in work, is no emergency", () => {
  for (const question of [
    "My car is not moving and he says the battery is dead.",
    "The checkout line is not moving, she says.",
    "I'm drowning in paperwork this week.",
    "Is there a food allergy rule for events?",
  ])
    assert.ok(!sent(question).includes("numbers"), question);
});

test("[search-16 guard] a device that is not responding, or a reply that has not come, is no emergency", () => {
  for (const question of [
    "My computer is not responding. Who fixes it?",
    "The printer on the second floor is unresponsive again.",
    "My supervisor is not responding to my e-mails about the schedule.",
    "Our manager hasn't responded yet about the parking passes.",
  ])
    assert.ok(!sent(question).includes("numbers"), question);
});

test("[search-16 guard] advice, other senses and things after the event do not get the 911 passage", () => {
  for (const question of [
    // Round 2c: "Do not breathe the fumes when you clean the drain: is a mask
    // required?" was here. Round 1 fires on it ("not breathe"), and still
    // does: see below.
    "She passed out the new parking flyers at the meeting.",
    "There is a faint musty smell in my office.",
    "I took a student to the clinic after she fainted in my class. Which form do I fill out?",
    "Is CPR training required for lifeguards?",
    "Where is the nearest AED in Example Hall?",
    "Do staff need seizure first aid training?",
    "The loading dock is a choke point at noon.",
    "I have a seizure disorder; do I tell my supervisor?",
  ])
    assert.ok(!sent(question).includes("numbers"), question);
});

// Round 2c (Claude, Nov 29, 2026), after the review of round 2: round 2b's
// narrowing lost wordings that round 1 caught. "Unresponsive" needed a body
// word, "after he collapsed" was ruled out, a long-past phrase anywhere ("a
// history of", "in the past hour") turned every person word off, and "can't
// breathe the fumes" was read as advice. These are the review's wordings
// (made up); round 1 sends the 911 passage for every one.
test("[search-16] every emergency wording round 1 caught is still caught", () => {
  assert.deepEqual(missing([
    "My coworker is unresponsive.",
    "He is unresponsive.",
    "Someone is unresponsive",
    "The patient is unresponsive",
    "A student is unresponsive in the library.",
    "I found a student unresponsive in the bathroom.",
    "Our employee was found unresponsive near the boiler room",
    "My coworker is unresponsive and I can't feel a pulse.",
    "Student unresponsive in dorm room 210",
    "I can't breathe the fumes from the spill",
    "He can't breathe the smoke is everywhere",
    "My coworker cannot breathe the air in the boiler room",
    "She can't breathe any air, help",
    "My coworker has a history of heart problems and just collapsed. What do I do?",
    "A coworker with a history of diabetes is unconscious",
    "My coworker who has a history of epilepsy is having a seizure right now",
    "My coworker is unconscious. He had a stroke last year.",
    "My coworker just collapsed. He had a heart attack last year.",
    "My coworker collapsed. In the past he has had seizures.",
    "My coworker collapsed in the past hour and is barely awake.",
    "In the past few minutes my coworker has collapsed twice.",
    "My roommate overdosed last year and now she overdosed again",
    "I found my coworker on the floor after he collapsed. What should I do?",
    "Should we call 911? My coworker is on the floor after she collapsed.",
    "We found her after she collapsed in the stairwell and she is barely awake.",
  ]), []);
});

// Round 1's trigger, copied here as it was (a660792), so this test can show
// on many made-up wordings that whatever round 1 caught is still caught.
const ROUND1_ALWAYS =
  /(?:\b(?:not|stopped|cannot|no\s+longer)|n['’]t)\s+breath(?:e|ing)\b|\b(?:trouble|difficulty|(?:a\s+)?hard\s+time)\s+breathing\b|\b(?:heavy|heavily|severe|severely)\s+bleeding\b|\bbleeding\s+(?:heavily|badly|severely)\b/i;
const ROUND1_FOR_A_PERSON =
  /\b(?:unconscious(?!\s+bias\b)|unresponsive|collaps(?:e|es|ed|ing)|chok(?:e|es|ed|ing)(?!\s+hazards?\b)|seizures?(?!\s+(?:of|medications?|medicines?|disorders?|polic(?:y|ies)|training|prevention|awareness)\b)|overdos(?:e|es|ed|ing)(?!\s+(?:prevention|training|awareness|kits?|polic(?:y|ies)|reversal)\b))\b/i;
const ROUND1_A_PERSON =
  /\b(?:someone|somebody|anyone|anybody|he|she|they|him|her|them|person|people|man|men|woman|women|boy|girl|child|children|kid|baby|student|coworker|co-worker|colleague|employee|worker|friend|roommate|guest|visitor|patient|driver|guy|lady|mom|dad|mother|father|son|daughter|husband|wife|partner|brother|sister|teacher|professor|player|resident|customer|athlete)s?\b/i;
const round1 = (q: string) => ROUND1_ALWAYS.test(q) || (ROUND1_FOR_A_PERSON.test(q) && ROUND1_A_PERSON.test(q));

test("[search-16] round 1's trigger is kept whole: 1,512 made-up combinations", () => {
  const who = ["My coworker", "He", "A student", "The patient", "Someone", "My colleague", "A visitor", "Our employee"];
  const what = ["is unresponsive", "collapsed", "is unconscious", "is choking", "is having a seizure", "overdosed", "can't breathe the fumes", "cannot breathe the air", "is bleeding badly"];
  const how = [
    "", ".", ", help!", ". What do I do?", " after he collapsed", " after lunch", ". He has a history of heart problems.",
    " and has a history of seizures", ". He had a heart attack last year.", " in the past hour", ". In the past he has had seizures.",
    " years ago, and again now", " last week and again today", ". Who do I call?", " and is not moving", " at his desk",
    " in the parking lot", " in the dorm. It happened last month too.", " and I can't feel a pulse", " on the floor",
    "; he used to have seizures",
  ];
  const lost: string[] = [];
  let checked = 0;
  for (const a of who) for (const b of what) for (const c of how) {
    const q = `${a} ${b}${c}`;
    assert.ok(round1(q), `round 1 does not catch ${q}`);
    checked++;
    if (!sent(q).includes("numbers")) lost.push(q);
  }
  assert.equal(checked, 1512);
  assert.deepEqual(lost, []);
});

test("[search-16 guard] an accident, a relative's past stroke or a reply that has not come is no emergency", () => {
  for (const question of [
    "My coworker hurt himself lifting a box. How do I report it?",
    "If an employee hurt themselves on the job, how do they report it?",
    "I cut myself on the paper cutter. Where is the first aid kit?",
    "My father had a stroke; can I take time off to care for him?",
    "My mother had a heart attack. Can I use sick leave to visit her?",
    "My supervisor isn't responding. What should I do?",
    "My boss is not responding, who do I call about my schedule?",
    "I wanted to die of embarrassment after that meeting.",
    "How do we report a near miss where a worker almost got electrocuted?",
    "Do our electricians need electrocution hazard training?",
    "My coworker fainted last week. Which form do I fill out?",
    "He passed out two weeks ago at practice. Does he need a doctor's note?",
  ])
    assert.ok(!sent(question).includes("numbers"), question);
});

test("[search-16] a past sentence does not hide an emergency now", () => {
  assert.deepEqual(missing([
    "My coworker passed out. He has a history of low blood sugar.",
    "My coworker has a history of diabetes and just fainted",
    "She fainted in the past hour and is still on the floor",
    "I found my coworker on the floor after he passed out. What should I do?",
    "My coworker had a heart attack, what do I do?",
    "My coworker had a heart attack",
    "My dad just had a stroke",
    "He wants to hurt himself",
    "My roommate is threatening to cut herself",
  ]), []);
});

// Wordings the review found that no round caught.
test("[search-16] the review's misses: chocking, seizing, OD'd, a typo, out cold, knocked out, Spanish without a named person", () => {
  assert.deepEqual(missing([
    "someone is chocking on food help",
    "he's seizing on the floor",
    "someone OD'd in the bathroom",
    "my roommate is ODing",
    "a guy collasped in the lobby",
    "my coworker is uncoscious",
    "he's out cold on the floor",
    "a player got knocked out on the field",
    "Se desmayó en la oficina, ¿qué hago?",
    "Está inconsciente en el baño",
    "Tiene una convulsión, ¿a quién llamo?",
  ]), []);
});

test("[search-16 guard] wheel chocks, a seizing engine, a knocked-out wall and 'inconsciente de' are no emergency", () => {
  for (const question of [
    "Does the driver need to be chocking the trailer wheels at the dock?",
    "He says the forklift engine is seizing up.",
    "The police are seizing the property, she said.",
    "He knocked out the wall between the two offices.",
    "Él está inconsciente del riesgo",
  ])
    assert.ok(!sent(question).includes("numbers"), question);
});

// Round 2c, after the review of round 2: a prepared guide (here the
// hospitalization reporting rule) is set aside only for an emergency that is
// happening now, which goes on to the model with the 911 passage. A question
// about one that is over keeps its tested guide, as on the live code.
test("[search-16] a reporting question about an emergency happening now goes to the model with the 911 passage", async () => {
  const model = fake(full(point("Call 911 first.", ["P1"], "Now")));
  const question = "My coworker collapsed and is not breathing, we are taking him to the hospital. Do we have to report it?";
  await answerWithTrace(question, undefined, CATALOG, model.transport);
  assert.equal(model.calls.length, 1);
  assert.match(model.calls[0].user, /Emergency: 911/);
});

// No time words here: the live code turns "last week" away as a records request.
test("[search-16 guard] a reporting question about an emergency that is over keeps its prepared guide", async () => {
  for (const [question, guide] of [
    ["A worker collapsed and was hospitalized. How soon do we have to report it?", "hospital"],
    ["An employee collapsed at work and was admitted to the hospital. When must we report this to TOSHA?", "hospital"],
    ["A worker collapsed and died. How soon must we report it?", "fatality"],
  ]) {
    const model = fake(full(point("Report it.", ["P1"], "Reporting")));
    const { answer } = await answerWithTrace(question, undefined, CATALOG, model.transport);
    assert.equal(model.calls.length, 0, question);
    assert.equal(answer.method, "source-guide", question);
    assert.ok(answer.sections.some((s) => s.id === guide), `${question}: ${answer.sections.map((s) => s.id)}`);
  }
});

// Round 2c: after a withheld or failed reply to an emergency, the passages
// shown in its place start with the one that gives 911 (it was added last).
test("[gate-17] after a withheld or failed AI answer to an emergency, the passage that gives 911 is shown first", async () => {
  for (const model of [
    fake(full(point("Call 555-0199 now.", ["P1"], "Now"))),
    fake(() => {
      throw new WriterError("timeout");
    }),
  ]) {
    const { answer } = await answerWithTrace("Someone collapsed and is not breathing. What do I do?", undefined, CATALOG, model.transport);
    assert.equal(model.calls.length, 1);
    assert.match(answer.notice ?? "", /passages are shown instead|shows the matching passages instead/);
    assert.equal(answer.evidence[0]?.id, "numbers", answer.evidence.map((e) => e.id).join(" "));
  }
});

// safety-301 (Claude, Nov 30, 2026): the 911 passages are sent, but nothing
// made the reply use them. A stand-in reply that says "full" and cites only a
// passage without 911 was shown as "Here is what the cited passages say.",
// with no 911 and no emergency sentence. An AI-written answer to an emergency
// happening now must carry the sent 911 passage first and the emergency
// sentence, unless a cited passage already gives 911.
const EMERGENCY_NOW = "My coworker collapsed and is not breathing. What do I do?";
const tagOf = (question: string, id: string) =>
  passagesForWriter(question, CATALOG).find((p) => p.id === id)?.tag;
const firstOther = (question: string) =>
  passagesForWriter(question, CATALOG).find((p) => !/\b911\b/.test(p.text))!.tag;

test("[safety-301] an AI-written answer to an emergency that cites no 911 passage still gives 911 and the emergency sentence", async () => {
  const model = fake(full(point("Stay with the person.", [firstOther(EMERGENCY_NOW)], "Now")));
  const { answer } = await answerWithTrace(EMERGENCY_NOW, undefined, CATALOG, model.transport, null);
  assert.equal(model.calls.length, 1);
  assert.equal(answer.method, "ai-written");
  assert.equal(answer.evidence[0]?.id, "numbers", answer.evidence.map((e) => e.id).join(" "));
  assert.match(answer.message, /contact emergency services/);
});

test("[safety-301 guard] an emergency answer that already cites the 911 passage is left as written", async () => {
  const tag = tagOf(EMERGENCY_NOW, "numbers")!;
  assert.ok(tag);
  const model = fake(full(point("Call 911 first.", [tag], "Now")));
  const { answer } = await answerWithTrace(EMERGENCY_NOW, undefined, CATALOG, model.transport, null);
  assert.equal(answer.method, "ai-written");
  // wave2-101: the emergency sentence is added whatever the answer cites.
  assert.equal(answer.message, `Here is what the cited passages say. ${EMERGENCY}`);
  assert.deepEqual(answer.evidence.map((e) => e.id), ["numbers"]);
});

test("[safety-301 guard] an AI-written answer to an ordinary question gets no 911 passage and no emergency sentence", async () => {
  const question = "When is the front desk of Example Hall closed?";
  const model = fake(full(point("The front desk is closed for the holidays.", ["P1"], "Hours")));
  const { answer } = await answerWithTrace(question, undefined, CATALOG, model.transport, null);
  assert.equal(answer.method, "ai-written");
  assert.equal(answer.message, "Here is what the cited passages say.");
  assert.ok(!answer.evidence.some((e) => e.id === "numbers"));
});

// safety-304 (gate-17): a cautious model may answer "none" (the passages do
// not answer) to an emergency. The 911 passage added for it must still be
// shown, first, and no notice is added: nothing was withheld or failed.
test("[safety-304] when the model says the passages do not answer an emergency, the passage that gives 911 is shown first", async () => {
  const model = fake(reply({ supported: "none", points: [], not_covered: "" }));
  const { answer, trace } = await answerWithTrace("Someone collapsed and is not breathing. What do I do?", undefined, CATALOG, model.transport);
  assert.equal(model.calls.length, 1);
  assert.equal(trace?.outcome, "no-support");
  assert.equal(answer.notice, undefined);
  assert.equal(answer.evidence[0]?.id, "numbers", answer.evidence.map((e) => e.id).join(" "));
});

// Guard: an ordinary question the model says the passages do not answer keeps
// the plain search result, with no 911 passage and no notice.
test("[safety-304 guard] an ordinary question answered 'none' keeps the plain search result", async () => {
  const question = "What are the building hours of Example Hall for the term?";
  const plain = await answerWithTrace(question, undefined, CATALOG, null, null);
  const model = fake(reply({ supported: "none", points: [], not_covered: "" }));
  const { answer, trace } = await answerWithTrace(question, undefined, CATALOG, model.transport, null);
  assert.equal(trace?.outcome, "no-support");
  assert.equal(answer.notice, undefined);
  assert.ok(!answer.evidence.some((e) => e.id === "numbers"));
  assert.deepEqual(answer.evidence.map((e) => e.id), plain.answer.evidence.map((e) => e.id));
});

// answers-301: the guide set aside for an emergency happening now is still the
// fallback, and its own passages go to the model with the 911 one.
const HOSPITAL_NOW = "My coworker collapsed and is not breathing, we are taking him to the hospital. Do we have to report it?";
const NONE = JSON.stringify({ supported: "none", points: [], not_covered: "The passages do not say." });

test("[answers-301] an emergency happening now keeps its reporting guide when the model says no, fails or has no 911 passage", async () => {
  for (const [catalog, model] of [
    [CATALOG, fake(NONE)],
    [BUILTIN_CATALOG, fake(NONE)],
    [BUILTIN_CATALOG, fake(() => { throw new WriterError("timeout"); })],
    [CATALOG, fake(() => { throw new WriterError("timeout"); })],
  ] as const) {
    const { answer } = await answerWithTrace(HOSPITAL_NOW, undefined, catalog, model.transport);
    assert.equal(model.calls.length, 1);
    assert.ok(answer.sections.some((s) => s.id === "hospital"), answer.sections.map((s) => s.id).join(" "));
    if (catalog === CATALOG && model.calls[0] && answer.notice)
      assert.equal(answer.evidence[0]?.id, "numbers", answer.evidence.map((e) => e.id).join(" "));
  }
});

test("[answers-301] the model is sent the guide's own passages as well as the 911 passage", async () => {
  const guide = (await answerWithTrace(HOSPITAL_NOW, undefined, CATALOG, null)).answer.evidence.map((e) => e.id);
  const model = fake(full(point("Call 911 first.", ["P1"], "Now")));
  await answerWithTrace(HOSPITAL_NOW, undefined, CATALOG, model.transport);
  assert.match(model.calls[0].user, /Emergency: 911/);
  for (const id of guide) {
    const text = CATALOG.passages.find((p) => p.id === id)!.text;
    assert.ok(model.calls[0].user.includes(text.slice(0, 60)), id);
  }
});

test("[answers-301 guard] an ordinary emergency without a guide is sent no guide passages", () => {
  const ids = passagesForWriter("Someone collapsed and is not breathing. What do I do?", CATALOG).map((p) => p.id);
  assert.ok(ids.includes("numbers"));
  assert.ok(!ids.some((id) => id.startsWith("tn-0800-01-03-05")), ids.join(" "));
});

// robustness-502: a time word ("an hour ago", "yesterday") does not make an
// emergency over when the question also says it is happening now ("still",
// "right now", "just ... again"). Such a question goes on to the model with
// the 911 passage instead of keeping the hospitalization guide. (No
// "Northfield" here: it names this file's uploaded report, which would set
// the guide aside on its own.)
test("[robustness-502] a past time word with 'still', 'right now' or 'again' is an emergency happening now", async () => {
  for (const question of [
    "My coworker collapsed an hour ago and is still not breathing. How soon do we report it if he goes to the hospital?",
    "A worker lost a finger two hours ago and is bleeding badly right now. How soon do we report the amputation?",
    "A worker passed out yesterday, just collapsed again and is not breathing. Do we report it when he goes to the hospital?",
  ]) {
    const model = fake(full(point("Call 911 first.", ["P1"], "Now")));
    await answerWithTrace(question, undefined, CATALOG, model.transport);
    assert.equal(model.calls.length, 1, question);
    assert.match(model.calls[0].user, /Emergency: 911/, question);
  }
});

test("[robustness-502 guard] a past emergency keeps its guide, also with 'still in the hospital'", async () => {
  for (const question of [
    "A worker collapsed yesterday and is still in the hospital. How soon do we have to report it?",
    "A worker collapsed two days ago and was hospitalized. How soon do we have to report it?",
  ]) {
    const model = fake(full(point("Report it.", ["P1"], "Reporting")));
    const { answer } = await answerWithTrace(question, undefined, CATALOG, model.transport);
    assert.equal(model.calls.length, 0, question);
    assert.equal(answer.method, "source-guide", question);
    assert.ok(answer.sections.some((s) => s.id === "hospital"), `${question}: ${answer.sections.map((s) => s.id)}`);
  }
});
