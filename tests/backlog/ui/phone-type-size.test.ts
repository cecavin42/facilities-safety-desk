// Written by Claude (big run, task fix-ux-603, Nov 30, 2026). Finding ux-603.
// Phone layouts must not shrink small text below its desktop size (WCAG 1.4.4 / 1.4.12
// in spirit): 7px sign-in kicker, 9px status badges and report dates were the problem.
// Read from the style sheet itself, no browser: for each selector, the last font-size
// that applies at a given width wins (a simple cascade by source order for the exact
// selector text; specificity between different selectors is not modelled).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const DESIGN = readFileSync(
  path.join(__dirname, "..", "..", "..", "src", "app", "product-design.css"),
  "utf8",
);

type Rule = { media: string; selectors: string[]; body: string };

// Rules in source order, each with the @media text it sits in ("" when none).
export function parseRules(css: string): Rule[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const out: Rule[] = [];
  const stack: string[] = [];
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf("{", i);
    const close = text.indexOf("}", i);
    if (close === -1) break;
    if (open !== -1 && open < close) {
      const head = text.slice(i, open).trim();
      if (head.startsWith("@")) {
        stack.push(head);
        i = open + 1;
      } else {
        const end = text.indexOf("}", open);
        out.push({
          media: stack.join(" and "),
          selectors: head.split(",").map((s) => s.trim().replace(/\s+/g, " ")),
          body: text.slice(open + 1, end),
        });
        i = end + 1;
      }
    } else {
      stack.pop();
      i = close + 1;
    }
  }
  return out;
}

const applies = (media: string, width: number) => {
  if (media === "") return true;
  if (!/^@media/.test(media) || /print|prefers-|hover|orientation/.test(media)) return false;
  for (const m of media.matchAll(/max-width:\s*(\d+)px/g)) if (width > Number(m[1])) return false;
  for (const m of media.matchAll(/min-width:\s*(\d+)px/g)) if (width < Number(m[1])) return false;
  return true;
};

export function fontSizeAt(rules: Rule[], selector: string, width: number): number | undefined {
  let size: number | undefined;
  for (const r of rules) {
    if (!r.selectors.includes(selector) || !applies(r.media, width)) continue;
    const m = r.body.match(/font-size:\s*(\d+(?:\.\d+)?)px/);
    if (m) size = Number(m[1]);
  }
  return size;
}

// Every selector that sets a px font-size inside a phone-width query.
function phoneSelectors(rules: Rule[]) {
  const set = new Set<string>();
  for (const r of rules) {
    if (/max-width:\s*(\d+)px/.test(r.media) && Number(r.media.match(/max-width:\s*(\d+)px/)![1]) <= 760
      && /font-size:\s*\d/.test(r.body)) r.selectors.forEach((s) => set.add(s));
  }
  return [...set];
}

const FLOOR = 12; // small text: anything under this must keep at least its desktop size.

function shrunk(css: string, phone: number) {
  const rules = parseRules(css);
  const bad: string[] = [];
  for (const sel of phoneSelectors(rules)) {
    const desk = fontSizeAt(rules, sel, 1280);
    const small = fontSizeAt(rules, sel, phone);
    if (desk === undefined || small === undefined) continue;
    if (small < desk && small < FLOOR) bad.push(`${sel}: ${desk}px desktop -> ${small}px at ${phone}px`);
  }
  return bad;
}

test("[ux-603] the cascade reader works on an invented Northfield sheet", () => {
  const css = `
    .northfield-badge { font-size: 10px; }
    .northfield-title { font-size: 30px; }
    @media (max-width: 760px) { .northfield-badge, .northfield-phone { font-size: 7px; } .northfield-title { font-size: 24px; } }
    .northfield-phone { font-size: 11px; } /* 555-0142, since 1979 */
  `;
  const rules = parseRules(css);
  assert.equal(fontSizeAt(rules, ".northfield-badge", 1280), 10);
  assert.equal(fontSizeAt(rules, ".northfield-badge", 375), 7);
  assert.equal(fontSizeAt(rules, ".northfield-phone", 375), 11, "a later desktop rule wins over an earlier query");
  assert.deepEqual(shrunk(css, 375), [".northfield-badge: 10px desktop -> 7px at 375px"]);
});

for (const width of [375, 420, 760]) {
  test(`[ux-603] at ${width}px no small text is smaller than on desktop`, () => {
    assert.deepEqual(shrunk(DESIGN, width), []);
  });
}

test("[ux-603] named cases: sign-in kicker, status badges, report dates, metric notes", () => {
  const rules = parseRules(DESIGN);
  for (const sel of [".signin-kicker", ".status-badge", ".recent-report-name small", ".metric-bottom"]) {
    const desk = fontSizeAt(rules, sel, 1280)!;
    assert.ok(desk >= 9, `${sel} desktop size read`);
    assert.ok(fontSizeAt(rules, sel, 375)! >= desk, `${sel} keeps its desktop size on a phone`);
  }
});

test("[ux-603] guard: the phone layout itself is unchanged (hidden columns, badge padding, larger headings may shrink)", () => {
  const rules = parseRules(DESIGN);
  const at420 = rules.filter((r) => applies(r.media, 375) && r.media !== "");
  const has = (sel: string, re: RegExp) => at420.some((r) => r.selectors.includes(sel) && re.test(r.body));
  assert.ok(has(".recent-location", /display:\s*none/), "report location still hidden on a phone");
  assert.ok(has(".recent-report-name > i", /display:\s*none/), "report icon still hidden on a phone");
  assert.ok(has(".status-badge", /padding:\s*5px 6px/), "badge padding kept tight on a phone");
  assert.ok(has(".signin-story p", /display:\s*none/), "sign-in story text still hidden on a phone");
  assert.equal(fontSizeAt(rules, ".signin-story h1", 375), 29, "large headings may still shrink");
  assert.equal(fontSizeAt(rules, ".metric-value", 375), 27);
});
