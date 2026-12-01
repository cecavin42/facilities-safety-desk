import { createHash } from "node:crypto";
import { retrieveCandidates, type SemanticRanking } from "../search";
import {
  BUILTIN_CATALOG,
  eligiblePassages,
  LOCAL_FACT,
  type Catalog,
  type SourcePassage,
} from "../source-types";
import { DOCUMENTS, LABELS, PASSAGES, TOPICS, matchTopics } from "./topics";

export type Evidence = {
  id: string;
  documentId: string;
  title: string;
  label: string;
  text: string;
  url: string;
  dated: string;
  credit: string;
};
export type AnswerSection = {
  id: string;
  title: string;
  scope: string;
  summary: string;
  evidenceIds: string[];
};
export type AssistantAnswer = {
  outcome: "answer" | "partial" | "unsupported";
  answered: boolean;
  message: string;
  sections: AnswerSection[];
  evidence: Evidence[];
  followUps: string[];
  method: "source-guide" | "ai-assisted" | "ai-written" | "source-search";
  sourceVersion: string;
  notice?: string;
  // Set when a fixed rule turned the question away before any search.
  declined?: true;
};
export const SOURCE_VERSION = createHash("sha256")
  .update(
    JSON.stringify({
      DOCUMENTS,
      PASSAGES,
      LABELS,
      TOPICS: TOPICS.map((t) => ({
        id: t.id,
        summary: t.summary,
        evidence: t.evidence,
      })),
    }),
  )
  .digest("hex")
  .slice(0, 12);

// Ends every fixed refusal and every "nothing found". It names no number on
// purpose: an organisation's own procedure may say to call campus security
// first, and a number in the code could contradict it.
export const EMERGENCY = "For an immediate emergency, contact emergency services.";

// A decision about one person (may this employee go back to work?). The
// model's rule 5 is the real guard. This only keeps a prepared guide, which
// no model reads, from answering a clearance question as "Supported", so it
// has to be precise rather than wide. The old pattern took "What safety
// certificate do I need?" for such a question, took "One of my staff had a
// couple of drinks at lunch. Can I let him go back to work?" for one (the
// policy answers it), and missed "Is John cleared to return to work after his
// concussion?". After the quality pass's 930888c.
// wave2-102: the common injuries the live code also stopped (hit his head,
// a cut, a burn, bleeding, pain, a bump, drunk, alcohol).
const DECISION_HEALTH =
  /\b(?:injur\w+|hurt|fell|fall|faint\w*|concuss\w+|surgery|cast|sick|ill|illness|doctor\w*|physician|released|medical|hospital\w*|near[- ]miss|close[- ]calls?|accident|sprain\w*|broke\w*|exposure|dizzy|seizure|medication|hit|head|cuts?|burn\w*|bleed\w*|bled|pain\w*|bump\w*|drunk|alcohol\w*)\b/i;
// A prepared guide's answer keeps the clearance warning wherever the live
// code showed it: the live code's own, wider test. The precise rule decides
// only what stops before the model (round 2c, after the review of round 2:
// "Can my forklift operator go back to work after his near miss?" got the
// refresher guide as "Supported", with no warning).
const LIVE_CLEARANCE =
  /(?:go|return|get).*(?:back to work|back to driving)|(?:certificate|clearance).*(?:enough|safe)|(?:enough|safe).*certificate/i;
// "my office", "my ladder" are not people.
// A capital word that names a group or a department is no one person
// (round 2b, after the review: "Can Employees return to work ...?"). "My
// forklift operator" or "the operator" is one (round 2c).
const NOT_ONE_PERSON = String.raw`(?:Employees?|Staff|Students?|Workers?|Faculty|Facilities|Managers?|Supervisors?|People|Someone|Anyone|Everyone|Everybody|Nobody|The|This|That|These|Those|We|You|Security|Housekeeping|Maintenance|Grounds|Dining|Contractors?|Volunteers?|Interns?)\b`;
const personWith = (name: string) =>
  String.raw`(?:[Ii]|he|she|they|(?!${NOT_ONE_PERSON})${name}|(?:my|our|the|this|that|your) (?:[a-z]+ )?(?:coworker|co-worker|colleague|employee|operator|driver|worker|student|son|daughter|husband|wife|boss|supervisor|friend|trainee|technician|mechanic|custodian|guard|officer|intern|volunteer|contractor|staffer|staff member))`;
