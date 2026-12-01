// Written by Claude (night of Nov 30 to Dec 1, 2026, task assistant-home, second commit).
// WCAG 1.4.3 (contrast, AA): the example text inside the Safety assistant's question
// box (its placeholder) had no colour of its own in product-design.css, so the base
// style's half-transparent text colour was drawn: measured in Edge headless as
// #8f999e on the white form, 2.91 to 1. The other example texts (the two search
// boxes and the sign-in form) already use #61727d. The Safety assistant is now the
// page people land on. Read from the style sheet and the component source: no browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { WHITE, colourIn, declared, ratio, readSrc } from "./quality-pages-css";

const SELECTOR = "#safety-question::placeholder";

test("[home-5] the question box's example text reaches 4.5:1 on the white form", () => {
  const colour = colourIn(declared(SELECTOR, "color"));
  assert.ok(colour, `${SELECTOR} needs a text colour`);
  const r = ratio(colour!, WHITE);
  assert.ok(r >= 4.5, `${colour} on ${WHITE} is ${r.toFixed(2)}:1`);
  assert.equal(declared(SELECTOR, "opacity"), "1", "the colour is drawn at full strength, not see-through");
});

test("[home-5 guard] the question box is still the textarea with that id, with no background of its own, on a white form", () => {
  const page = readSrc("components", "SafetyAssistant.tsx");
  const start = page.indexOf('<textarea ref={input} id="safety-question"');
  assert.ok(start >= 0, "the question box is the textarea with id safety-question");
  const box = page.slice(start, page.indexOf("/>", start));
  assert.match(box, /placeholder="For example: /, "the box still shows an example");
  assert.doesNotMatch(box, /\bbg-/, "the box has no background of its own; the form's white shows through");
  assert.doesNotMatch(box, /placeholder:/, "no utility class sets the example text colour");
  const form = page.slice(page.lastIndexOf("<form", start), start);
  assert.match(form.match(/className="([^"]*)"/)?.[1] ?? "", /\bbg-white\b/, "the form around the box is white");
});

test("[home-5 guard] the other example-text colours stay as they were", () => {
  for (const s of [".global-search input::placeholder", ".filter-search input::placeholder", ".signin-form input::placeholder"]) {
    assert.equal(colourIn(declared(s, "color")), "#61727d", s);
    assert.equal(declared(s, "opacity"), "1", s);
  }
});
