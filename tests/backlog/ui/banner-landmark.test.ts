// Written by Claude (fix-ux-703, Nov 30, 2026). Finding ux-703.
// The prototype notice ("Classroom prototype ... Not an official university
// service") must sit in a named landmark, so a screen-reader user who moves by
// landmarks, or jumps with the skip link, can still reach it. Before the fix it
// was a bare <div> directly in <body>, outside every landmark (axe 'region').
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const layout = readFileSync(
  path.join(__dirname, "..", "..", "..", "src", "app", "layout.tsx"),
  "utf8",
);

const LANDMARK_TAGS = ["aside", "section", "header", "nav", "main", "footer"];
const LANDMARK_ROLES = [
  "region",
  "complementary",
  "banner",
  "navigation",
  "main",
  "contentinfo",
];

/** The opening tag of the element whose className starts with demo-banner. */
function bannerOpeningTag(source: string) {
  return source.match(/<(\w+)\b[^>]*className="demo-banner[^"]*"[^>]*>/);
}

/** A named landmark: a landmark tag or role, with an accessible name. */
function isNamedLandmark(openingTag: string, tagName: string) {
  const role = openingTag.match(/\brole="([^"]+)"/)?.[1];
  const landmark = role
    ? LANDMARK_ROLES.includes(role)
    : LANDMARK_TAGS.includes(tagName);
  const named = /\baria-label(ledby)?="[^"]+"/.test(openingTag);
  return landmark && named;
}

test("[ux-703] the checker itself: invented Northfield markup", () => {
  const bare = '<div className="demo-banner">Northfield prototype, 1979</div>';
  const named =
    '<aside aria-label="Northfield notice" className="demo-banner">Call 555-0142</aside>';
  const unnamed = '<section className="demo-banner">Northfield</section>';
  const note = '<div role="note" aria-label="Northfield" className="demo-banner">x</div>';
  const region =
    '<div role="region" aria-label="Northfield notice" className="demo-banner">x</div>';
  const check = (s: string) => {
    const m = bannerOpeningTag(s);
    assert.ok(m, "found the banner tag");
    return isNamedLandmark(m[0], m[1]);
  };
  assert.equal(check(bare), false);
  assert.equal(check(unnamed), false);
  assert.equal(check(note), false);
  assert.equal(check(named), true);
  assert.equal(check(region), true);
});

test("[ux-703] the prototype notice is a named landmark", () => {
  const m = bannerOpeningTag(layout);
  assert.ok(m, "the demo banner in layout.tsx");
  assert.ok(
    isNamedLandmark(m[0], m[1]),
    `the banner must be a landmark with a name, found: ${m[0]}`,
  );
});

test("[ux-703] guard: banner keeps its classes and place (after the skip link, before the page)", () => {
  const m = bannerOpeningTag(layout);
  assert.ok(m);
  assert.match(m[0], /className="demo-banner no-print"/);
  const skip = layout.indexOf('href="#main-content"');
  const banner = layout.indexOf(m[0]);
  const children = layout.indexOf("{children}");
  assert.ok(skip >= 0 && skip < banner, "skip link stays first");
  assert.ok(banner < children, "banner stays before the page content");
  // It says the site is a prototype and not official.
  assert.match(layout, /Classroom prototype/);
  assert.match(layout, /Not an official university\s+service\./);
});

test("[ux-703] guard: the footer stays a footer landmark and the skip link still targets main-content", () => {
  assert.match(layout, /<footer className="app-footer no-print">/);
  assert.match(layout, /<a href="#main-content" className="skip-link">/);
});
