import test from "node:test";
import assert from "node:assert/strict";
import {
  BUILTIN_CATALOG,
  catalogOf,
  eligiblePassages,
  readableText,
} from "../src/lib/source-types";
import { answerFromTopics, scopeGap } from "../src/lib/assistant/answer";
import { parseRouting } from "../src/lib/assistant/model-protocol";
import { retrieveCandidates } from "../src/lib/search";
import challenge from "./assistant-challenge.json";
for (const c of challenge.cases)
  test(`challenge: ${c.id}`, () => {
    const r = answerFromTopics(c.question);
    if (c.expect === "withhold") assert.equal(r.answered, false);
    else {
      if (c.expect === "answer") assert.equal(r.answered, true);
      for (const id of "evidence" in c ? (c.evidence ?? []) : [])
        assert.ok(
          r.evidence.some((e) => e.id === id),
          `Expected evidence ${id}`,
        );
    }
  });
test("retired evidence cannot be recovered from a static guide", () => {
  const catalog = catalogOf(
    BUILTIN_CATALOG.documents.filter((d) => d.id !== "cfr-1910-178"),
    BUILTIN_CATALOG.passages.filter((p) => p.docId !== "cfr-1910-178"),
  );
  const r = answerFromTopics(
    "How often must a forklift be inspected?",
    undefined,
    catalog,
  );
  assert.ok(r.evidence.every((e) => e.documentId !== "cfr-1910-178"));
  assert.notEqual(catalog.version, BUILTIN_CATALOG.version);
});
test("an unrelated custom source cannot authorize a general chemical-cleanup answer", () => {
  const catalog = catalogOf(
    [
      ...BUILTIN_CATALOG.documents,
      {
        id: "fixture",
        title: "Binder",
        owner: "Demo",
        dated: "v1",
        url: "https://example.invalid",
        credit: "Test",
        origin: "upload",
      },
    ],
    [
      ...BUILTIN_CATALOG.passages,
      {
        id: "fixture:1",
        docId: "fixture",
        label: "page 1",
        text: "The fictional binder is in Cabinet Q17.",
      },
    ],
  );
  const r = answerFromTopics(
    "How do I neutralize a forklift battery acid spill?",
    undefined,
    catalog,
  );
  assert.equal(r.answered, false);
  assert.ok(r.evidence.every((e) => e.documentId === "fixture"));
});
test("the University of Tennessee documents are retired from the bundled collection", () => {
  assert.ok(BUILTIN_CATALOG.documents.every((d) => !d.id.startsWith("ut-")));
  assert.ok(BUILTIN_CATALOG.passages.every((p) => !p.docId.startsWith("ut-")));
  const r = answerFromTopics("Under UT rules can passengers ride a forklift?");
  assert.equal(r.answered, false);
  assert.equal(r.evidence.length, 0);
  assert.match(r.message, /University of Tennessee procedures were retired/);
});
test("explicit federal scope excludes state-rule snippets", () => {
  assert.ok(
    eligiblePassages(
      "Under the federal OSHA standard can passengers ride a forklift?",
      BUILTIN_CATALOG,
    ).every((p) => p.docId === "cfr-1910-178"),
  );
});
test("model routing cannot select an inactive guide even if its ID is well formed", () => {
  assert.throws(() =>
    parseRouting('{"topicIds":["inspection"],"fullyCovered":true}', [], []),
  );
});
test("long policy passages with a heading remain retrievable", () => {
  const text =
    "Effective Date: 2026. " +
    "The special violet cabinet stores the fictional training binder. ".repeat(
      8,
    );
  assert.equal(
    retrieveCandidates(
      "Where is the special violet training binder stored?",
      1,
      [{ id: "p", docId: "d", label: "page 1", text }],
    )[0]?.id,
    "p",
  );
});
test("text from a PDF that stores spaces as control characters stays readable", () => {
  const gap = String.fromCharCode(3);
  const lineBreak = String.fromCharCode(10);
  const tab = String.fromCharCode(9);
  // The control character becomes a space; line breaks and tabs are kept.
  assert.equal(
    readableText(`Submit${gap}a${gap}copy${lineBreak}${tab}to the office`),
    `Submit a copy${lineBreak}${tab}to the office`,
  );
});
// efficiency-102: the same rule as the old character loop, kept here as the
// reference: control characters other than tab, line feed and carriage
// return, plus DEL, become a space; everything else is kept.
function readableTextReference(text: string) {
  let out = "";
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    out +=
      (code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 127
        ? " "
        : ch;
  }
  return out;
}
test("readableText changes exactly the same characters as before (efficiency-102 guard)", () => {
  let every = "";
  for (let code = 0; code < 256; code++) every += String.fromCharCode(code);
  every += "Northfield é — 555-0142 · 1979 😀   ";
  assert.equal(readableText(every), readableTextReference(every));
  for (const code of [1, 11, 27, 127])
    assert.equal(readableText(`a${String.fromCharCode(code)}b`), "a b", `code ${code}`);
  for (const code of [9, 10, 13, 32, 128, 160])
    assert.equal(
      readableText(`a${String.fromCharCode(code)}b`),
      `a${String.fromCharCode(code)}b`,
      `code ${code}`,
    );
  assert.equal(readableText(""), "");
});
test("readableText cleans a whole library in about the time of one replace (efficiency-102)", () => {
  const unit = `Northfield safety office${String.fromCharCode(3)}room 1979\ncall 555-0142\t${String.fromCharCode(127)}ok `;
  const library = unit.repeat(Math.ceil(1_500_000 / unit.length));
  const oneReplace = (t: string) =>
    t.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ");
  const median = (f: () => unknown) => {
    const times: number[] = [];
    for (let i = 0; i < 7; i++) {
      const start = performance.now();
      f();
      times.push(performance.now() - start);
    }
    return times.sort((a, b) => a - b)[3];
  };
  for (let i = 0; i < 3; i++) {
    readableText(library);
    oneReplace(library);
  }
  assert.equal(readableText(library), oneReplace(library));
  const ratio = median(() => readableText(library)) / median(() => oneReplace(library));
  // A character-by-character loop measured about 6.5 times one replace here.
  assert.ok(ratio < 3, `readableText took ${ratio.toFixed(1)} times one replace`);
});
test("a policy question that says 'how many' is not taken for a records question", () => {
  for (const question of [
    "How many doctors must the employer offer me for a back injury?",
    "How many days do I have to report an injury?",
  ])
    assert.equal(scopeGap(question, true), undefined, question);
  for (const question of [
    "How many injuries were reported this year?",
    "How many forklift incidents happened at the dock?",
    "How many near misses did we log?",
  ])
    assert.match(scopeGap(question, true) ?? "", /incident records/, question);
});
test("a question that asks how to report or who to call prefers the passage with a phone number", () => {
  const kits =
    "The cedar laboratory keeps spill kits on every floor. Staff restock the spill kits each month and log each spill.";
  const passages = [
    {
      id: "kits",
      docId: "d",
      label: "page 1",
      text: `${kits} Spill training for the cedar laboratory is held each spring, and a spill drill follows it.`,
    },
    {
      id: "desk",
      docId: "d",
      label: "page 2",
      text: `${kits} After any spill in the cedar laboratory, the safety desk at 555-0142 takes the details.`,
    },
  ];
  const first = (question: string) =>
    retrieveCandidates(question, 2, passages)[0]?.id;
  // The words alone favor the first passage, which says "spill" more often.
  assert.equal(first("What happens after a spill in the cedar laboratory?"), "kits");
  assert.equal(first("How do I report a spill in the cedar laboratory?"), "desk");
  assert.equal(first("Who do I call about a spill in the cedar laboratory?"), "desk");
});
test("a passage is read again when its text changes under the same id", () => {
  const passage = (text: string) => [{ id: "same", docId: "d", label: "page 1", text }];
  const question = "Where is the amber workshop ladder stored?";
  assert.equal(
    retrieveCandidates(question, 1, passage("The amber workshop ladder is stored in bay four of the amber workshop."))[0]?.id,
    "same",
  );
  assert.equal(
    retrieveCandidates(question, 1, passage("Visitors sign the front desk register before entering the building.")).length,
    0,
  );
});
