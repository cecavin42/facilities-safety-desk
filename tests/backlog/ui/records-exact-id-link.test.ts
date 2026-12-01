// Written by Claude (fix-ux-401, Nov 30, 2026). Finding ux-401: an Overview
// "Recent reports" row names one report, but its link searched the register
// for the id as free text, so R-1 also listed R-10 to R-19 and any report whose
// description mentions R-1. Fixtures are invented (Northfield, 1979).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { EMPTY_FILTERS, applyFilters } from "../../../src/lib/record-view";
import type { IncidentRecord } from "../../../src/lib/options";

const src = (...parts: string[]) =>
  readFileSync(path.join(__dirname, "..", "..", "..", "src", ...parts), "utf8");

const row = (id: string, description: string): IncidentRecord => ({
    id,
    createdAt: "1979-03-01T08:00:00.000Z",
    status: "Open",
    eventDate: "1979-03-01",
    eventTime: "08:00",
    location: "Loading dock",
    buildingName: "Northfield Annex",
    shift: "Day",
    eventType: "Near miss",
    severity: "None",
    daysAway: null,
    equipment: "None",
    description,
    immediateAction: "Area roped off.",
    reporterName: "Northfield Tester",
    reporterEmail: "tester@northfield.example",
  });

const records = [
  row("R-1", "Pallet slipped at the Northfield dock."),
  row("R-4", "Follow-up to R-1: same dock."),
  row("R-10", "Ladder wobble."),
  row("R-11", "Spill near bay 2."),
];

test("[ux-401] an exact-id filter returns only that report", () => {
  const found = applyFilters(records, { ...EMPTY_FILTERS, id: "R-1" });
  assert.deepEqual(
    found.map((r) => r.id),
    ["R-1"],
  );
});

test("[ux-401] an exact-id filter for an id not on the register returns nothing", () => {
  assert.equal(applyFilters(records, { ...EMPTY_FILTERS, id: "R-2" }).length, 0);
});

test("[ux-401] guard: free-text search is unchanged and still matches by substring", () => {
  const found = applyFilters(records, { ...EMPTY_FILTERS, search: "R-1" });
  assert.deepEqual(
    found.map((r) => r.id).sort(),
    ["R-1", "R-10", "R-11", "R-4"],
  );
  assert.equal(applyFilters(records, { ...EMPTY_FILTERS }).length, 4);
});

test("[ux-401] the Overview recent-report link opens that report by exact id", () => {
  const dash = src("components", "Dashboard.tsx");
  assert.match(dash, /href=\{`\/records\?id=\$\{encodeURIComponent\(r\.id\)\}`\}/);
  assert.doesNotMatch(dash, /\/records\?q=/);
});

test("[ux-401] the register reads ?id= as an exact-id filter and opens that card", () => {
  const page = src("app", "(workspace)", "records", "page.tsx");
  assert.match(page, /query\.get\("id"\)/);
  assert.match(page, /id: id\.slice\(0, 40\)/);
  assert.match(page, /useState\(initiallyOpen\)/);
  // guard: ?q= free-text search from the URL still works
  assert.match(page, /search: q\.slice\(0, 120\)/);
});