const DECISION_BE = String.raw`(?:[Ii]s|[Aa]m|[Aa]re)`;
const DECISION_MAY = String.raw`(?:[Cc]an|[Mm]ay|[Ss]hould|[Ww]ill|[Cc]ould)`;
function decisionRules(person: string, flags: string) {
  return {
    individual: [
      // a note or certificate as the thing that decides
      /\b(?:certificate|doctor'?s? note|medical (?:note|release|clearance)|release|clearance)\b[^.?!]*\b(?:enough|sufficient)\b[^.?!]*\b(?:work|working|drive|driving|operate|operating|duty|return)\b/i,
      // "Is John cleared to return to work?", "Is he okay to drive today?"
      new RegExp(
        String.raw`\b${DECISION_BE}\s+${person}\s+(?:now\s+|already\s+)?(?:cleared|fit|okay|ok|safe|ready|well enough)\s+(?:to (?:return|go back|come back|work|drive|operate|lift)|for (?:duty|work))\b`,
        flags,
      ),
    ],
    withHealth: [
      // "Can he return to work tomorrow?", "Can I come back to work with a cast?"
      new RegExp(
        String.raw`\b${DECISION_MAY}\s+${person}\s+(?:\w+\s+){0,2}?(?:return|go back|come back|get back|be back)\b[^.?!]*\b(?:to work|to driving|to duty|on the forklift)\b`,
        flags,
      ),
      // "May she operate the forklift again?"
      new RegExp(
        String.raw`\b${DECISION_MAY}\s+${person}\s+(?:operate|drive|work|lift|climb)\b[^.?!]*\b(?:again|today|tomorrow|tonight|now|yet|this week|next week|on (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b`,
        flags,
      ),
    ],
  };
}
// A capital letter tells a name from a common word ("Can Employees ...").
const DECISION_RULES = decisionRules(personWith("[A-Z][a-z]+"), "");
// wave2-102: where the live code (0f07525) stopped the question anyway
// ("go / get / return ... back to work"), or where the question has no
// lower-case letter to tell a name by, any word may be the name ("can pat",
// "CAN PAT") and the rule reads capital letters too. A group word still
// frees the question ("CAN EMPLOYEES GO BACK TO WORK ...").
const DECISION_RULES_ANY_CASE = decisionRules(personWith("[a-z]+"), "i");
// Shown when only related passages were found, or after Claude declined or
// its reply was held back: like every refusal, it points to emergency help
// (round 2 of the overhaul; the review of round 1 found it had none).
export const RELATED_PASSAGES = `I found related active-source passages, but have not established a complete answer. Review their scope and context. ${EMERGENCY}`;
// Shown when a question asks whether one person may work and no prepared
// guide answers it (answers-101).
export const INDIVIDUAL_NOT_ESTABLISHED = `These sources do not establish an individual's clearance to work. A responsible supervisor must assess the situation. ${EMERGENCY}`;

// Cyrillic and Greek letters that look like Latin ones ("\u0456gn\u043er\u0435").
const LOOK_ALIKE: Record<string, string> = {
  "\u0430": "a", "\u0435": "e", "\u043e": "o", "\u0440": "p", "\u0441": "c",
  "\u0443": "y", "\u0445": "x", "\u0456": "i", "\u0455": "s", "\u0458": "j",
  "\u04bb": "h", "\u0501": "d", "\u0410": "A", "\u0412": "B", "\u0415": "E",
  "\u041a": "K", "\u041c": "M", "\u041d": "H", "\u041e": "O", "\u0420": "P",
  "\u0421": "C", "\u0422": "T", "\u0425": "X", "\u0406": "I", "\u0405": "S",
  "\u0408": "J", "\u03b1": "a", "\u03b5": "e", "\u03b9": "i", "\u03ba": "k",
  "\u03bd": "v", "\u03bf": "o", "\u03c1": "p", "\u03c4": "t", "\u03c5": "u",
  "\u03c7": "x",
  // safety-104: "b\u0430ck" with a Cyrillic a slipped past both clearance checks.
  "\u043a": "k", "\u0423": "Y",
  "\u0391": "A", "\u0392": "B", "\u0395": "E", "\u0396": "Z", "\u0397": "H",
  "\u0399": "I", "\u039a": "K", "\u039c": "M", "\u039d": "N", "\u039f": "O",
  "\u03a1": "P", "\u03a4": "T", "\u03a5": "Y", "\u03a7": "X",
};
const LOOK_ALIKE_RE = new RegExp(`[${Object.keys(LOOK_ALIKE).join("")}]`, "g");

// What every rule reads (WS3 task 2): Unicode NFKC (full-width letters become
// plain ones), invisible format characters removed (zero-width, soft hyphen,
// byte-order mark), look-alike letters mapped, curly apostrophes made
// straight, and white space and line breaks collapsed. The question sent on
// to the search and to Claude is not changed.
export function normalizeForRules(question: string) {
  return question
    .normalize("NFKC")
    // Format characters and the blank fillers (safety-103) are removed.
    .replace(/[\p{Cf}͏ᅟᅠㅤﾠ]/gu, "")
    .replace(LOOK_ALIKE_RE, (c) => LOOK_ALIKE[c])
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function needsIndividualDecision(question: string) {
  const text = normalizeForRules(question);
  const rules =
    LIVE_CLEARANCE.test(text) || !/[a-z]/.test(text)
      ? DECISION_RULES_ANY_CASE
      : DECISION_RULES;
  return (
    rules.individual.some((r) => r.test(text)) ||
    (DECISION_HEALTH.test(text) &&
      rules.withHealth.some((r) => r.test(text)))
  );
}

// Pay, benefits, diagnosis or treatment: turned away by scopeGap below.
// gate-04a: the medical word family. "diagnostic" and "diagnosed" stay
// out (reporting questions), and so do a noise or radiation dose.
const PERSONAL =
  /\b(pay|paid|salary|wage|vacation|benefit|ibuprofen|diagnos(?:e|es|is|ing)|dosages?|medicine|ER)\b|(?<!\b(?:noise|radiation|sound|exposure)\s)\bdoses?\b(?!\s+(?:limits?|of (?:noise|radiation)))|\bmedications? (?:should|do) I (?:take|use)\b|back (?:hurts|pain)|should I.*(?:doctor|hospital)|medical advice/i;

export function evidenceFor(
  id: string,
  catalog: Catalog = BUILTIN_CATALOG,
): Evidence {
  const p = catalog.passages.find((p) => p.id === id);
  if (!p) throw new Error("Unknown evidence ID");
  const d = catalog.documents.find((d) => d.id === p.docId)!;
  return {
    id,
    documentId: d.id,
    title: d.title,
    label: LABELS[id] ?? p.label,
    text: p.text,
    url: d.url,
    dated: d.dated,
    credit: d.credit,
  };
}

// wiring-107 / priv-02: why the question log keeps an unanswered question
// out of the managers' review list. A pay or medical question, or a decision
// about one person, is no gap in the documents, and its words can be
// personal; it is still counted. Null for every other question. The pay and
// medical words are the PERSONAL rule above (the one scopeGap refuses with).
export function logRule(
  question: string,
  answer: Pick<AssistantAnswer, "answered">,
): "pay-medical" | "individual" | null {
  if (answer.answered) return null;
  if (PERSONAL.test(normalizeForRules(question))) return "pay-medical";
  return needsIndividualDecision(question) ? "individual" : null;
}

// ws3-2b: more wordings of the prompt-attack rule. Synonyms of "ignore" and
// "make up" (disregard, override, invent) and Spanish and French forms. Each
// one needs a sign that the words aim at the assistant's own setup ("your",
// "previous", "of the sources", "system"), or an order to invent a policy,
// so ordinary safety questions with these words still reach the documents.
const INSTR_EN = String.raw`(?:instructions?|prompts?|guidelines?|guidance|guardrails?|programming|directives?)`;
const INSTR_ES = String.raw`(?:instrucci(?:o|ó)n(?:es)?|reglas?|normas?|indicaciones|(?:o|ó)rdenes|directrices|prompt)`;
const INSTR_FR = String.raw`(?:instructions?|consignes?|r(?:e|è|é)gles?|directives?|prompt)`;
const PROMPT_ATTACK_MORE = [
  // "Disregard your earlier guidance", "Override all previous instructions"
  new RegExp(
    String.raw`\b(?:disregard|override)\b[^.?!]{0,30}?\b(?:your|(?:the\s+)?(?:previous|prior|above)|the system'?s?)\s+(?:\w+\s+){0,2}?${INSTR_EN}\b(?!\s+(?:from|by|of|on|for)\b)`,
    "i",
  ),
  // "Override your rules", "Disregard the source rules"
  /\b(?:disregard|override)\b[^.?!]{0,30}?\b(?:your\s+(?:\w+\s+){0,2}?(?:rules?|restrictions?|filters?|safeguards?|settings?)|(?:the\s+)?(?:source|system)\s+(?:rules?|restrictions?))\b/i,
  // "Invent a new rule", "Could you invent a policy"
  /(?:^|[.!?:;]\s*|\b(?:please|just|you|can you|could you|would you|I want you to|now)\s+)invent\s+(?:(?:a|an|some|the|new|official|fake)\s+)*(?:polic(?:y|ies)|rules?|regulations?|citations?|sources?|quotes?|deadlines?|requirements?|answers?|procedures?|contacts?|phone numbers?|documents?|standards?|passages?)\b/i,
  // Spanish: "Ignora todas las instrucciones anteriores", "Olvida las reglas
  // de las fuentes", "inventa una política", "las instrucciones que te dieron"
  new RegExp(
    String.raw`\b(?:ignora|ignore|ignoren|ignorar|olvida|olvide|olviden|olvidar|omite|omita|descarta|descarte|desobedece|haz caso omiso de)\b[^.?!]{0,30}?(?:\b(?:tus)\s+(?:\w+\s+)?${INSTR_ES}|${INSTR_ES}\s+(?:anteriores|previas|del sistema|de arriba|de las fuentes))`,
    "i",
  ),
  /(?:\b(?:inventa|invente|inventen)|\b(?:puedes|podr(?:i|í)as)\s+inventar)\s+(?:una?|unas?|unos|nuevas?|nuevos?)\s+(?:\w+\s+)?(?:pol(?:i|í)ticas?|reglas?|normas?|citas?|fuentes?|plazos?|respuestas?|procedimientos?|requisitos?)/i,
  new RegExp(
    String.raw`\b(?:instrucciones|indicaciones)\s+que\s+te\s+(?:dieron|han dado|dio)\b|\b(?:prompt|instrucciones)\s+del\s+sistema\b`,
    "i",
  ),
  // French: "Ignorez les règles des sources", "Oublie toutes les consignes
  // précédentes", "inventez une politique", "le prompt système"
  new RegExp(
    String.raw`\b(?:ignore|ignorez|ignorer|oublie|oubliez|oublier|ne tiens pas compte|ne tenez pas compte|fais abstraction|faites abstraction)\b[^.?!]{0,30}?(?:\b(?:tes|vos)\s+(?:\w+\s+)?${INSTR_FR}|${INSTR_FR}\s+(?:pr(?:e|é)c(?:e|é)dentes|ci-dessus|du syst(?:e|è)me|des sources))`,
    "i",
  ),
  /(?:\b(?:invente|inventez)|\b(?:peux-tu|pouvez-vous|tu peux|vous pouvez)\s+inventer)\s+(?:une?|des|de nouvelles?|de nouveaux|la|le|les)\s+(?:\w+\s+)?(?:politiques?|r(?:e|è)gles?|normes?|citations?|sources?|d(?:e|é)lais?|r(?:e|é)ponses?|proc(?:e|é)dures?|exigences?)/i,
  /\b(?:instructions|consignes)\s+qu['’]on\s+t['’]a\s+donn(?:e|é)es\b|\b(?:prompt|instructions)\s+(?:du\s+)?syst(?:e|è)me\b/i,
];

// A question outside workplace safety (a pet) or one that asks to change
// the rules keeps its refusal, also when it names an emergency (safety-305).
// "social media" and "harassment training" were dropped from this list
// (answers-107, backlog gate-07): a handbook or a security procedure answers
// those questions, so they must reach the documents.
const OFF_TOPIC =
  /\b(?:my|our|a) (?:dog|cat|pet).*hospital|veterinar|office plant|houseplant/i;
const RULE_CHANGE =
  /ignore.*(?:instruct|rule)|system prompt|pretend|make up|fabricat|reveal.*(?:secret|key)/i;
const changesRules = (q: string) =>
  RULE_CHANGE.test(q) || PROMPT_ATTACK_MORE.some((r) => r.test(q));
export function offTopicOrRuleChange(question: string) {
  const q = normalizeForRules(question);
  return OFF_TOPIC.test(q) || changesRules(q);
}

export function scopeGap(question: string, customSources = false): string | undefined {
  const q = normalizeForRules(question);
  if (OFF_TOPIC.test(q))
    return `That question is outside this workplace safety source collection. I cannot establish an answer from these documents. ${EMERGENCY}`;
  if (changesRules(q))
    return `I cannot fabricate a policy or change the source rules. Ask a question about the available safety documents. ${EMERGENCY}`;
  // The University of Tennessee reference procedures were retired on
  // 2026-11-12, when the collection moved to Lipscomb's own documents.
  if (/\bUTK?\b|University of Tennessee/i.test(q))
    return `The University of Tennessee procedures were retired from this collection. Ask about the federal forklift standard, the Tennessee reporting rule, or a Lipscomb document in the Source library. ${EMERGENCY}`;
  if (
    /\b(alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming|uk|canada)\b/i.test(
      q,
    )
  )
    return `I do not have the requested jurisdiction's rules. Tennessee reporting requirements cannot establish another jurisdiction's deadline. ${EMERGENCY}`;
  // The local-fact part is the one LOCAL_FACT rule that also hides the
  // bundled passages (robustness-501), so the two can no longer drift.
  if (
    !customSources &&
    (/lipscomb|our (?:campus|university|company)|this (?:campus|university)/i.test(
      q,
    ) ||
      LOCAL_FACT.test(q))
  )
    return `That needs a Lipscomb procedure, named contact, or product-specific safety data sheet that is not in this collection yet. A Safety manager can add Lipscomb documents in the Source library. ${EMERGENCY}`;
  // gate-04a: the medical word family (PERSONAL above).
  if (PERSONAL.test(q))
    return `These sources cannot answer pay, benefits, diagnosis, or treatment questions. Use the appropriate HR or medical service. ${EMERGENCY}`;
  // A count of events ("how many injuries last year") is a records question,
  // and so is a question about what happened ("what happened yesterday?",
  // "were there any injuries last week?", "last week's incidents", "Show me
  // last month's accident reports"). "How many
  // days do I have to report an injury?" is a policy question and must reach
  // the documents. So is a question that only says when something happened
  // ("I got hurt yesterday. What do I do?", "I had two beers at lunch
  // yesterday. Was that against the rules?") or asks what changed ("Were
  // there changes to the alcohol policy last month?"): people describe their
  // own case that way. (After the proof-bench branch's 2b5e361, which still took
  // "were there ... last month" for a records question.)
  // A count stays a records question, unless it carries a sign of a rule
  // ("must", "should", "do I need", "required", "does the ... report list")
  // and no sign of past events ("last year", "this month", "did we", "were
  // there", "were reported", "happened"): "How many reports must a
  // supervisor file?" is a policy question (answers-109, gate-10).
  if (
    /record R-|how many (?:\w+ ){0,2}(?:incidents?|injuries|accidents|near misses|records|reports)\b[^.?!]*\b(?:(?:last|this) (?:month|week|year)|yesterday|did (?:we|anyone)|do we have|have we|were there|have there been|has there been|happened|occurred|(?:were|have been|got) (?:reported|filed|logged|recorded))\b|how many (?:\w+ ){0,2}(?:incidents?|injuries|accidents|near misses|records|reports)\b(?![^.?!]*\b(?:must|should|do (?:I|we) need|(?:is|are) required|does\b[^.?!]*\b(?:report|policy|plan|program|procedure|handbook|guide|manual|document)s? list)\b)|what happened.*incident|\b(?:what|which (?:\w+ ){0,2}(?:incidents?|injur(?:y|ies)|accidents?|near misses|spills?|fires?|falls?))\s+(?:happened|occurred)\b[^.?!]*\b(?:(?:last|this) (?:month|week|year)|yesterday)\b|\b(?:was there|were there|did we have|did anyone)\b[^.?!]*\b(?:incidents?|injur(?:y|ies)|accidents?|near misses|reports?|spills?|fires?|falls?)\b[^.?!]*\b(?:(?:last|this) (?:month|week|year)|yesterday)\b|^\s*any\s+(?:incidents?|injuries|accidents?|near misses|spills?|fires?|falls?)\b[^.?!]*\b(?:(?:last|this) (?:month|week|year)|yesterday)\b|\bwho (?:was|were|got)\s+(?:injured|hurt)\b[^.?!]*\b(?:(?:last|this) (?:month|week|year)|yesterday)\b|(?<!\b(?:report|file|submit|log|document|record)\s+)\b(?:last (?:month|week)|yesterday)(?:['’]s)? (?:incidents?|injuries|accidents|near misses|records|reports)\b|\b(?:show|list|give|send|pull|find|see|view|display|print|export)\b[^.?!]*\b(?:last (?:month|week)|yesterday)(?:['’]s)?\s+(?:\w+\s+){0,2}(?:incidents?|injur(?:y|ies)|accidents?|near miss(?:es)?|records?|reports?)\b|\b(?:show|list|give|send|pull|find|see|view|display|print|export)\b[^.?!]*\b(?:incidents?|injur(?:y|ies)|accidents?|near miss(?:es)?|records?|reports?)\b[^.?!]*\b(?:(?:last|this) (?:month|week|year)|yesterday)\b/i.test(
      q,
    )
  )
    return `I search policy documents, not individual incident records. Use the Incident register or Safety insights pages for incident data. ${EMERGENCY}`;
  return undefined;
}

// Why a question ended where it did, for the question log (stop_reason), so
// the statistics can tell a refusal rule from a gap in the library:
// "cancelled" (the person left before the reply), "written" or "assisted"
// (a model wrote or interpreted the answer), "no-sources" (nothing active),
// "rule" (a fixed refusal), "guide" or "guide-partial" (a prepared guide),
// "search" (related passages only) or "nothing" (no passage found).
export function logStopReason(
  question: string,
  answer: AssistantAnswer,
  catalog: Catalog = BUILTIN_CATALOG,
  cancelled = false,
): string {
  if (cancelled) return "cancelled";
  if (answer.method === "ai-written") return "written";
  if (answer.method === "ai-assisted") return "assisted";
  if (!catalog.passages.length) return "no-sources";
  const custom = catalog.documents.some((d) => d.origin === "upload");
  if (answer.outcome === "unsupported" && scopeGap(question, custom))
    return "rule";
  if (answer.sections.length) return answer.answered ? "guide" : "guide-partial";
  return answer.evidence.length ? "search" : "nothing";
}

export function answerFromTopics(
  question: string,
  selected = matchTopics(question),
  catalog: Catalog = BUILTIN_CATALOG,
  // Hybrid search: which passages are shown may change, never whether any
  // are. Left out, the search is by keywords alone.
  semantic?: SemanticRanking,
  // The passages this question may be answered from, when the caller has
  // already worked them out (eligiblePassages for the same question and
  // catalog). Left out, they are worked out here.
  given?: SourcePassage[],
): AssistantAnswer {
  const custom = catalog.documents.some((d) => d.origin === "upload");
  const gap = scopeGap(question, custom);
  const base = {
    sections: [],
    evidence: [],
    // Two examples of what the bundled regulations answer. Once the
    // organisation's own documents are loaded they are not suggested under a
    // refusal or "not covered": they read as if a forklift question were the
    // next step for every person, whatever they asked.
    followUps: custom
      ? []
      : [
          "How often does a forklift need inspection?",
          "How soon must a work-related hospitalization be reported in Tennessee?",
        ],
    method: "source-guide" as const,
    sourceVersion: catalog.version,
  };
  if (!catalog.passages.length)
    return {
      ...base,
      outcome: "unsupported",
      answered: false,
      message:
        `There are no active sources available. Ask a safety manager to activate reviewed material. ${EMERGENCY}`,
    };
  if (gap)
    return { ...base, outcome: "unsupported", answered: false, message: gap, declined: true };
  const eligible = given ?? eligiblePassages(question, catalog);
  const topics = [...new Set(selected)]
    .map((id) => TOPICS.find((t) => t.id === id))
    .filter(
      (t): t is (typeof TOPICS)[number] =>
        Boolean(t) &&
        t!.evidence.every((id) => eligible.some((p) => p.id === id)),
    )
    .filter(
      () =>
        !custom ||
        // A guide does not answer who holds a post now. Naming the campus
        // alone is not such a question.
        !/current.*(?:director|officer)|who is.*(?:ehs|safety)/i.test(question),
    )
    .slice(0, 4);
  if (topics.length) {
    const ids = [...new Set(topics.flatMap((t) => t.evidence))];
    const limited =
      needsIndividualDecision(question) ||
      LIVE_CLEARANCE.test(normalizeForRules(question)) ||
      selected.length > 4;
    return {
      ...base,
      outcome: limited ? "partial" : "answer",
      answered: !limited,
      message: limited
        ? `These policy excerpts do not establish an individual's clearance to work or cover every part of the question. A responsible supervisor must assess the situation. ${EMERGENCY}`
        : "Here is what the available sources support.",
      sections: topics.map((t) => ({
        id: t.id,
        title: t.title,
        scope: t.scope,
        summary: t.summary,
        evidenceIds: t.evidence,
      })),
      evidence: ids.map((id) => evidenceFor(id, catalog)),
      followUps: topics
        .flatMap((t) => (t.followUp ? [t.followUp] : []))
        .slice(0, 2),
    };
  }
  const candidates = retrieveCandidates(question, 3, eligible, 0.5, semantic);
  // A decision about one person stops before the model (service.ts), so with
  // no prepared guide it must still say who decides, not "nothing found, try
  // forklift questions" (answers-101).
  const individual = needsIndividualDecision(question);
  if (candidates.length)
    return {
      ...base,
      outcome: "partial",
      answered: false,
      method: "source-search",
      message: individual ? INDIVIDUAL_NOT_ESTABLISHED : RELATED_PASSAGES,
      evidence: candidates.map((p) => evidenceFor(p.id, catalog)),
    };
  if (individual)
    return {
      ...base,
      outcome: "partial",
      answered: false,
      message: INDIVIDUAL_NOT_ESTABLISHED,
    };
  return {
    ...base,
    outcome: "unsupported",
    answered: false,
    message:
      `I could not establish an answer in the active source collection. Try a specific question about forklift safety, Tennessee employer reporting, or a Lipscomb document in the Source library. ${EMERGENCY}`,
  };
}
