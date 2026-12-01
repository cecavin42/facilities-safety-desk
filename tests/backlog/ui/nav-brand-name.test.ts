// Finding ux-904: the sidebar brand link's accessible name does not contain its
// visible text. Nav.tsx names the link "Facilities Safety Desk overview", but
// Brand.tsx renders "FACILITIES" and "Safety Desk" as sibling spans with no
// space, so the text read out is "FACILITIESSafety Desk." and axe reports
// label-content-name-mismatch (WCAG 2.5.3). Written by Claude (fix-ux-904,
// Nov 30, 2026). Brand is rendered to markup; Nav's label is read from source
// because Nav needs the Next router.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Brand from "../../../src/components/Brand";

const SRC = path.join(__dirname, "..", "..", "..", "src");

// Text a screen reader or voice-control user meets: drop aria-hidden subtrees
// and tags, then normalise case, punctuation and spaces like axe does.
function spokenText(html: string): string {
  let out = html;
  for (;;) {
    const next = out.replace(/<(\w+)[^>]*aria-hidden="true"[^>]*>(?:(?!<\1[\s>])[\s\S])*?<\/\1>/, "");
    if (next === out) break;
    out = next;
  }
  return out.replace(/<[^>]*>/g, "");
}
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim();

function brandLinkLabel(): string {
  const nav = readFileSync(path.join(SRC, "components", "Nav.tsx"), "utf8");
  const link = nav.match(/<Link[^>]*className="side-brand"[^>]*>/);
  assert.ok(link, "side-brand link not found in Nav.tsx");
  const label = link[0].match(/aria-label="([^"]*)"/);
  return label ? label[1] : "";
}

test("ux-904: brand text keeps a space between FACILITIES and Safety Desk", () => {
  const text = norm(spokenText(renderToStaticMarkup(createElement(Brand, { light: true }))));
  assert.equal(text, "facilities safety desk");
});

test("ux-904: side-brand link's accessible name contains its visible text", () => {
  const visible = norm(spokenText(renderToStaticMarkup(createElement(Brand, { light: true }))));
  const label = brandLinkLabel();
  // No aria-label means the visible text names the link, which also passes.
  const name = label ? norm(label) : visible;
  assert.ok(name.includes(visible), `name "${name}" does not contain visible text "${visible}"`);
});

// Guards: what must not change.
test("ux-904 guard: brand still shows the eyebrow, name and period, and decorative mark", () => {
  const html = renderToStaticMarkup(createElement(Brand, {}));
  assert.match(html, /class="brand-eyebrow">FACILITIES</);
  assert.match(html, /class="brand-name">Safety Desk/);
  assert.match(html, /class="brand-period"[^>]*>\.</);
  assert.match(html, /alt=""/);
  assert.match(renderToStaticMarkup(createElement(Brand, { light: true })), /class="brand brand-light"/);
});

// The landing page became the Safety assistant on request (assistant-home,
// Dec 1, 2026), so the brand link and its spoken name now point there.
test("ux-904 guard: brand link goes to the landing page, the Safety assistant", () => {
  const nav = readFileSync(path.join(SRC, "components", "Nav.tsx"), "utf8");
  assert.match(nav, /<Link\s+href="\/assistant"\s+className="side-brand"/);
  assert.match(brandLinkLabel(), /safety assistant/i);
});
