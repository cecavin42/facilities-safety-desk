// Backlog row priv-08 (finding ux-103, lens-privacy#14): the top-bar search was
// a plain GET form to /records with an input named q, so the words typed (often
// a person's name) went into the page address, the browser history of a shared
// PC and the host's request log. The search now hands its words to the register
// in memory and opens /records with no query string. Written by Claude (big run,
// task fix-ux-103, Nov 30, 2026) after forrest/quality-pass fccdf41's
// tests/quality-forms-top-search.test.ts. Source checks plus a unit check of the
// in-memory hand-over; not run in a browser (untested there).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SRC = path.join(__dirname, "..", "..", "..", "src");
const read = (...parts: string[]) => readFileSync(path.join(SRC, ...parts), "utf8");
const shell = read("components", "AppShell.tsx");
const form = shell.slice(
  shell.indexOf('className="global-search"') - 40,
  shell.indexOf("</form>"),
);
const page = read("app", "(workspace)", "records", "page.tsx");

test("priv-08: the top-bar search does not send its words in the address", () => {
  assert.ok(form.length > 40, "no top-bar search form");
  assert.ok(!/name="q"/.test(form), 'the search input is still named "q"');
  assert.ok(!/\?q=/.test(form), "the search still builds a ?q= address");
  assert.match(form, /onSubmit=/, "the search is not handled in the page");
  assert.match(form, /preventDefault\(\)/, "the browser's own submit is not stopped");
  assert.match(form, /setTopSearch\(/, "the words are not handed over in memory");
});

test("priv-08 guard: the search box keeps its role, label and 120-character cap", () => {
  assert.match(form, /role="search"/);
  assert.match(form, /aria-label="Search reports"/);
  assert.match(form, /maxLength=\{120\}/);
});

test("priv-08: the register takes the top-bar words from memory and clears them", () => {
  assert.match(page, /peekTopSearch\(\)/, "the register does not read the top-bar words");
  assert.match(page, /clearTopSearch\(\)/, "the register does not clear the words once used");
});

test("priv-08 guard: links such as /records?q=<record id> and ?status= still work", () => {
  assert.match(page, /query\.get\("q"\)/, "the register no longer reads q from links");
  assert.match(page, /query\.get\("status"\)/, "the register no longer reads status from links");
});

test("priv-08: the words are kept in memory once, trimmed and capped at 120 characters", async () => {
  const file = path.join(SRC, "lib", "top-search.ts");
  assert.ok(existsSync(file), "no in-memory hand-over module (src/lib/top-search.ts)");
  const m = await import(pathToFileURL(file).href);
  let calls = 0;
  const stop = m.subscribeTopSearch(() => calls++);
  const before = m.topSearchVersion();
  m.setTopSearch("  Dana Northfield 1979  ");
  assert.equal(m.peekTopSearch(), "Dana Northfield 1979");
  assert.equal(m.topSearchVersion(), before + 1);
  assert.equal(calls, 1);
  m.clearTopSearch();
  assert.equal(m.peekTopSearch(), "");
  assert.equal(m.topSearchVersion(), before + 1, "clearing must not remount the register");
  m.setTopSearch("5".repeat(200));
  assert.equal(m.peekTopSearch().length, 120);
  stop();
  m.setTopSearch("555-0142");
  assert.equal(calls, 2, "a listener still fires after unsubscribing");
  m.clearTopSearch();
});
