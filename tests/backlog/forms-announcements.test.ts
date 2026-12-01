// Backlog row page-11 (frontend-a11y#13): filter counts, the import check and
// the chosen source appear without being announced to a screen reader.
// Written by Claude (task 06, Nov 28, 2026) after
// forrest/quality-pass:tests/quality-forms-announcements.test.ts, rewritten to
// check what the page does, not the quality pass's exact markup.
// Source checks (they read the page code; no browser): each fails on the live
// code (0f07525) for the reason in its name.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const page = (...parts: string[]) =>
  readFileSync(path.join(__dirname, "..", "..", "src", "app", "(workspace)", ...parts), "utf8");
// The text inside each element a screen reader announces (role="status" or
// aria-live), up to that element's closing tag.
function announcedContents(src: string) {
  const out: string[] = [];
  for (const m of src.matchAll(/<([a-zA-Z]+)\b[^>]*\b(?:role="status"|aria-live="[a-z]+")[^>]*>/g)) {
    const close = src.indexOf(`</${m[1]}>`, m.index! + m[0].length);
    out.push(src.slice(m.index! + m[0].length, close === -1 ? undefined : close));
  }
  return out;
}

test("[page-11] the import check's counts are said by a region a screen reader announces (source check)", () => {
  const upload = page("upload", "page.tsx");
  assert.ok(upload.includes('"Valid rows"'), "the counts were not found");
  // On the live code the two announced regions hold "Reading and checking the
  // file..." and the finished import; the preview's counts are only shown.
  assert.ok(announcedContents(upload).some((c) => /checked\b|good\.length|Valid rows/.test(c)), "the valid, wrong and duplicate counts are not announced");
});

test("[page-11] the register's 'N of M records' count is said by a region a screen reader announces (source check)", () => {
  const records = page("records", "page.tsx");
  assert.ok(records.includes("{rows.length}</strong> of"), "the count was not found");
  assert.ok(announcedContents(records).some((c) => /rows\.length/.test(c)), "the filter count is not announced");
});

test("[page-11] the chosen source is marked for a screen reader, not by a colour alone (source check)", () => {
  const sources = page("sources", "page.tsx");
  assert.match(sources, /aria-(current|selected|pressed)=\{selected\?\.id === r\.id/, "the chosen source is marked by a background colour only");
});
