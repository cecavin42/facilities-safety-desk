// Finding ux-313: a field showed either its error or its hint, never both, and
// aria-describedby pointed to only one of them. On the description field the
// hint holds the privacy rule ("without injured-person names or medical
// details") and the live character count, so both went missing, on screen and
// for a screen reader, exactly while the person rewrites a too-short
// description. Written by Claude (fix-ux-313, Nov 30, 2026). Invented
// fixtures only (Northfield, 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { createElement, type AriaAttributes, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Field } from "../../../src/components/IncidentReportForm";

const HINT =
  "Describe the event without injured-person names or medical details. 20–2,000 characters; 5 entered.";
const ERROR = "Description must be 20 to 2,000 characters (it is 5)";

function render(props: { hint?: string; error?: string }) {
  return renderToStaticMarkup(
    createElement(
      Field,
      // children go in as the third argument (lint rule react/no-children-prop)
      { name: "description", required: true, ...props } as Parameters<typeof Field>[0],
      createElement("textarea", { id: "f-description", defaultValue: "short" }) as ReactElement<AriaAttributes>,
    ),
  );
}

function describedBy(html: string) {
  const m = html.match(/<textarea[^>]*aria-describedby="([^"]*)"/);
  return m ? m[1].split(/\s+/).filter(Boolean) : [];
}

test("[ux-313] with an error showing, the description keeps its privacy hint and count", () => {
  const html = render({ hint: HINT, error: ERROR });
  assert.ok(html.includes(ERROR), "the error is not shown");
  assert.ok(html.includes("without injured-person names or medical details"), "the privacy rule is hidden by the error");
  assert.ok(html.includes("5 entered."), "the character count is hidden by the error");
  const ids = describedBy(html);
  assert.ok(ids.includes("e-description"), "aria-describedby does not name the error");
  assert.ok(ids.includes("h-description"), "aria-describedby does not name the hint");
  assert.ok(html.includes('id="e-description"') && html.includes('id="h-description"'), "an id named in aria-describedby is missing");
});

test("[ux-313 guard] the error is read first, then the hint", () => {
  assert.deepEqual(describedBy(render({ hint: HINT, error: ERROR })), ["e-description", "h-description"]);
});

test("[ux-313 guard] without an error the field shows only its hint, as before", () => {
  const html = render({ hint: "Northfield site, call 555-0142; in service since 1979." });
  assert.deepEqual(describedBy(html), ["h-description"]);
  assert.ok(!html.includes('id="e-description"'));
  assert.ok(html.includes('aria-invalid="false"'));
});

test("[ux-313 guard] a field with an error and no hint names only the error", () => {
  const html = render({ error: ERROR });
  assert.deepEqual(describedBy(html), ["e-description"]);
  assert.ok(!html.includes('id="h-description"'));
  assert.ok(html.includes('aria-invalid="true"'));
});

test("[ux-313 guard] a field with neither has no aria-describedby", () => {
  assert.deepEqual(describedBy(render({})), []);
});
