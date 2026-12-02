// Written by Claude (fix-ux-507, Nov 30, 2026).
// Finding ux-507: the Recover page starts with an empty link token, so the
// server-rendered HTML (and the first paint, before the script reads the
// link) tells the person "Open a valid recovery link ... expired", even for
// a good link. Before the link is read the page must say it is checking it.
// Invented fixture: /recover#token=northfield-test-0001 (the hash never
// reaches the server, so the server render cannot know it).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import RecoverPage from "../../../src/app/recover/page";

const html = () => renderToStaticMarkup(createElement(RecoverPage));
const page = readFileSync(
  path.join(__dirname, "..", "..", "..", "src", "app", "recover", "page.tsx"),
  "utf8",
);

test("[ux-507] before the link is read, Recover does not call a good link invalid or expired", () => {
  const out = html();
  assert.doesNotMatch(out, /Open a valid recovery link/);
  assert.doesNotMatch(out, /expired/i);
  assert.match(out, /Checking your link/);
});

test("[ux-507] guard: before the link is read, no password form is shown", () => {
  const out = html();
  assert.doesNotMatch(out, /<form/);
  assert.doesNotMatch(out, /type="password"/);
  assert.match(out, /Recover your account/);
});

test("[ux-507] guard: a missing link still gets the invalid-link message, and the link is still taken off the address bar", () => {
  assert.match(page, /Open a valid recovery link\. If it has expired/);
  assert.match(page, /get\("token"\)\s*\|\|\s*""/);
  assert.match(page, /replaceState\(null, "", "\/recover"\)/);
});
