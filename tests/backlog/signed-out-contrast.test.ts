// Written by Claude (big run, fix-ux-702, Nov 30, 2026). Finding ux-702, backlog row page-05.
// WCAG 1.4.3 (contrast, AA) on the signed-out pages (/sign-in, /recover, /verify):
// the prototype banner, the footer notice and the verify page's text actions
// ("Use a backup code", "Start sign-in again") must reach 4.5 to 1.
// Read from the style sheet: no browser. Invented example only (Northfield, 1979).
import { test } from "node:test";
import assert from "node:assert/strict";
import { PAGE, WHITE, colourIn, declared, ratio, tokens } from "./quality-pages-css";

const OWN = "own background";
// [selector, background it sits on]
const pairs: [string, string][] = [
  [".demo-banner", OWN],
  [".app-footer", PAGE],
  [".app-footer", "#f8fafc"],
  [".text-action", WHITE],
];

for (const [selector, on] of pairs) {
  test(`[ux-702] ${selector} text reaches 4.5:1 on ${on}`, () => {
    const colour = colourIn(declared(selector, "color"));
    assert.ok(colour, `${selector} needs a text colour`);
    const bg =
      on === OWN
        ? colourIn(declared(selector, "background") ?? declared(selector, "background-color"))
        : on;
    assert.ok(bg, `${selector} needs a background`);
    const r = ratio(colour!, bg!);
    assert.ok(r >= 4.5, `${colour} on ${bg} is ${r.toFixed(2)}:1`);
  });
}

// Guards: what must not change with this repair (colours only, no layout).
test("[ux-702 guard] the ratio check itself: a Northfield 1979 grey #767676 on white passes, #777777 fails", () => {
  assert.ok(ratio("#767676", WHITE) >= 4.5);
  assert.ok(ratio("#777777", WHITE) < 4.5);
});
test("[ux-702 guard] brand and page background tokens stay the same", () => {
  assert.equal(tokens.get("--brand"), "#147f72");
  assert.equal(tokens.get("--background"), PAGE);
});
test("[ux-702 guard] banner background and text sizes stay the same", () => {
  assert.equal(declared(".demo-banner", "background"), "#edf3f4");
  assert.equal(declared(".demo-banner", "font-size"), "11px");
  assert.equal(declared(".app-footer", "font-size"), "10px");
  assert.equal(declared(".text-action", "font-size"), "11px");
});
