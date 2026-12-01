// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-pages-text-contrast.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: page-05. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// WCAG 1.4.3 (contrast, AA): small text in product-design.css reaches 4.5 to 1
// against the background it sits on. These are the pairs that were under the
// rule before the readability pass; this table keeps them from sliding back.
// Read from the style sheet: no browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PAGE, WHITE, colourIn, declared, ratio } from "./quality-pages-css";

const OWN = "own background";
// [selector, background it sits on (OWN: its own declared background)]
const pairs: [string, string][] = [
  [".demo-banner", OWN],
  [".page-header p", PAGE],
  [".page-header p:first-child", PAGE],
  [".section-kicker", PAGE],
  [".section-kicker", WHITE],
  [".workspace-date", PAGE],
  [".nav-section-label", "#102e37"],
  [".chart-loading", WHITE],
  [".recent-table-head", OWN],
  [".dashboard-empty", WHITE],
  [".quick-actions a", WHITE],
  [".dashboard-footer", PAGE],
  [".connection-strip", PAGE],
  [".app-footer", PAGE],
  [".subtle-tag", "#f7f9fa"],
  [".register-description", "#f7faf9"],
  [".register-details dt", "#f9fbfb"],
  [".register-status-label", "#f9fbfb"],
  [".filter-count", OWN],
  [".access-callout", OWN],
  [".access-callout p", "#f2f9f6"],
  [".member-section-heading h2 span", OWN],
  [".member-section-heading small", WHITE],
  [".member-avatar", OWN],
  [".member-identity > p:last-child", WHITE],
  [".member-disabled", OWN],
  [".member-enable", WHITE],
  [".text-slate-500", PAGE],
  [".text-slate-500", "#f8fafc"],
  [".global-search input::placeholder", "#fafbfc"],
  [".filter-search input::placeholder", "#fcfdfd"],
  // ux-901 (big run, Nov 30, written by Claude): two more pairs the screen probe found
  // on the safety-manager pages (link-style actions, the admin row state badge).
  [".text-action", WHITE],
  [".member-state", OWN],
];

// ux-901 guards: the repair changes text colours only. The grounds these pairs are
// measured against stay as they were, and the side menu label stays light on dark.
const grounds: [string, string][] = [
  [".demo-banner", "#edf3f4"],
  [".member-state", "#edf7f1"],
];
for (const [selector, bg] of grounds) {
  test(`[ux-901 guard] ${selector} keeps its background ${bg}`, () => {
    const own = colourIn(declared(selector, "background") ?? declared(selector, "background-color"));
    assert.equal(own, bg);
  });
}
test("[ux-901 guard] .nav-section-label stays lighter than the dark side menu", () => {
  const colour = colourIn(declared(".nav-section-label", "color"));
  assert.ok(colour, ".nav-section-label needs a text colour");
  const lum = (h: string) => ratio(h, "#000000");
  assert.ok(lum(colour!) > lum("#102e37"), `${colour} is not lighter than #102e37`);
});

for (const [selector, on] of pairs) {
  // (Task 06: the two placeholder rules already reach 4.5:1 on the live code: guards.)
  test(`[page-05${/placeholder/.test(selector) ? " guard" : ""}] ${selector} text reaches 4.5:1 on ${on}`, () => {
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
