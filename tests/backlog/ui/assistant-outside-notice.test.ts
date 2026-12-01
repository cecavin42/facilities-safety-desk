// Written by Claude (fix-ux-205, Nov 30, 2026). Finding ux-205: the notices that the
// question is sent to Anthropic or Voyage AI sat only in the aside, after the form and
// every answer card in reading order, and the question field's aria-describedby did not
// point to them. A short line now sits under the question help and is described by the field.
// Invented fixtures only (Northfield). Run with: tsx --test <this file>
import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import SafetyAssistant from "../../../src/components/SafetyAssistant";

const sources = [{ id: "northfield-1979", title: "Northfield forklift checklist (1979)", dated: "1979", url: "https://example.org/northfield" }];

function render(props: { aiWriting?: boolean; meaningSearch?: "voyage" | "ollama" }) {
  return renderToStaticMarkup(createElement(SafetyAssistant, { sources, ...props })).replace(/&#x27;|&apos;/g, "'");
}

function describedBy(page: string) {
  const match = page.match(/<textarea[^>]*aria-describedby="([^"]*)"/);
  assert.ok(match, "the question field has aria-describedby");
  return match[1].split(/\s+/);
}

function elementText(page: string, id: string) {
  const match = page.match(new RegExp(`id="${id}"[^>]*>([^<]*)<`));
  return match ? match[1] : undefined;
}

test("[ux-205] with AI writing and Voyage on, the question field is described by a line naming Anthropic and Voyage AI, before the aside", () => {
  const page = render({ aiWriting: true, meaningSearch: "voyage" });
  const ids = describedBy(page);
  const id = ids.find(i => /Anthropic/.test(elementText(page, i) ?? ""));
  assert.ok(id, "an element listed in aria-describedby names Anthropic");
  assert.match(elementText(page, id)!, /Voyage AI/);
  assert.ok(page.indexOf(`id="${id}"`) < page.indexOf("<aside"), "the line comes before the aside");
});

test("[ux-205] with only AI writing on, the line names Anthropic and not Voyage AI", () => {
  const page = render({ aiWriting: true });
  const texts = describedBy(page).map(i => elementText(page, i) ?? "");
  assert.ok(texts.some(t => /sent to Anthropic/.test(t)));
  assert.ok(!texts.some(t => /Voyage/.test(t)));
});

test("[ux-205] with only Voyage search on, the line names Voyage AI and not Anthropic", () => {
  const page = render({ meaningSearch: "voyage" });
  const texts = describedBy(page).map(i => elementText(page, i) ?? "");
  assert.ok(texts.some(t => /sent to Voyage AI/.test(t)));
  assert.ok(!texts.some(t => /Anthropic/.test(t)));
});

test("[ux-205] guard: with nothing sent outside, the field keeps only the help and the counter", () => {
  assert.deepEqual(describedBy(render({})), ["question-help", "question-count"]);
  assert.deepEqual(describedBy(render({ meaningSearch: "ollama" })), ["question-help", "question-count"]);
  assert.doesNotMatch(render({ meaningSearch: "ollama" }), /Voyage AI|Anthropic/);
});

test("[ux-205] guard: the longer notices stay in the aside", () => {
  const page = render({ aiWriting: true, meaningSearch: "voyage" });
  const aside = page.slice(page.indexOf("<aside"));
  assert.match(aside, /Your question and those passages are sent to Anthropic to write the summary\./);
  assert.match(aside, /your question is sent to Voyage AI, an embeddings service\./);
  assert.match(page, /leave out names and personal medical details/);
});
