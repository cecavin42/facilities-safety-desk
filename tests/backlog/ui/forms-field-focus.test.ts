// Written by Claude (big run task fix-ux-314, Nov 30, 2026). Finding ux-314, backlog row page-01.
// The report form's own field class had outline-none plus a 20% teal box-shadow
// ring as its only focus mark besides the border. With Tailwind 4, outline-none
// removes the outline completely, and a box-shadow is dropped in Windows
// forced-colors (high contrast) mode, so there a focused field showed nothing.
// The fields now draw a solid 2px teal outline with an offset on focus, the
// same strength as the form's buttons. WCAG 2.4.7 (focus visible).
// The form is drawn on the server with invented fixtures; no browser needed.
import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import IncidentReportForm from "../../../src/components/IncidentReportForm";

const html = renderToStaticMarkup(
  createElement(IncidentReportForm, {
    ready: true,
    draftKey: "northfield-test-draft-1979",
    onSave: async () => "NF-1979-0001",
    storageDescription: "Northfield test records (call 555-0142)",
  }),
);

// Class lists of every text field, select and text area in the form.
const fieldClasses = [...html.matchAll(/<(input|select|textarea)\b[^>]*?class="([^"]*)"/g)]
  .filter(([tag]) => !/type="(?:checkbox|radio|hidden|file)"/.test(tag))
  .map((m) => m[2].split(/\s+/));
const buttonClasses = [...html.matchAll(/<button\b[^>]*?class="([^"]*)"/g)].map((m) => m[1].split(/\s+/));

test("[page-01] the form has fields to check (fixture renders)", () => {
  assert.ok(html.includes("Northfield test records"), "the fixture text is not drawn");
  assert.ok(fieldClasses.length >= 3, `only ${fieldClasses.length} fields found`);
});

test("[page-01] every report field draws a solid 2px outline when focused", () => {
  for (const classes of fieldClasses) {
    assert.ok(!classes.includes("outline-none"), `outline-none removes the outline: ${classes.join(" ")}`);
    assert.ok(
      classes.some((c) => /^focus(?:-visible)?:outline-2$/.test(c)),
      `no 2px focus outline: ${classes.join(" ")}`,
    );
    assert.ok(
      classes.some((c) => /^focus(?:-visible)?:outline-teal-700$/.test(c)),
      `the focus outline is not solid teal-700: ${classes.join(" ")}`,
    );
  }
});

test("[page-01] no field relies on a faint see-through ring for focus", () => {
  for (const classes of fieldClasses) {
    const faint = classes.filter((c) => /^focus(?:-visible)?:ring-[a-z]+-\d+\/\d+$/.test(c));
    assert.deepEqual(faint, []);
  }
});

test("[page-01] guard: the border still turns teal and invalid fields stay red", () => {
  for (const classes of fieldClasses) {
    assert.ok(classes.includes("focus:border-teal-700"), classes.join(" "));
    assert.ok(classes.includes("aria-invalid:border-red-600"), classes.join(" "));
  }
});

test("[page-01] guard: the buttons keep their solid focus ring", () => {
  const withRing = buttonClasses.filter(
    (c) => c.includes("focus-visible:ring-2") && c.includes("focus-visible:ring-teal-700"),
  );
  assert.ok(withRing.length >= 1, "no button with the solid focus ring");
});
