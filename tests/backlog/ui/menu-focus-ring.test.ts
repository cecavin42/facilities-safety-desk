// Written by Claude (big run, fix-ux-101, Nov 30, 2026). Finding ux-101.
// The dark side menu and the phone menu must show a keyboard focus ring a
// keyboard user can see: at least 3:1 against the menu colours (WCAG 2.4.7,
// 1.4.11). Read from the style sheets: no browser needed (untested visually).
// The menu links (.side-link) are <a> elements inside .sidenav, Sign out
// (.side-signout) is a <button> inside .sidenav (src/components/Nav.tsx), and
// the phone menu's close button (.mobile-nav-close) sits in the dark dialog
// (src/components/AppShell.tsx).
import { test } from "node:test";
import assert from "node:assert/strict";
import { colourIn, declared, ratio, readSrc, WHITE } from "../quality-pages-css";

const MENU = "#102e37"; // .sidenav, .desktop-sidebar, the phone menu
const HOVER = "#1a3c46"; // .side-link:hover
const ACTIVE = "#214952"; // .side-link-active
const GLOBALS = readSrc("app", "globals.css");

// The ring the light pages use (globals.css): a:focus-visible, button:focus-visible.
const pageRing = () => {
  const rule = GLOBALS.match(/a:focus-visible,[^{]*\{([^}]*)\}/);
  assert.ok(rule, "globals.css keeps its a:focus-visible rule");
  return rule![1];
};

// The ring that applies to an element in the menu: the menu's own rule if
// there is one, otherwise the light-page ring from globals.css.
const ringFor = (selector: string) =>
  declared(selector, "outline") ?? pageRing().match(/outline:\s*([^;]+)/)![1];

const MENU_RINGS = [
  ".sidenav a:focus-visible", // the menu links
  ".sidenav button:focus-visible", // Sign out
  ".mobile-nav-close:focus-visible", // close button of the phone menu
];

for (const selector of MENU_RINGS) {
  test(`[ux-101] ${selector} shows a 2px ring with 3:1 on the dark menu`, () => {
    const ring = ringFor(selector);
    assert.match(ring, /^2px solid #[0-9a-f]{6}$/i, ring);
    const colour = colourIn(ring)!;
    for (const [name, background] of [
      ["menu", MENU],
      ["hover", HOVER],
      ["active link", ACTIVE],
    ]) {
      const r = ratio(colour, background);
      assert.ok(r >= 3, `${colour} on ${name} ${background} is ${r.toFixed(2)}:1, needs 3:1`);
    }
  });
}

test("[ux-101 guard] the light pages keep their own dark-teal 2px ring", () => {
  const body = pageRing();
  assert.match(body, /outline:\s*2px solid #0f766e/);
  assert.ok(ratio("#0f766e", WHITE) >= 3);
});

test("[ux-101 guard] the menu ring is not removed or made thinner by any rule", () => {
  for (const selector of MENU_RINGS) {
    assert.doesNotMatch(ringFor(selector), /^(?:0|none)\b/);
  }
});
