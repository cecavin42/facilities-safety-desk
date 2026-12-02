// Written by Claude (big run, task fix-ux-704, Nov 30, 2026).
// Finding: ux-704. The Recover page was a dead end: with no token (an old or
// broken link, a reload after the token was taken from the address, or a
// direct visit) it showed only a sentence, with no way back to sign-in.
// It must fail on run/integration before the fix.
// Fixtures are invented (Northfield, 555-01xx, 1979); no real names.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import RecoverPage from "../../../src/app/recover/page";

const page = readFileSync(
  path.join(__dirname, "..", "..", "..", "src", "app", "recover", "page.tsx"),
  "utf8",
);

// On the server the effect that reads the token does not run, so the page
// renders its no-token view: the view a reload or an expired link lands on.
const noTokenHtml = () => renderToStaticMarkup(createElement(RecoverPage));

// wave2-103: ux-507 (7286338) makes the first view say "Checking your link"
// until the token is read, so the no-token wording is checked in the source:
// it sits in the `!token` branch, and the sign-in link renders on every view.
test("[ux-704] Recover without a token offers a link back to sign-in", () => {
  const html = noTokenHtml();
  assert.match(html, /<a[^>]*href="\/sign-in"[^>]*>Back to sign-in<\/a>/);
  const branch = page.indexOf(": !token ? (");
  const wording = page.indexOf("Open a valid recovery link", branch);
  assert.ok(branch > 0, "the no-token branch is still there");
  assert.ok(wording > branch && wording < page.indexOf("<form", branch), "the no-token view says to open a valid link");
  assert.ok(page.indexOf('href="/sign-in"') > page.indexOf("</form>"), "the link follows the branches");
});

test("[ux-704] the sign-in link sits outside the token branch, so the form view has it too", () => {
  const formEnd = page.indexOf("</form>");
  const link = page.indexOf('href="/sign-in"');
  assert.ok(formEnd > 0, "the form is still there");
  assert.ok(link > formEnd, "the link comes after the token branch closes");
  assert.equal(page.match(/href="\/sign-in"/g)?.length, 1, "one link, not two");
});

test("[ux-704] guard: the link is a plain address and carries no token", () => {
  const html = noTokenHtml();
  const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(hrefs, ["/sign-in"]);
  assert.doesNotMatch(page, /href=\{[^}]*token/);
});

test("[ux-704] guard: the token is still read from the hash and removed from the address", () => {
  assert.match(page, /window\.location\.hash\.slice\(1\)/);
  assert.match(page, /window\.history\.replaceState\(null, "", "\/recover"\)/);
});

test("[ux-704] guard: the form, its rules and the success redirect are unchanged", () => {
  assert.match(page, /Set password and sign out other sessions/);
  assert.equal(page.match(/minLength=\{15\}/g)?.length, 2);
  assert.equal(page.match(/autoComplete="new-password"/g)?.length, 2);
  assert.match(page, /window\.location\.replace\("\/sign-in"\)/);
  assert.match(page, /fetch\("\/api\/recovery"/);
});
