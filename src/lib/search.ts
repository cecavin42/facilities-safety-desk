import data from "@/data/documents.json";

export type SafetyDocument = {
  id: string;
  title: string;
  owner: string;
  dated: string;
  url: string;
  credit: string;
};

export type Passage = {
  id: string;
  docId: string;
  label: string;
  text: string;
};

export const DOCUMENTS = data.documents as SafetyDocument[];
const PASSAGES = data.passages as Passage[];

const STOP = new Set(
  (
    "a an and are as at be been but by can could did do does for from had has have how i if in into is it its me my of on or our should so than that the their them then there these they this to us was we were what when where which who why will with would you your about any after before need needs must shall there here " +
    "ut utk guide procedure document according mention mentions mentioned say says often much many get got getting fast quickly soon long take go going come comes came coming someone somebody coworker coworkers co worker workers employee employees person people okay ok please tell know want am"
  ).split(" "),
);

// Word families the documents use for common questions ("inspected" vs "examined").
// Families whose prefixes would also catch unrelated words ("die" diesel,
// "dead" deadline, "allow" allowance, "disciplin" disciplinary) are listed
// as whole words and matched before the suffix step.
const FAMILY_WORDS = new Map<string, string>(
  (
    [
      ["death", "die dies died dying dead death deaths deadly kill kills killed killing"],
      ["permit", "allow allows allowed allowing permit permits permitted permitting permission permissions permissible"],
      ["retaliat", "retaliate retaliates retaliated retaliating retaliation retaliatory punish punished punishes punishing punishment discipline disciplined"],
      // A drink by name ("a beer at lunch") in the policies' word.
      ["alcohol", "beer beers wine wines liquor alcohol alcoholic"],
      // "Fired" in the documents' words.
      ["terminat", "fired terminate terminates terminated terminating termination terminations"],
    ] as const
  ).flatMap(([family, words]) =>
    words.split(" ").map((w) => [w, family] as [string, string]),
  ),
);

// Synonyms whose prefixes would also catch unrelated words ("hospit"
// hospitality, "check" checkout and checklist, "rid" ridge, "admit"
// admittance, "refresh" refreshments) are listed as whole stems, as they
// are after the suffix step (finding rag-104).
const SYNONYM_STEMS = new Map<string, string>([
  ["rid", "ride"],
  ["ride", "ride"],
  ["rider", "ride"],
  ["riding", "ride"],
  ["ridden", "ride"],
  ["check", "examin"],
  ["checker", "examin"],
  ["checkup", "examin"],
  ["hospit", "hospitaliz"],
  ["hospital", "hospitaliz"],
  ["hospitaliz", "hospitaliz"],
  ["hospitalize", "hospitaliz"],
  ["hospitalis", "hospitaliz"],
  ["hospitalise", "hospitaliz"],
  ["admit", "hospitaliz"],
  ["admitt", "hospitaliz"],
  ["refresh", "refresh"],
  ["refresher", "refresh"],
]);

const SYNONYMS: Record<string, string> = {
  passenger: "ride",
  inspect: "examin",
  retrain: "refresh",
  forklift: "forklift",
  truck: "forklift",
  hurt: "injur",
  injur: "injur",
  confidenti: "confidenti",
  anonym: "confidenti",
  retaliat: "retaliat",
  boss: "supervisor",
  manager: "supervisor",
};

function stem(word: string): string {
  let w = word.toLowerCase();
  const family = FAMILY_WORDS.get(w);
  if (family) return family;
  for (const suf of [
    "ations",
    "ation",
    "ings",
    "ing",
    "edly",
    "ed",
    "ies",
    "es",
    "s",
    "ly",
    "al",
  ]) {
    if (w.length - suf.length >= 4 && w.endsWith(suf)) {
      w = w.slice(0, -suf.length);
      break;
    }
  }
  const synonym = SYNONYM_STEMS.get(w);
  if (synonym) return synonym;
  for (const [k, v] of Object.entries(SYNONYMS)) if (w.startsWith(k)) return v;
  return w;
}

