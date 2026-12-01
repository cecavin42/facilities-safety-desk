// Written by Claude (fix-ux-602, Nov 30, 2026). Finding ux-602.
// iPhone Safari zooms the page in when a field under 16px text gets the focus.
// At a 375 px phone width every form field must resolve to at least 16px text,
// while the desktop sizes stay as they are and page zoom stays allowed.
// Read from the style sheet itself: no browser needed. Not run on a real phone (untested there).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const SRC = path.join(__dirname, "..", "..", "..", "src");
const DESIGN = readFileSync(path.join(SRC, "app", "product-design.css"), "utf8");

type Rule = { media: string; selectors: string[]; body: string };

// Top-level rules and rules one level inside @media, in source order.
function parse(css: string): Rule[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const out: Rule[] = [];
  let i = 0;
  const block = (from: number) => {
    let depth = 0;
    for (let j = from; j < text.length; j++) {
      if (text[j] === "{") depth++;
      else if (text[j] === "}" && --depth === 0) return j;
    }
    return text.length;
  };
  const inner = (chunk: string, media: string) => {
    for (const m of chunk.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      out.push({ media, selectors: m[1].split(",").map((s) => s.trim()), body: m[2] });
    }
  };
  while (i < text.length) {
    const open = text.indexOf("{", i);
    if (open < 0) break;
    const head = text.slice(i, open).trim();
    const close = block(open);
    if (head.startsWith("@media")) inner(text.slice(open + 1, close), head);
    else if (!head.startsWith("@")) inner(text.slice(i, close + 1), "");
    i = close + 1;
  }
  return out;
}

// Does this media query apply at the given width (screen only)?
function applies(media: string, width: number) {
  if (!media) return true;
  if (/\bprint\b/.test(media) || /prefers-/.test(media)) return false;
  const max = media.match(/max-width:\s*(\d+)px/);
  const min = media.match(/min-width:\s*(\d+)px/);
  if (max && width > Number(max[1])) return false;
  if (min && width < Number(min[1])) return false;
  return true;
}

// The font size the last applying rule for this exact selector gives, in px.
function fontSize(selector: string, width: number): number | undefined {
  let size: number | undefined;
  for (const rule of parse(DESIGN)) {
    if (!applies(rule.media, width) || !rule.selectors.includes(selector)) continue;
    const m = rule.body.match(/font-size:\s*(\d+(?:\.\d+)?)(px|rem)/);
    if (m) size = Number(m[1]) * (m[2] === "rem" ? 16 : 1);
  }
  return size;
}

const FIELDS = [
  ".control",
  ".advanced-filter-label .control",
  ".signin-form input",
  ".filter-search input",
  ".filter-status select",
  ".member-role select",
];

test("[ux-602] at 375 px every form field has at least 16px text, so iPhone Safari does not zoom on tap", () => {
  const small = FIELDS.map((s) => [s, fontSize(s, 375)] as const).filter(
    ([, px]) => px !== undefined && px < 16,
  );
  assert.deepEqual(small, []);
});

test("[ux-602] guard: the desktop field sizes do not change", () => {
  assert.equal(fontSize(".control", 1280), 13);
  assert.equal(fontSize(".signin-form input", 1280), 12);
  assert.equal(fontSize(".filter-search input", 1280), 12);
  assert.equal(fontSize(".member-role select", 1280), 11);
});

test("[ux-602] guard: page zoom is not switched off anywhere in src", () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(tsx?|css)$/.test(name)) files.push(full);
    }
  };
  walk(SRC);
  const blocked = files.filter((f) =>
    /maximum-scale|maximumScale|user-scalable|userScalable/.test(readFileSync(f, "utf8")),
  );
  assert.deepEqual(blocked, []);
});
