// Written by Claude (big run, task fix-ux-805, Nov 30, 2026).
// Finding ux-805: the sidebar logo link had aria-label "Facilities Safety Desk overview",
// while the Brand spans rendered with no space between them, so the visible text read
// "FACILITIESSafety Desk." and was not contained in the spoken name (axe
// label-content-name-mismatch). Voice-control users say what they see.
// No invented fixtures are needed: the brand text is fixed product text, no records.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Brand from "../../../src/components/Brand";

const markup = renderToStaticMarkup(createElement(Brand, { light: true }));
const visibleText = markup
  .replace(/<[^>]*>/g, "")
  .replace(/\s+/g, " ")
  .trim();

const navSource = readFileSync(new URL("../../../src/components/Nav.tsx", import.meta.url), "utf8");
const sideBrandLink = navSource.match(/<Link[^>]*className="side-brand"[^>]*>/)?.[0] ?? "";

test("[ux-805] the brand's visible words are separated, not run together", () => {
  assert.doesNotMatch(visibleText, /FACILITIESSafety/);
  assert.equal(visibleText, "FACILITIES Safety Desk.");
});

test("[ux-805] the sidebar logo link's spoken name contains its visible text", () => {
  assert.ok(sideBrandLink, "the side-brand link is still in Nav.tsx");
  const label = sideBrandLink.match(/aria-label="([^"]*)"/)?.[1];
  // Either no aria-label (the name comes from the visible text) or one that contains it.
  if (label !== undefined) {
    assert.ok(
      label.toLowerCase().includes(visibleText.toLowerCase()),
      `aria-label "${label}" must contain the visible text "${visibleText}"`,
    );
  }
});

test("[ux-805 guard] the logo mark stays decorative and the brand classes stay in place", () => {
  assert.match(markup, /<img[^>]*alt=""/);
  assert.match(markup, /class="brand brand-light"/);
  assert.match(markup, /class="brand-eyebrow">FACILITIES</);
  // ux-904 (6cc6dd7) hides the decorative period from assistive technology on
  // purpose, so the span may carry attributes after its class (wave2-103).
  assert.match(markup, /class="brand-period"[^>]*>\.</);
});

// The landing page became the Safety assistant on request (assistant-home,
// Dec 1, 2026), so the logo link now goes there; Overview stays in the menu.
test("[ux-805 guard] the sidebar logo link goes to the landing page, the Safety assistant", () => {
  assert.match(sideBrandLink, /href="\/assistant"/);
  assert.match(navSource, /<Brand light \/>/);
});