// The words of a text that the search reads, before stemming.
function words(text: string): string[] {
  return (
    text
      .toLowerCase()
      // "Will I get in trouble?" asks about retaliation; "trouble
      // breathing" does not, so only the phrase joins that family.
      .replace(/\bin(?:to)? trouble\b/g, "in retaliation")
      // A chemical's name ("isopropyl alcohol wipes", "benzyl alcohol",
      // "alcohol 70%", "alcohol prep pads") is not the alcohol of the
      // drinking rules that "beer" and "wine" are joined to. Chemical names
      // before "alcohol" end in -yl in the chemical inventories.
      .replace(
        /\b((?:[a-z0-9]+-)*[a-z]*yl|reagent|rubbing|denatured|dehydrated|sterile|absolute)\s+alcohols?\b/g,
        "$1 chemicalalcohol",
      )
      .replace(
        /\balcohols?(?=,?\s+(?:\d|prep\b|usp\b|denatured\b|reagent\b|pure\b|solution\b|towelettes?\b|wipes?\b|swabs?\b|pads?\b|absolute\b))/g,
        "chemicalalcohol",
      )
      // Coming (back) to work is what the policies call reporting to work:
      // one search word, so "Can I have a beer at lunch and then come back
      // to work?" meets the policy line on reporting to work after drinking.
      // "Return to work" (after leave or an injury) is a subject of its own
      // and stays as it is.
      .replace(
        /\b(?:(?:come|comes|came|coming|go|goes|going|went|get|gets|got|getting)(?:\s+back)?|report|reports|reporting|reported)\s+to\s+work\b/g,
        "reporttowork",
      )
      // "Come back", "go back", "get back": the "back" says nothing of its
      // own, and in a library where "back" is rare it would outweigh every
      // real word of the question.
      .replace(
        /\b(come|comes|came|coming|go|goes|going|went|get|gets|got|getting)\s+back\b/g,
        "$1",
      )
      // A compound written apart is the same word as written together:
      // "lock out" / "lock-out" is "lockout", "fork lift" is "forklift",
      // "e-mail" is "email".
      .replace(/\b(lock|tag)(s|ged|ging|ed|ing)?[\s-]+out\b/g, "$1out")
      .replace(/\bfork[\s-]+lift/g, "forklift")
      .replace(/\be-mail/g, "email")
      .match(/[a-z0-9]+/g) ?? []
  ).filter((t) => t.length > 1 && !STOP.has(t));
}

function tokens(text: string): string[] {
  return words(text).map(stem);
}

// The words of a question that belong to a whole-word family, by family:
// "Can I have a beer?" -> alcohol: [beer].
function familyWordsOf(question: string) {
  const used = new Map<string, Set<string>>();
  for (const w of words(question)) {
    const family = FAMILY_WORDS.get(w);
    if (family) used.set(family, (used.get(family) ?? new Set()).add(w));
  }
  return used;
}

// "How often" / "how fast" / "who" questions want sentences with a frequency, deadline or person in them.
function intentTerms(question: string): string[] {
  const q = question.toLowerCase();
  const words: string[] = [];
  // Whole words only: "everyone", "everything", "everywhere" ask who or what, not how often.
  if (/how often|how frequent|\bevery\b|\bdaily\b/.test(q))
    words.push("daily", "shift", "year", "annual", "month", "least");
  if (
    /how (fast|soon|quick|long)|deadline|within|how many (hours|days)/.test(q)
  )
    words.push("hour", "within", "eight", "twenty");
  if (/\bwho\b|whom/.test(q)) words.push("supervisor", "immediate", "contact");
  if (/\bin(?:to)? trouble\b|punish|retaliat|fired/.test(q))
    words.push("free", "discharg");
  // "Who do I call", "how do I report", "what is the phone number": the
  // answer is in a passage that gives a phone number or an email address.
  const contact =
    /\b(?:phone|telephone|call|contact|email|e-mail|reach)\b|\b(?:how|where|who) (?:do|can|should|would|must) (?:i|we|you|someone|they) (?:report|tell|notify)\b/.test(
      q,
    );
  return [...words.map(stem), ...(contact ? [CONTACT] : [])];
}

