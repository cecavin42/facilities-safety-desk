import source from "@/data/documents.json";
import { ruleForms } from "./rule-text";

export type Topic = {
  id: string;
  title: string;
  scope: string;
  match: RegExp;
  context?: RegExp;
  summary: string;
  evidence: string[];
  followUp?: string;
  // The live code's own patterns for this guide (0f07525); see matchTopics.
  live: RegExp[];
};

// A guide answers without the model, under "Supported by these sources", so
// its patterns match whole words, and each guide also needs the thing it is
// about in the question. Matching pieces of words made "deadline" a fatality,
// "skilled" a death, "admissions" a hospitalization and "spark" a parked
// forklift (two audits, November 25, 2026; tests/guides.test.ts).
//
// These patterns may only take questions away from a guide, never give it
// new ones: a guide also needs the live code's own patterns for it to match
// (round 2c of the overhaul). New words had done that: "examines" brought
// the inspection guide, "repairs" and "out of service" the defect guide, and
// "How long ... fatal?" the fatality guide.

// A forklift by any of its names. A bare "truck" is not enough: a pickup, a
// box truck, a delivery truck or a fire truck is not a powered industrial
// truck.
const FORKLIFT =
  /\b(?:fork[- ]?lifts?|lift[- ]?trucks?|fork[- ]?trucks?|(?:powered )?industrial trucks?)\b/i;
// The question asks about a duty to report. "How long", "how quickly", a
// "deadline" or "within hours" alone is no such word: "How long does it take
// for carbon monoxide to become fatal?" asks about no report (round 2c).
const REPORTING = /\b(?:report\w*|tosha|osha|notif\w*)\b/i;
// Spanish words for a hospitalization count too ("¿Cuánto tiempo tenemos para
// reportar a TOSHA la hospitalización ...?"): the old patterns caught them as
// pieces of words (round 2 of the overhaul).
// A wish to die or to harm oneself. No guide answers such a question: the
// fatality and hospitalization guides are reporting duties, and a person who
// writes this needs help, not a deadline. "Hurt" or "cut" oneself counts only
// with a wish or a threat, as in the emergency list (written-answer.ts).
// It is tested on selfHarmForm(question), so a double space, a line break, an
// invisible character or a look-alike letter cannot get past it (safety-101).
const SELF_HARM =
  /\b(?:suicid\w*|self[- ]harm\w*|(?:kill|harm)(?:s|ed|ing)? (?:my|him|her|them|your)sel(?:f|ves)|(?:(?:wants?|wanted|going|trying|tried|threaten(?:s|ed|ing)?|about) to|gonna) (?:hurt|cut|harm|kill) (?:my|him|her|them|your)sel(?:f|ves)|wish(?:es|ed)? (?:i|he|she|they|you) (?:was|were) dead|better off dead|wants? to die|wanted to die|end (?:my|his|her|their|your) life|quier[eo]n? morir|quisiera morir|ganas de morir|veu[xt] mourir|envie de mourir)\b/i;
// Cyrillic and Greek letters that look like Latin ones.
const LOOK_ALIKE: Record<string, string> = {
  а: "a", е: "e", о: "o", р: "p", с: "c", у: "y", х: "x", і: "i", ј: "j",
  ѕ: "s", ԁ: "d", һ: "h", ӏ: "l", α: "a", ε: "e", ι: "i", ο: "o", κ: "k",
  ν: "v", ρ: "p", τ: "t", υ: "u",
};
function selfHarmForm(question: string) {
  return question
    .normalize("NFKC")
    .replace(/[\p{Cf}͏]/gu, "")
    .toLowerCase()
    .replace(/[Ͱ-ϿЀ-ԯ]/g, (c) => LOOK_ALIKE[c] ?? c)
    .replace(/\s+/g, " ");
}

