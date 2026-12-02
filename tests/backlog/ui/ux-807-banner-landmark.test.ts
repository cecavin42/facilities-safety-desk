// Written by Claude (big run, fix-ux-807, Nov 30, 2026). Finding ux-807.
// The prototype banner ("Classroom prototype ... Not an official university
// service") must sit in a landmark, so screen-reader users who move by
// landmarks still find it. Before the fix it was a bare <div> directly in
// <body>, outside every landmark (axe rule "region").
// The root layout loads next/font, which does not run under tsx, so this test
// reads the layout source, like page-titles.test.ts beside it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const layout = readFileSync(
  path.join(__dirname, "..", "..", "..", "src", "app", "layout.tsx"),
  "utf8",
);

// The opening tag of the element whose class list starts with demo-banner.
const openTag = layout.match(/<([a-z]+)\b[^>]*className="demo-banner[^"]*"[^>]*>/);

const LANDMARK_TAGS = new Set(["aside", "header", "nav", "main", "footer", "section"]);
const LANDMARK_ROLES = new Set(["region", "complementary", "banner", "contentinfo", "navigation", "main"]);

test("[ux-807] the prototype banner is a landmark with an accessible name", () => {
  assert.ok(openTag, "the demo banner element in layout.tsx");
  const [tag, name] = [openTag![0], openTag![1]];
  const role = tag.match(/\brole="([^"]+)"/)?.[1];
  const label = tag.match(/\baria-label="([^"]*)"/)?.[1]?.trim();
  const isLandmark = LANDMARK_TAGS.has(name) || (role !== undefined && LANDMARK_ROLES.has(role));
  assert.ok(isLandmark, `the banner is a bare <${name}> outside every landmark: ${tag}`);
  assert.ok(label, `the banner landmark has no accessible name: ${tag}`);
  assert.match(label!, /prototype/i);
});

test("[ux-807] guard: banner keeps its classes and its message", () => {
  assert.ok(openTag, "the demo banner element in layout.tsx");
  assert.match(openTag![0], /className="demo-banner no-print"/);
  const after = layout.slice(layout.indexOf(openTag![0]) + openTag![0].length);
  const text = after.slice(0, after.indexOf("</")).replace(/\s+/g, " ").trim();
  assert.match(text, /^Classroom prototype ·/);
  assert.match(text, /Not an official university service\.$/);
});

test("[ux-807] guard: skip link stays first, banner before the page, footer kept", () => {
  const body = layout.slice(layout.indexOf("<body"));
  const skip = body.indexOf('href="#main-content"');
  const banner = body.indexOf("demo-banner");
  const children = body.indexOf("{children}");
  const footer = body.indexOf('<footer className="app-footer no-print">');
  assert.ok(skip > 0 && skip < banner, "skip link comes before the banner");
  assert.ok(banner < children, "banner comes before the page content");
  assert.ok(footer > children, "footer landmark stays after the page content");
});
