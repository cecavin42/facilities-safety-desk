// Written by Claude (big run, fix-ux-311, Nov 30, 2026). Backlog row: page-11.
// Finding ux-311: after a CSV file is checked, the preview with "Valid rows",
// "Need correction" and "Exact duplicates" appeared with no live region. The
// only status ("Reading and checking the file") was unmounted when loading
// ended, so a screen-reader user never heard the counts (WCAG 4.1.3).
// The page now keeps one status region mounted that says the check in one
// sentence. Repair reused from QP 7310540 (upload page part only).
// Invented fixtures: Northfield, 555-01xx, 1979.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import * as incidentImport from "../../../src/lib/incident-import";
import { checkIncidentCsv } from "../../../src/lib/incident-import";
import { CSV_HEADER } from "../../../src/lib/export";
import { toCsv } from "../../../src/lib/csv";

const uploadPage = () =>
  readFileSync(
    path.join(__dirname, "..", "..", "..", "src", "app", "(workspace)", "upload", "page.tsx"),
    "utf8",
  );

function daysAgo(n: number) {
  const day = new Date(Date.now() - (20 + n) * 86_400_000);
  return day.toISOString().slice(0, 10);
}
function row(fields: Record<string, string>) {
  const all: Record<string, string> = {
    eventDate: daysAgo(5),
    eventTime: "",
    location: "Loading dock",
    buildingName: "",
    shift: "Day",
    eventType: "Injury",
    severity: "First aid only",
    daysAway: "",
    equipment: "Forklift",
    description: "A worker at Northfield strained a wrist lifting a 1979 filing cabinet; call 555-0142.",
    immediateAction: "",
    reporterName: "Pat Northfield",
    reporterEmail: "pat@northfield.test",
    ...fields,
  };
  return CSV_HEADER.map((c) => all[c]);
}

type StatusFn = (input: {
  checked: incidentImport.CheckedImport | null;
  duplicateCount: number;
  loading: boolean;
  completed: { count: number; skipped: number } | null;
}) => string;
const importStatus = (incidentImport as unknown as { importStatus?: StatusFn }).importStatus;

test("[page-11] the check of a Northfield file is said in one sentence with its counts", () => {
  const checked = checkIncidentCsv(
    "northfield.csv",
    toCsv(CSV_HEADER, [
      row({}),
      row({ equipment: "Ladder" }),
      row({ equipment: "Pallet jack" }),
      row({ severity: "Not a severity" }),
    ]),
  );
  assert.equal(checked.good.length, 3);
  assert.equal(checked.bad.length, 1);
  assert.equal(typeof importStatus, "function", "no importStatus sentence for the status region");
  assert.equal(
    importStatus!({ checked, duplicateCount: 0, loading: false, completed: null }),
    "northfield.csv checked: 3 valid rows, 1 needs correction, 0 exact duplicates.",
  );
  assert.equal(
    importStatus!({ checked: null, duplicateCount: 0, loading: true, completed: null }),
    "Reading and checking the file…",
  );
  assert.equal(
    importStatus!({ checked, duplicateCount: 0, loading: false, completed: { count: 3, skipped: 1 } }),
    "3 reports imported. 1 duplicate or invalid rows were skipped.",
  );
});

test("[page-11 guard] a refused file says nothing in the status region: its alert says it", () => {
  assert.equal(typeof importStatus, "function");
  const refused = checkIncidentCsv("northfield.csv", "");
  assert.ok(refused.error, "an empty file is refused");
  assert.equal(importStatus!({ checked: refused, duplicateCount: 0, loading: false, completed: null }), "");
});

test("[page-11] the upload page keeps one status region mounted for that sentence", () => {
  const page = uploadPage();
  const body = page.slice(page.indexOf("return ("));
  const region = body.match(/<p role="status" className="sr-only">\s*\{importStatus\(/);
  assert.ok(region, "no lasting status region with importStatus");
  assert.ok(!/&&\s*\($/.test(body.slice(0, region.index).trimEnd()), "the status region is mounted only sometimes");
  assert.equal((body.match(/role="status"/g) ?? []).length, 1, "a second status would read the same news twice");
});

test("[page-11 guard] errors are still alerts and the preview still shows the three counts", () => {
  const page = uploadPage();
  assert.ok((page.match(/role="alert"/g) ?? []).length >= 2, "the error alerts must stay");
  for (const label of ["Valid rows", "Need correction", "Exact duplicates"]) {
    assert.ok(page.includes(`"${label}"`), `the preview lost "${label}"`);
  }
});
