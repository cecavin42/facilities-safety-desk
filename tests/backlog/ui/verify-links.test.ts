// Written by Claude (fix-ux-701, Nov 30, 2026). Finding ux-701.
// On the second sign-in step (/verify), "Use a backup code" and "Start sign-in
// again" ran together as one line ("Use a backup codeStart sign-in again").
// Cause: .text-action sets display:inline-flex in product-design.css, which is
// outside any cascade layer, so it beats Tailwind's layered "block" utility.
// The two controls sat side by side as inline siblings. No browser here: the
// test reads the rendered markup and the style sheet. A browser check of the
// two top positions is untested.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import VerifyPage from "../../../src/app/verify/page";

const html = renderToStaticMarkup(createElement(VerifyPage));
const css = readFileSync(
  path.join(__dirname, "..", "..", "..", "src", "app", "product-design.css"),
  "utf8",
);

test("[ux-701] the two actions are not inline neighbours directly in <main>", () => {
  // Before the fix: </button><a href="/sign-in" ...></main>, both inline-flex in normal flow.
  assert.doesNotMatch(
    html,
    /Use a backup code<\/button>\s*<a [^>]*href="\/sign-in"[^>]*>Start sign-in again<\/a>\s*<\/main>/,
  );
});

test("[ux-701] both actions sit in one column container, each on its own row", () => {
  // In a flex column every child is its own row, whatever its display value.
  const col = html.match(/<div class="([^"]*\bflex-col\b[^"]*)">([\s\S]*?)<\/div>/);
  assert.ok(col, "a flex-col container holds the actions");
  assert.match(col[1], /\bflex\b/);
  assert.match(col[2], /<button[^>]*>Use a backup code<\/button>/);
  assert.match(col[2], /<a [^>]*href="\/sign-in"[^>]*>Start sign-in again<\/a>/);
});

test("[ux-701] guard: what must not change", () => {
  assert.match(html, /<h1[^>]*>Verify your sign-in<\/h1>/);
  assert.match(html, /<a [^>]*href="\/sign-in"[^>]*class="[^"]*\btext-action\b/);
  assert.match(html, /<button[^>]*class="[^"]*\btext-action\b[^"]*"[^>]*>Use a backup code<\/button>/);
  assert.match(html, /autoComplete|autocomplete="one-time-code"/);
  assert.match(html, /pattern="\[0-9\]\{6\}"/);
  // The shared .text-action style is used on other pages; it stays as it is.
  assert.match(css, /\.text-action \{\s*display: inline-flex;/);
});