// A marker, not a word: set on a passage that holds a phone number or an
// email address. It can never collide with a real word, which has no "#".
const CONTACT = "#contact";
const CONTACT_DETAIL =
  /(?:\(?\b\d{3}\)?[-. ])?\b\d{3}[-.]\d{4}\b|[\w.+-]+@[\w-]+\.[a-z]{2,}/i;

// Reading every active passage word by word is the slow part of a search. A
// passage's text does not change under the same id, so the result is kept
// between questions and checked against the text before it is reused.
const analyzed = new Map<
  string,
  { text: string; tf: Map<string, number>; len: number }
>();
// librarySize: how many passages the current search reads. The store holds
// at least twice that, so a library above 5,000 passages is not read again
// on every question, and old entries still go once it outgrows that.
function analyze(p: Passage, librarySize: number) {
  const hit = analyzed.get(p.id);
  if (hit && hit.text === p.text) return hit;
  const words = tokens(p.text);
  const tf = new Map<string, number>();
  for (const w of words) tf.set(w, (tf.get(w) || 0) + 1);
  if (CONTACT_DETAIL.test(p.text)) tf.set(CONTACT, 1);
  const entry = { text: p.text, tf, len: words.length };
  if (analyzed.size >= Math.max(5000, 2 * librarySize)) analyzed.clear();
  analyzed.set(p.id, entry);
  return entry;
}

const HEADER =
  /Effective Date|Version \d|Revision Date|Procedure AD-|Page \d+ of/i;

const MIN_SCORE = 3;

// Passages ranked by how close their meaning is to the question's, closest
// first (made in assistant/semantic.ts from embeddings).
export type SemanticRanking = { model: string; ids: string[] };

// Reciprocal rank fusion: a passage scores 1 / (RRF_K + its place) in each
// list it is on, and the scores are added. Only places count, never the two
// lists' own scores, which are on different scales. 60 is the usual constant;
// on the test questions 20 gave the same passages.
const RRF_K = 60;
// How many of the passages closest in meaning take part: as many as the model
// is sent. Measured with three local embedding models on 59 questions, 6 to 8
// found the most answers; 12 and 16 found fewer, and 4 fewer.
const SEMANTIC_DEPTH = 8;

// True when at least one word of the question occurs somewhere in the
// passages. A greeting, or a question about something the collection has no
// word for, is not worth an embedding call or a model call.
export function sharesAWord(question: string, passages: Passage[]): boolean {
  const terms = new Set(tokens(question));
  if (!terms.size) return false;
  return passages.some((p) => {
    for (const word of analyze(p, passages.length).tf.keys())
      if (terms.has(word)) return true;
    return false;
  });
}

