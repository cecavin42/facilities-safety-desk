// Written by Claude (fix-cost-207, Nov 30, 2026). Backlog row page-16, finding cost-207.
// The Overview footer said "Last updated <date>", but the date was new Date()
// at module level in (workspace)/page.tsx: when the server process loaded the
// page code, not anything about the records. The footer must instead say when
// the records on screen last came from the server.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { freshnessLabel } from "../../../src/lib/freshness";

const src = (...parts: string[]) =>
  readFileSync(path.join(__dirname, "..", "..", "..", "src", ...parts), "utf8");

test("[page-16] before the first good load the footer claims no date at all", () => {
  const label = freshnessLabel(null);
  assert.doesNotMatch(label, /last updated/i);
  assert.doesNotMatch(label, /\d/);
  assert.match(label, /not loaded/i);
});

test("[page-16] after a good load the footer gives the load time on the organisation's clock", () => {
  // Invented: 6:30 PM on March 1, 1979 in Northfield's Central time is already
  // March 2 by UTC.
  const at = new Date("1979-03-02T00:30:00Z");
  assert.equal(
    freshnessLabel(at, "America/Chicago"),
    "Records last loaded from the server at 6:30 PM",
  );
  // The default clock is the organisation's (Central), not the server's.
  assert.equal(freshnessLabel(at), "Records last loaded from the server at 6:30 PM");
});

test("[page-16] the label follows the data: a later load gives a later time", () => {
  const first = freshnessLabel(new Date("1979-03-02T00:30:00Z"));
  const later = freshnessLabel(new Date("1979-03-02T02:05:00Z"));
  assert.notEqual(first, later);
  assert.match(later, /8:05 PM/);
});

test("[page-16] the Overview page no longer stamps the server's start date", () => {
  const page = src("app", "(workspace)", "page.tsx");
  assert.doesNotMatch(page, /new Date\(/);
  assert.doesNotMatch(page, /lastUpdated/);
});

test("[page-16] the footer reads the store's load time, not a fixed prop", () => {
  const dash = src("components", "Dashboard.tsx");
  assert.doesNotMatch(dash, /Last updated \{lastUpdated\}/);
  assert.match(dash, /freshnessLabel\(loadedAt\)/);
  const store = src("lib", "store.ts");
  assert.match(store, /setLoadedAt\(new Date\(\)\)/);
  assert.match(store, /\bloadedAt,/);
});

// Guards: what must not change.
test("[page-16 guard] the footer still names the server-saved register and its scope", () => {
  const dash = src("components", "Dashboard.tsx");
  assert.match(dash, /Server-saved records/);
  assert.match(dash, /Shared register/);
  assert.match(dash, /Your reports only/);
});

test("[page-16 guard] the Overview page still renders the Dashboard", () => {
  const page = src("app", "(workspace)", "page.tsx");
  assert.match(page, /<Dashboard\b/);
});