export const TOPICS: Topic[] = [
  {
    id: "inspection",
    title: "Inspection frequency",
    scope: "Federal forklift standard",
    // "check in", "checks out the keys", "check with" or "check on" is no
    // examination of the truck (answers-405).
    match:
      /\binspect(?:s|ed|ing|ions?)?\b|\bpre[- ]?use\b|\b(?:each|every) shift\b|\b(?:a)?round[- ]the[- ]clock\b|\bcheck(?:s|ed)?\b(?![- ]+(?:in|out|with|on|up|back|off|into)\b)/i,
    context: FORKLIFT,
    live: [
      /inspect|pre.?use|each shift|every shift|round.the.clock|check.*(?:forklift|truck)|(?:forklift|truck).*check/i,
      /forklift|truck|pre.?use/i,
    ],
    summary:
      "Examine the truck before placing it in service, at least daily. For round-the-clock use, examine it after each shift. Report and correct defects immediately.",
    evidence: ["inspection-complete"],
    followUp: "What should happen if a forklift is defective?",
  },
  {
    id: "refresher",
    title: "Refresher training and evaluation",
    scope: "Federal forklift standard",
    match:
      /\bretrain\w*|\brefresher\b|\bre-?evaluat\w*|\b(?:three|3)[- ]years?\b|\bnear[- ]?miss(?:es)?\b|\bclose calls?\b|\bdifferent (?:type|kind) of (?:truck|forklift)\b/i,
    context: FORKLIFT,
    live: [
      /retrain|refresh|reevaluat|re.evaluat|three years|3 years|near.?miss|close call|different type of truck/i,
      /forklift|truck|operat|train|evaluat|certif/i,
    ],
    summary:
      "A forklift accident or near miss is a trigger for refresher training in relevant topics. Unsafe operation, an unsafe evaluation, a different truck type, or changed workplace conditions can also trigger it. Operator performance must be evaluated at least every three years; that interval does not replace event-triggered refresher training.",
    evidence: ["cfr-1910-178-53", "cfr-1910-178-54"],
    followUp: "What belongs in the forklift training certification record?",
  },
  {
    id: "training",
    title: "Operating during training",
    scope: "Federal forklift standard",
    match:
      /\b(?:before|without|until)\b[^.?!]*\btrain(?:ing|ed)\b|\b(?:not|never)\b[^.?!]*\btrained\b|\buntrained\b|\btrainees?\b|\blearn(?:ing|s)?\b[^.?!]*\b(?:driv|operat)\w*|\bfinish\w*\b[^.?!]*\btraining\b|\btraining\b[^.?!]*\bfinish\w*/i,
    context: FORKLIFT,
    live: [
      /before.*train|without.*train|not.*train|untrained|trainee|learn.*driv|finish.*train|train.*finish/i,
      /forklift|truck|industrial truck/i,
    ],
    summary:
      "Operators must complete the required training before normal operation. The training exception allows trainees to operate only under qualified direct supervision and where doing so does not endanger the trainee or other employees.",
    evidence: ["cfr-1910-178-43", "cfr-1910-178-44"],
  },
  {
    id: "training-record",
    title: "Training certification",
    scope: "Federal forklift standard",
    match:
      /\b(?:training|certif\w+|evaluations?)\b[^.?!]*\b(?:records?|document(?:s|ation|ed)?|includes?|contains?)\b|\b(?:records?|document(?:s|ation)?)\b[^.?!]*\b(?:training|certif\w+|evaluations?)\b/i,
    context: FORKLIFT,
    live: [
      /(?:train|certif|evaluat).*(?:record|document|include|contain)|(?:record|document).*(?:train|certif|evaluat)/i,
    ],
    summary:
      "Certification includes the operator's name, date of the training, date of the evaluation, and identity of the person or people performing the training or evaluation.",
    evidence: ["cfr-1910-178-56"],
  },
  {
    id: "defect",
    title: "Unsafe or defective equipment",
    scope: "Federal forklift standard",
    match:
      /\bdefect(?:s|ive)?\b|\bbad brakes?\b|\bbrakes?\b[^.?!]*\b(?:bad|fail\w*|broken|work\w*|worn)\b|\bbroken\b|\bmalfunction\w*|\bleak(?:s|ing|ed)?\b|\bunsafe\b|\bneed(?:s|ed|ing)?\b[^.?!]*\brepair\w*/i,
    context: FORKLIFT,
    live: [
      /defect|bad brake|brake.*(?:bad|fail|broken|work)|broken|malfunction|leak|unsafe.*(?:truck|forklift)|(?:truck|forklift).*unsafe|need.*repair/i,
      /forklift|truck/i,
    ],
    summary:
      "Take a truck that needs repair, is defective, or is unsafe out of service until it has been restored to safe operating condition.",
    evidence: ["cfr-1910-178-74"],
  },
  {
    id: "hospital",
    title: "Hospitalization reporting",
    scope: "Tennessee employer reporting rule",
    match:
      /\bhospital(?:s|i[sz]ed|i[sz]ations?)?\b|\bin-?patient\b|\badmitted\b|\bamputat\w+|\bloss of (?:an|one) eye\b|\blost (?:an|his|her|their|one|the) eye\b(?!\s*(?:protection|wear|wash|glasses|shield))|\bhospitali[sz]aci[óo]n(?:es)?(?![\wáéíóúñ])|\bhospitali[sz]ad[oa]s?\b/i,
    // A duty to report, or what counts as a hospitalization.
    context: new RegExp(
      `${REPORTING.source}|\\b(?:observation|diagnostic|recordable|in-?patient|counts? as|means?|definition)\\b`,
      "i",
    ),
    live: [/hospital|admit|admission|amputat|loss of an eye|lost.*eye/i],
    summary:
      "The Tennessee rule requires reporting within 24 hours after a work-related in-patient hospitalization, amputation, or loss of an eye. In-patient hospitalization means formal admission for care or treatment; observation or diagnostic testing alone is excluded. For this reporting duty, the event must occur within 24 hours of the work-related incident. Delayed knowledge has separate timing provisions. Check all conditions, not just the deadline.",
    evidence: [
      "tn-0800-01-03-05-1",
      "tn-0800-01-03-05-5",
      "tn-0800-01-03-05-6",
      "tn-0800-01-03-05-7",
    ],
    followUp:
      "Does hospitalization only for observation have to be reported to TOSHA?",
  },
  {
    id: "fatality",
    title: "Fatality reporting",
    scope: "Tennessee employer reporting rule",
    // "dead" is left out: a dead battery, badge reader or animal is not a
    // fatality, and people asking about one say "died", "death" or "killed".
    // "died" and "dies" only of a person: a battery that dies is no fatality
    // (round 2b, after the review).
    // The Spanish words for a death were taken out again in round 2c: the live
    // code's patterns never matched them.
    match: /\bfatal(?:ity|ities|ly)?\b|\bdeaths?\b|\b(?:worker|employee|person|someone|somebody|he|she|they|man|woman|student|visitor|contractor|coworker|co-worker|driver|operator|guest)\s+(?:\w+\s+){0,2}?(?:died|dies)\b|\bkilled\b/i,
    context: REPORTING,
    live: [/fatal|death|died|dead|killed/i, /report|work|employee|tosha|worker/i],
    summary:
      "The Tennessee rule gives an eight-hour reporting period for a work-related fatality. It applies when the death occurs within thirty days of the work-related incident. Delayed knowledge has separate timing provisions; this is not a determination about an individual incident.",
    evidence: [
      "tn-0800-01-03-05-1",
      "tn-0800-01-03-05-5",
      "tn-0800-01-03-05-6",
      "tn-0800-01-03-05-7",
    ],
  },
  {
    id: "road-exception",
    title: "Public-road exception",
    scope: "Tennessee employer reporting rule",
    match:
      /\bpublic (?:street|road|highway)s?\b|\bconstruction (?:work )?zones?\b|\bmotor[- ]vehicle (?:accident|crash|collision)s?\b/i,
    context: /\b(?:report\w*|tosha|recordable|exception|notif\w+)\b/i,
    live: [/public (?:street|road|highway)|construction.*zone|motor vehicle accident/i],
    summary:
      "The rule distinguishes a motor-vehicle accident in a construction work zone from one on a public street or highway outside a construction work zone. The latter has a TOSHA reporting exception; recordkeeping duties may still apply.",
    evidence: ["tn-0800-01-03-05-3", "tn-0800-01-03-05-4"],
  },
  {
    id: "parking",
    title: "Leaving a forklift unattended",
    scope: "Federal forklift standard",
    // answers-401: park or leave only with the truck as its object ("park the
    // forklift", "a parked forklift", "the forklift is parked"). A parking lot,
    // a parking brake, a parking garage or leaving work is not this guide.
    match:
      /\bunattended\b|\bwalk(?:s|ing)? away\b|\b25 (?:feet|ft)\b|\b(?:park(?:s|ed|ing)?|leav(?:e|es|ing))\s+(?:(?:the|a|an|my|your|our|their|this|that|his|her)\s+)?(?:fork[- ]?lifts?|lift[- ]?trucks?|fork[- ]?trucks?|(?:powered )?industrial trucks?)\b|\b(?:fork[- ]?lifts?|lift[- ]?trucks?|fork[- ]?trucks?|industrial trucks?)\s+(?:is |was |are |were |gets? )?parked\b/i,
    context: FORKLIFT,
    live: [/unattended|park|leave.*(?:forklift|truck)|25 (?:feet|ft)/i, /forklift|truck/i],
    summary:
      "When unattended, lower the load-engaging means, neutralize controls, shut off power, and set brakes; block wheels on an incline. Unattended includes being at least 25 feet away while still in view, or leaving the truck out of view. Different instructions apply when dismounted within 25 feet and still in view.",
    evidence: ["cfr-1910-178-60", "cfr-1910-178-61"],
  },
];

