// slow-path (written by Claude, Nov 30, 2026). A Safety manager sees on the
// assistant page when search by meaning is off for most questions because
// some active passages have no stored vector. Others see the page as before.
// Run with: npx tsx --test <this file>
import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import SafetyAssistant from "../../../src/components/SafetyAssistant";

const render = (props: Record<string, unknown>) =>
  renderToStaticMarkup(createElement(SafetyAssistant, { sources: [], ...props }))
    .replace(/&#x27;|&apos;/g, "'")
    .replace(/&quot;/g, '"');

test("[slow-path] with a gap, the page says how many passages have no stored vector and that keyword search answers alone", () => {
  const page = render({ meaningSearch: "voyage", meaningGap: { missing: 1, total: 931 } });
  assert.match(page, /Search by meaning is off for most questions: 1 of 931 active passages has no stored vector/);
  assert.match(page, /keyword search answers alone/);
  assert.match(page, /Source library/);
});

test("[slow-path] with no passage indexed at all, the page says every question is answered by keyword search", () => {
  const page = render({ meaningGap: { missing: 12, total: 12 } });
  assert.match(page, /none of the 12 active passages has a stored vector/);
  assert.match(page, /every question is answered by keyword search/);
});

test("[slow-path guard] without a gap (or for a person who is not a Safety manager) the page is as before", () => {
  assert.equal(render({ meaningSearch: "voyage" }), render({ meaningSearch: "voyage", meaningGap: undefined }));
  assert.doesNotMatch(render({ meaningSearch: "voyage" }), /stored vector/);
  assert.match(render({ meaningSearch: "voyage" }), /Search by meaning is on\./);
});
