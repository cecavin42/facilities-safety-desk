// slow-path (written by Claude, Nov 30, 2026). A Safety manager sees on the
// assistant page when search by meaning is held back for nearly every
// question because some active passages are not indexed for it. Others see
// the page as before. Run with: npx tsx --test <this file>
import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import SafetyAssistant from "../../../src/components/SafetyAssistant";

const render = (props: Record<string, unknown>) =>
  renderToStaticMarkup(createElement(SafetyAssistant, { sources: [], ...props }))
    .replace(/&#x27;|&apos;/g, "'")
    .replace(/&quot;/g, '"');

test("[slow-path] with a gap, the page says how many passages are not indexed and that nearly every question then finds its passages by keyword search only", () => {
  const one = render({ meaningSearch: "voyage", meaningGap: { missing: 1, total: 931 } });
  assert.match(one, /For Safety managers: search by meaning is held back\. 1 of 931 active passages is not indexed for it/);
  // One missing passage is enough for nearly every question (each question
  // searches every uploaded passage), so the line says the scale.
  assert.match(one, /until all are indexed, nearly every question finds its passages by keyword search only/);
  // The reasons, including a passage whose text changed since it was indexed.
  assert.match(one, /not indexed yet, refused by the embeddings service, or its text changed since it was indexed/);
  // "finds its passages": AI writing, when on, still writes the answer.
  assert.doesNotMatch(one, /answered by keyword search/);
  // The Source library page (in the menu), not the side panel of the same
  // name on the assistant page, which never marks indexing.
  assert.match(one, /The Source library page usually marks the documents concerned\./);
  const three = render({ meaningSearch: "voyage", meaningGap: { missing: 3, total: 931 } });
  assert.match(three, /3 of 931 active passages are not indexed for it/);
});

test("[slow-path] the manager line does not contradict the line above it or claim more than it knows", () => {
  const page = render({ meaningSearch: "voyage", meaningGap: { missing: 1, total: 931 } });
  // "Search by meaning is on." stays true: it is on, and some passages are
  // not indexed. The line no longer says it is "off for most questions", and
  // it does not promise what the Source library shows.
  assert.match(page, /Search by meaning is on\./);
  assert.doesNotMatch(page, /off for most questions/);
  assert.doesNotMatch(page, /Source library marks/);
});

test("[slow-path] with no passage indexed at all, the page says every question finds its passages by keyword search only", () => {
  const page = render({ meaningGap: { missing: 12, total: 12 } });
  assert.match(page, /search by meaning is set up, but no active passage is indexed for it yet/);
  assert.match(page, /every question finds its passages by keyword search only/);
});

test("[slow-path guard] without a gap (or for a person who is not a Safety manager) the page is as before", () => {
  assert.equal(render({ meaningSearch: "voyage" }), render({ meaningSearch: "voyage", meaningGap: undefined }));
  assert.doesNotMatch(render({ meaningSearch: "voyage" }), /not indexed|Safety managers:/);
  assert.match(render({ meaningSearch: "voyage" }), /Search by meaning is on\./);
});