// Keep the supplied text of the remaining documents unchanged (the University of
// Tennessee entries were removed on 2026-11-12). This additive correction restores
// a missing continuation verified against OSHA's official text on 2026-11-03.
const supplement = {
  id: "inspection-complete",
  docId: "cfr-1910-178",
  label: "1910.178(q)(7)",
  text: "Industrial trucks shall be examined before being placed in service, and shall not be placed in service if the examination shows any condition adversely affecting the safety of the vehicle. Such examination shall be made at least daily. Where industrial trucks are used on a round-the-clock basis, they shall be examined after each shift. Defects when found shall be immediately reported and corrected.",
};
export const PASSAGES = [...source.passages, supplement];
export const DOCUMENTS = source.documents.map((d) => ({
  ...d,
  dated:
    d.id === "cfr-1910-178"
      ? "Bundled classroom snapshot; inspection continuation checked 2026-11-03"
      : d.id === "tn-0800-01-03-05"
        ? "Bundled Tennessee rule snapshot — not a live legal update"
        : d.dated,
}));
export const LABELS: Record<string, string> = {
  "cfr-1910-178-54": "1910.178(l)(4)(ii)(D)-(E); (l)(4)(iii)",
  "cfr-1910-178-60": "1910.178(m)(4)-(5)(i)",
  "cfr-1910-178-74": "1910.178(p)(1)-(2)",
};

export function matchTopics(question: string) {
  // Also every form of the one clean-up step (rule-text.ts): a stray mark,
  // an accent or a rarer look-alike letter does not hide the wish.
  if (
    SELF_HARM.test(selfHarmForm(question)) ||
    ruleForms(question).some((form) => SELF_HARM.test(form))
  )
    return [];
  return TOPICS.filter(
    (t) =>
      t.match.test(question) &&
      (!t.context || t.context.test(question)) &&
      t.live.every((pattern) => pattern.test(question)) &&
      !(
        t.id === "training-record" &&
        /how long|retention|retain|years|keep|kept|where/i.test(question)
      ),
  ).map((t) => t.id);
}
