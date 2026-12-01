// Written by Claude (big run task fix-ux-804, Nov 30, 2026). Finding ux-804, backlog row page-05.
// WCAG 1.4.3 (contrast, AA): the small notes under the Source library on the
// assistant page say what leaves the PC (questions and passages to Anthropic,
// the question to Voyage AI). They sit on the page background, not on a white
// card, and were 12px text-slate-500 there: about 4.44 to 1, under 4.5.
// Rendered to markup and read from the style sheet: no browser.
// Run with: node node_modules/tsx/dist/cli.mjs --test tests/backlog/ui/assistant-notes-contrast.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import SafetyAssistant from "../../../src/components/SafetyAssistant";
import { PAGE, colourIn, declared, ratio } from "../quality-pages-css";

// Tailwind v4 text colours (oklch values from the Tailwind palette, as sRGB hex).
const TAILWIND: Record<string, string> = {
  "slate-500": "#62748e",
  "slate-600": "#45556c",
  "slate-700": "#314158",
  "slate-800": "#1d293d",
  "slate-900": "#0f172b",
};

// Invented fixture source (Northfield, 1979).
const sources = [{ id: "northfield-1979", title: "Northfield yard handbook", url: "https://example.org/northfield-1979.pdf", dated: "Revised 1979" }];

const render = (props: Record<string, unknown>) =>
  renderToStaticMarkup(createElement(SafetyAssistant, { sources, ...props } as never))
    .replace(/&#x27;|&apos;/g, "'");

// The notes are the paragraphs in the aside with px-1 and leading-6 (outside the white card).
const notes = (html: string) =>
  [...html.matchAll(/<p class="([^"]*\bpx-1\b[^"]*\bleading-6\b[^"]*)">([\s\S]*?)<\/p>/g)].map((m) => ({ cls: m[1], text: m[2] }));

const textColour = (cls: string) => {
  const name = cls.match(/\btext-(slate-\d{3})\b/)?.[1];
  assert.ok(name, `note needs a slate text colour: ${cls}`);
  // A rule in product-design.css for the utility class wins over the Tailwind default.
  return colourIn(declared(`.text-${name}`, "color")) ?? TAILWIND[name!];
};

test("[ux-804] the three notes on the page background reach 4.5:1 (AI writing on, search by meaning via Voyage)", () => {
  const found = notes(render({ aiWriting: true, meaningSearch: "voyage" }));
  assert.equal(found.length, 3);
  for (const note of found) {
    const colour = textColour(note.cls);
    assert.ok(colour, `no colour known for ${note.cls}`);
    const r = ratio(colour!, PAGE);
    assert.ok(r >= 4.5, `${colour} on ${PAGE} is ${r.toFixed(2)}:1: ${note.text.slice(0, 40)}`);
  }
});

test("[ux-804] the local search-by-meaning note reaches 4.5:1 too", () => {
  const found = notes(render({ meaningSearch: "ollama" }));
  assert.equal(found.length, 2);
  for (const note of found) assert.ok(ratio(textColour(note.cls)!, PAGE) >= 4.5, note.cls);
});

test("[ux-804 guard] the notes keep their wording: Anthropic and Voyage AI are still named", () => {
  const text = notes(render({ aiWriting: true, meaningSearch: "voyage" })).map((n) => n.text).join(" ");
  assert.match(text, /Your question and those passages are sent to Anthropic to write the summary\./);
  assert.match(text, /your question is sent to Voyage AI, an embeddings service\./);
  assert.match(notes(render({ meaningSearch: "ollama" })).map((n) => n.text).join(" "), /the question does not leave it\./);
});

test("[ux-804 guard] with both switches off only the first note shows, same size and spacing", () => {
  const found = notes(render({}));
  assert.equal(found.length, 1);
  for (const note of notes(render({ aiWriting: true, meaningSearch: "voyage" }))) {
    assert.match(note.cls, /\btext-xs\b/);
    assert.match(note.cls, /\bpx-1\b/);
  }
});

test("[ux-804 guard] the Tailwind table is right: slate-500 is under 4.5:1 on the page, slate-600 is over", () => {
  assert.ok(ratio(TAILWIND["slate-500"], PAGE) < 4.5);
  assert.ok(ratio(TAILWIND["slate-600"], PAGE) >= 4.5);
});
