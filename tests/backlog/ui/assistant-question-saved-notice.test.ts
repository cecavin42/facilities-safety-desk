// Written by Claude (big run, fix-ux-207, Nov 30, 2026). Finding ux-207, backlog row priv-04.
// The ask route stores each question word for word with the asker's account id
// (src/app/api/ask/route.ts), and scopedData gives administrators the wording of
// every question, but not who asked (src/lib/authorized-data.ts). The privacy
// note on the assistant page must say that, not only "existing statistics".
// Fixtures are invented (Northfield, 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import SafetyAssistant from "../../../src/components/SafetyAssistant";

const sources = [
  { id: "northfield-forklift", title: "Northfield forklift rules (call 555-0142)", url: "https://example.test/northfield", dated: "Issued 1979" },
];

function render(props: Record<string, unknown> = {}) {
  return renderToStaticMarkup(createElement(SafetyAssistant, { sources, ...props } as never))
    .replace(/&#x27;|&apos;/g, "'");
}

function privacyNote(page: string) {
  const match = page.match(/<p[^>]*>Each question is checked on its own\.[^<]*<\/p>/);
  assert.ok(match, "the privacy note under the Source library is on the page");
  return match[0];
}

test("[ux-207] the note says the question is saved with the person's account", () => {
  assert.match(privacyNote(render()), /question is saved with your account/i);
});

test("[ux-207] the note says Safety managers see the wording of the questions, but not the name", () => {
  const note = privacyNote(render());
  assert.match(note, /Safety managers see the wording of every question/);
  assert.match(note, /without your name/);
});

test("[ux-207] the note no longer says only 'existing statistics'", () => {
  assert.doesNotMatch(render(), /existing statistics/);
});

test("[ux-207 guard] the rest of the note and the other notes stay the same", () => {
  const plain = render();
  const note = privacyNote(plain);
  assert.match(note, /Responses stay on this page\./);
  assert.match(note, /clearing this view does not delete those records\./i);
  assert.match(plain, /Source library · 1 documents/);
  assert.match(plain, /Northfield forklift rules/);
  assert.doesNotMatch(plain, /AI writing is on/);
  assert.doesNotMatch(plain, /Search by meaning is on/);
  const full = render({ aiWriting: true, meaningSearch: "voyage" });
  assert.match(full, /Your question and those passages are sent to Anthropic to write the summary\./);
  assert.match(full, /your question is sent to Voyage AI, an embeddings service\./);
});
