// Written by Claude (fix-ux-108, Nov 30, 2026). Finding ux-108.
// On a phone (760px wide or less) the top-bar search box is hidden by the
// style sheet. Something in the app shell must take its place there, so a
// phone user can still reach the search. Read from the files themselves: no
// browser needed (the look on a real phone is untested here).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.join(__dirname, "..", "..", "..");
const read = (...parts: string[]) => readFileSync(path.join(root, ...parts), "utf8");
const DESIGN = read("src", "app", "product-design.css").replace(/\/\*[\s\S]*?\*\//g, "");
const SHELL = read("src", "components", "AppShell.tsx");

// Top-level rules and the bodies of @media blocks, by counting braces.
function split(css: string) {
  const top: string[] = [];
  const media: { query: string; body: string }[] = [];
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf("{", i);
    if (open < 0) break;
    const head = css.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    while (j < css.length && depth > 0) {
      if (css[j] === "{") depth++;
      else if (css[j] === "}") depth--;
      j++;
    }
    const body = css.slice(open + 1, j - 1);
    if (head.startsWith("@media")) media.push({ query: head, body });
    else top.push(`${head}{${body}}`);
    i = j;
  }
  return { top: top.join("\n"), media };
}
const rules = (css: string) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]] as const);
const display = (css: string, cls: string) =>
  rules(css)
    .filter(([selector]) => selector.split(",").some((s) => s.trim() === `.${cls}`))
    .map(([, body]) => body.match(/display:\s*([\w-]+)/)?.[1])
    .filter(Boolean)
    .pop();

const { top, media } = split(DESIGN);
// A phone is 375px wide (the test plan's width): every max-width block of 375 or more applies.
const phoneBlocks = media
  .filter((m) => {
    const max = m.query.match(/max-width:\s*(\d+)px/);
    const min = m.query.match(/min-width:\s*(\d+)px/);
    return max && Number(max[1]) >= 375 && (!min || Number(min[1]) <= 375) && !/print/.test(m.query);
  })
  .sort((a, b) => Number(b.query.match(/max-width:\s*(\d+)/)![1]) - Number(a.query.match(/max-width:\s*(\d+)/)![1]))
  .map((m) => m.body);
// What a class shows at 375px: the top-level rule, then each phone block in source order of narrowing.
const shownOnPhone = (cls: string) => {
  let value = display(top, cls);
  for (const body of phoneBlocks) value = display(body, cls) ?? value;
  return value !== "none";
};
const shownOnDesktop = (cls: string) => display(top, cls) !== "none";

// Every element of the shell with a search label, as the list of its classes.
const searchElements = [...SHELL.matchAll(/<(\w+)([^<>]*?)>/g)]
  .map((m) => m[2])
  .filter((attrs) => /role="search"|aria-label="[^"]*search[^"]*"/i.test(attrs))
  .map((attrs) => (attrs.match(/className="([^"]*)"/)?.[1] || "").split(/\s+/).filter(Boolean));
// The input of the top-bar form carries the label; its form holds the classes.
const formClasses = (SHELL.match(/<form\s+className="([^"]*)"[^>]*role="search"/)?.[1] || "").split(/\s+/);

test("[ux-108] on a 375px phone the shell still offers a visible way to search", () => {
  const visible = searchElements
    .map((classes) => (classes.length ? classes : formClasses))
    .filter((classes) => classes.length && classes.every((c) => shownOnPhone(c)));
  assert.ok(visible.length > 0, "every search element of the shell is hidden at 760px and below, and the phone menu has none");
});

test("[ux-108 guard] the desktop top-bar search form stays, with its 120-character limit", () => {
  assert.match(SHELL, /<form[\s\S]*?className="global-search"[\s\S]*?role="search"/);
  assert.match(SHELL, /aria-label="Search reports"[\s\S]*?maxLength=\{120\}/);
  assert.ok(shownOnDesktop("global-search"));
});

test("[ux-108 guard] no second form sends the search words in the page address (priv-08 not made worse)", () => {
  assert.ok((SHELL.match(/<form\b/g) || []).length <= 1, "a second form in the shell");
  assert.ok((SHELL.match(/name="q"/g) || []).length <= 1, "a second q field in the shell");
});

test("[ux-108 guard] the phone replacement does not show on the desktop next to the full search box", () => {
  for (const classes of searchElements.filter((c) => c.length && !c.includes("global-search"))) {
    const own = classes.filter((c) => c !== "icon-button");
    if (own.length) assert.ok(own.some((c) => !shownOnDesktop(c)), `${classes.join(" ")} shows on the desktop too`);
  }
});
