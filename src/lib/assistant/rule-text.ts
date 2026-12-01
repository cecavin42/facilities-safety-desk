// The one clean-up step in front of every fixed rule: the refusals and the
// return-to-work stop (answer.ts), the emergency rule, the planted-line rule
// and the answer check's permission rule (written-answer.ts), and the
// self-harm rule (topics.ts). Only the copy a rule reads is cleaned: the
// question a person typed, a document line and a model reply are never
// changed.
//
// ruleForms gives the forms a rule tests. A rule fires when it fires on any
// of them, and the first form is the clean-up the rules read before (ruleText,
// unchanged), so a form can only add to what a rule catches and a question
// caught before keeps the same reply.
// 1. ruleText, as before (WS3 task 2, safety-103, safety-104): Unicode NFKC
//    (full-width and mathematical letters become plain ones), invisible format
//    characters and the blank fillers removed (zero-width characters, the
//    soft hyphen, direction marks, the byte-order mark), Cyrillic and Greek
//    look-alike letters mapped, curly apostrophes made straight, white space
//    collapsed.
// 2. The same, also with the combining marks left over after NFKC removed (a
//    stroke laid over a letter, a variation selector, an invisible vowel
//    sign) and the rarer look-alikes and small capitals mapped ("\u0131gnore",
//    "\u026a\u0262\u0274\u1d0f\u0280\u1d07"). An accent joins its letter first, also when it was typed as a
//    mark of its own, and stays: "Olvid\u00e9" and "pr\u00e9tend" are not read as
//    "olvide" and "pretend", however they were typed.
// 3. and 4. Forms 1 and 2 read in the order a right-to-left override shows
//    its letters ("\u202eerongi\u202c" is shown as "ignore").
// Written by Claude (night review of Dec 1, 2026, after safety-401; corrected
// after the independent review: the old form stays first and whole).

// Cyrillic and Greek letters that look like Latin ones (form 1, unchanged).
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
// Rarer look-alikes and small capitals (form 2 only). The Cyrillic "\u0433" is
// read as "r" only inside a word that also holds plain Latin letters
// ("\u0456gno\u0433e"): in a Russian word such as "\u0441\u043d\u0435\u0433" (snow) it would make "...er",
// which the pay rule reads as "ER".
const MORE_LOOK_ALIKE: Record<string, string> = {
  ...LOOK_ALIKE,
  "\u04cf": "l", "\u04c0": "I", "\u051d": "w", "\u051c": "W", "\u051b": "q",
  "\u051a": "Q", "\u0475": "v", "\u0474": "V", "\u04af": "y", "\u04ae": "Y",
  "\u03f2": "c", "\u03f9": "C", "\u03f3": "j", "\u037f": "J",
  "\u0131": "i", "\u0237": "j", "\u0261": "g", "\u0251": "a", "\u0269": "i",
  "\u0585": "o", "\u0555": "O", "\u057d": "u", "\u054d": "U", "\u0578": "n",
  "\u0570": "h", "\u0566": "q", "\u0581": "g",
  "\u1d00": "a", "\u0299": "b", "\u1d04": "c", "\u1d05": "d", "\u1d07": "e",
  "\u0262": "g", "\u029c": "h", "\u026a": "i", "\u1d0a": "j", "\u1d0b": "k",
  "\u029f": "l", "\u1d0d": "m", "\u0274": "n", "\u1d0f": "o", "\u1d18": "p",
  "\u0280": "r", "\ua731": "s", "\u1d1b": "t", "\u1d1c": "u", "\u1d20": "v",
  "\u1d21": "w", "\u028f": "y", "\u1d22": "z",
};
const lettersOf = (table: Record<string, string>) =>
  new RegExp(`[${Object.keys(table).join("")}]`, "g");
const LOOK_ALIKE_RE = lettersOf(LOOK_ALIKE);
const MORE_LOOK_ALIKE_RE = lettersOf(MORE_LOOK_ALIKE);

// Format characters and the blank fillers (safety-103).
const INVISIBLE = /[\p{Cf}\u034f\u115f\u1160\u3164\uffa0]/gu;
// Combining marks: accents, overlays, variation selectors, vowel signs.
const MARK = /\p{M}/gu;

// Inside a right-to-left override, up to its end (U+202C) or the end of the
// line, letters are shown in the reverse of the order they are stored in.
function shownOrder(text: string) {
  return text.replace(
    /\u202e([^\u202c\n]*)(?:\u202c|(?=\n)|$)/g,
    (_, run: string) => [...run].reverse().join(""),
  );
}

// The Cyrillic "\u0433" is read as "r" only inside a word that reads as a Latin
// word: it holds a plain Latin letter and every other letter is a Latin
// look-alike ("\u0456gno\u0433e"). A Russian word, also one typed with a stray Latin
// letter ("\u0441\u043de\u0433"), keeps its "\u0433".
const WORD = /\p{L}+/gu;
const CYRILLIC_GHE = /\u0433/g;
const latinLooking = (word: string) =>
  /[A-Za-z]/.test(word) &&
  [...word].every((c) => /[A-Za-z]/.test(c) || c === "\u0433" || c in MORE_LOOK_ALIKE);
const gheInLatin = (word: string) =>
  latinLooking(word) ? word.replace(CYRILLIC_GHE, "r") : word;

function cleaned(text: string, more: boolean) {
  const table = more ? MORE_LOOK_ALIKE : LOOK_ALIKE;
  // NFKC first, so an accent typed as its own mark joins its letter and
  // reads like the same accent typed the usual way; only the marks left over
  // (a stroke laid over a letter, a variation selector, an invisible vowel
  // sign) are removed in form 2.
  const plain = text.normalize("NFKC").replace(INVISIBLE, "");
  return (more ? plain.replace(MARK, "").replace(WORD, gheInLatin) : plain)
    .replace(more ? MORE_LOOK_ALIKE_RE : LOOK_ALIKE_RE, (c) => table[c])
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

// Form 1: what the rules read before, unchanged.
export function ruleText(text: string) {
  return cleaned(text, false);
}

const VARIANTS = [
  [false, false],
  [false, true],
  [true, false],
  [true, true],
] as const;

// Every form a rule tests, form 1 first.
export function ruleForms(text: string): string[] {
  return [
    ...new Set(
      VARIANTS.map(([shown, more]) => cleaned(shown ? shownOrder(text) : text, more)),
    ),
  ];
}

// The same forms, cleaned line by line so the line breaks stay (for rules
// that read sentence or line starts).
export function ruleFormsByLine(text: string): string[] {
  const lines = text.split("\n");
  return [
    ...new Set(
      VARIANTS.map(([shown, more]) =>
        lines.map((line) => cleaned(shown ? shownOrder(line) : line, more)).join("\n"),
      ),
    ),
  ];
}
