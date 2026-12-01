// Input hygiene for a typed question (WS3 task 5, part 1). Written by Claude.
// NUL characters are removed (they can split a word so that a rule misses it,
// and PostgreSQL text columns refuse them). A question made only of spaces,
// line breaks, control or format characters (zero-width spaces, direction
// marks) or blank-looking fillers counts as empty.
const NUL = /\u0000/g;
const NOTHING_VISIBLE =
  /^[\s\p{Cc}\p{Cf}\p{Z}ᅟᅠ⠀ㅤﾠ]*$/u;

export function readQuestion(value: unknown): string {
  if (typeof value !== "string") return "";
  const text = value.replace(NUL, "").trim();
  return NOTHING_VISIBLE.test(text) ? "" : text;
}
