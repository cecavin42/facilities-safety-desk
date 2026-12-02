// Written by Claude (big run task fix-ux-801, Nov 30, 2026). Backlog row: page-05.
// Finding ux-801: the prototype banner, the side-menu section labels and the
// home "section kicker" are small text under the WCAG 1.4.3 AA rule of 4.5 to 1.
// Read from the style sheet: no browser. It fails on run/integration with
// 4.19, 4.23 and 3.09 to 1. The guards keep sizes, backgrounds and the
// light-on-dark side menu as they are, so only the text colour moves.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PAGE, WHITE, colourIn, declared, ratio } from "../quality-pages-css";

const SIDEBAR = "#102e37";
const BANNER_BG = "#edf3f4";

const pairs: [string, string][] = [
  [".demo-banner", BANNER_BG],
  [".nav-section-label", SIDEBAR],
  [".section-kicker", PAGE],
  [".section-kicker", WHITE],
];

for (const [selector, bg] of pairs) {
  test(`[ux-801] ${selector} text reaches 4.5:1 on ${bg}`, () => {
    const colour = colourIn(declared(selector, "color"));
    assert.ok(colour, `${selector} needs a text colour`);
    const r = ratio(colour!, bg);
    assert.ok(r >= 4.5, `${colour} on ${bg} is ${r.toFixed(2)}:1`);
  });
}

test("[ux-801 guard] the banner and side menu keep their backgrounds", () => {
  assert.equal(colourIn(declared(".demo-banner", "background")), BANNER_BG);
  assert.equal(colourIn(declared(".desktop-sidebar", "background")), SIDEBAR);
});

test("[ux-801 guard] the colour fix does not make the text smaller", () => {
  for (const [selector, px] of [[".demo-banner", 11], [".nav-section-label", 9], [".section-kicker", 9]] as const) {
    const size = parseFloat(declared(selector, "font-size") ?? "");
    assert.ok(size >= px, `${selector} font-size ${size}px is under ${px}px`);
  }
});

test("[ux-801 guard] side-menu labels stay light text on the dark menu", () => {
  const colour = colourIn(declared(".nav-section-label", "color"))!;
  // Light text: its contrast against white is lower than against the dark menu.
  assert.ok(ratio(colour, WHITE) < ratio(colour, SIDEBAR), `${colour} should be the lighter colour`);
});