export function retrieveCandidates(
  question: string,
  limit = 8,
  passages: Passage[] = PASSAGES,
  minCoverage = 0,
  // Hybrid search: the keyword ranking below is fused with this ranking by
  // meaning. Left out, the result is the keyword ranking alone.
  semantic?: SemanticRanking,
  // false: passages found only by meaning are added when the keyword match
  // found something, and never on their own. Whether there is anything to
  // show stays a keyword decision, because closeness of meaning cannot tell
  // "about the same subject" from "answers the question".
  // true: they are returned on their own too. For a caller that has another
  // judge of relevance (the model that writes the answer).
  semanticAlone = false,
  // true: a question word that occurs in no passage (a typo such as "offce",
  // a word the documents never use) is left out of the coverage share, so it
  // cannot outweigh the words that do occur. Only while at most half of the
  // question's words are unknown: a question made mostly of words the library
  // never uses is about something it does not cover. For a caller whose
  // model judges relevance; the page keeps the strict rule.
  ignoreUnknownWords = false,
): Passage[] {
  const terms = [...new Set(tokens(question))];
  const intent = intentTerms(question);
  const entries = passages.map((p) => {
    const { tf, len } = analyze(p, passages.length);
    return { p, tf, len };
  });
  const average =
    entries.reduce((n, x) => n + x.len, 0) / Math.max(1, entries.length);
  const frequency = new Map<string, number>();
  for (const x of entries)
    for (const word of x.tf.keys())
      frequency.set(word, (frequency.get(word) || 0) + 1);
  // A word of a whole-word family keeps the weight of the word the question
  // used: "beer" is in 10 passages of the real library, its family "alcohol"
  // in more than 100. Weighed as the family, "Can I have a beer at lunch?"
  // lost every alcohol passage to the rarer word "lunch". So a family counts
  // as rare as the question's own word (with or without a plural s) is.
  const asked = new Map<string, number>();
  for (const [family, used] of familyWordsOf(question)) {
    const forms = [...used].flatMap((w) => [w, w.replace(/s$/, ""), `${w}s`]);
    const literal = new RegExp(`\\b(?:${[...new Set(forms)].join("|")})\\b`, "i");
    asked.set(family, entries.filter((x) => literal.test(x.p.text)).length);
  }
  const df = (t: string) => asked.get(t) ?? frequency.get(t) ?? 0;
  const rank = (words: string[], x: (typeof entries)[number]) =>
    words.reduce((sum, t) => {
      const f = x.tf.get(t) || 0;
      const n = df(t);
      const weight = Math.log(1 + (entries.length - n + 0.5) / (n + 0.5));
      return (
        sum +
        (f
          ? (weight * (f * 2.2)) /
            (f + 1.2 * (0.25 + (0.75 * x.len) / Math.max(1, average)))
          : 0)
      );
    }, 0);
  const weight = (t: string) =>
    Math.log(1 + (entries.length - df(t) + 0.5) / (df(t) + 0.5));
  const unknown = terms.filter((t) => !frequency.has(t)).length;
  const skipUnknown =
    ignoreUnknownWords && unknown * 2 <= terms.length;
  const total = terms
    .filter((t) => !skipUnknown || frequency.has(t))
    .reduce((n, t) => n + weight(t), 0);
  const bareHeader = (p: Passage) =>
    p.text.length < 300 && HEADER.test(p.text.slice(0, 70));
  const keyword = entries
    .map((x) => ({
      x,
      score: rank(terms, x) + 0.5 * rank(intent, x),
      coverage: total
        ? terms.filter((t) => x.tf.has(t)).reduce((n, t) => n + weight(t), 0) /
          total
        : 0,
    }))
    .filter(
      (r) =>
        r.coverage >= minCoverage &&
        r.score >=
          (entries.length < 10
            ? Math.log1p(entries.length) * 0.4
            : MIN_SCORE) &&
        !bareHeader(r.x.p),
    )
    .sort((a, b) => b.score - a.score)
    .map((r) => r.x.p);
  if (!semantic || (!keyword.length && !semanticAlone))
    return keyword.slice(0, limit);

  const byId = new Map(passages.map((p) => [p.id, p]));
  const close = semantic.ids
    .map((id) => byId.get(id))
    .filter((p): p is Passage => Boolean(p) && !bareHeader(p!))
    .slice(0, SEMANTIC_DEPTH);
  const fused = new Map<Passage, number>();
  keyword.forEach((p, i) => fused.set(p, 1 / (RRF_K + i + 1)));
  close.forEach((p, i) =>
    fused.set(p, (fused.get(p) ?? 0) + 1 / (RRF_K + i + 1)),
  );
  // Equal scores keep this order: the keyword list first, then the passages
  // found only by meaning.
  const order = [...fused.keys()];
  const place = new Map(order.map((p, i) => [p, i]));
  return order
    .sort(
      (a, b) =>
        fused.get(b)! - fused.get(a)! || place.get(a)! - place.get(b)!,
    )
    .slice(0, limit);
}
