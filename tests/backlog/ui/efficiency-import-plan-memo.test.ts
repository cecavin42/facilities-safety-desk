// Written by Claude (big run, task fix-efficiency-402, Nov 30, 2026).
// Finding efficiency-402: the import preview on the upload page ran
// planImport(checked.good, records) in the component body, so every render
// (duplicates checkbox, saving, message) fingerprinted every loaded record
// again. The plan is now kept with useMemo and rebuilt only when the checked
// file or the loaded records change. A store refresh still brings a new
// records array, so the plan is rebuilt once per refresh (new data must be
// checked again for duplicates); that part is by design.
// The repo has no DOM renderer, so the page part is a source check; the
// planImport guards below run the real function on invented records.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { planImport } from "../../../src/lib/incident-import";
import type { NewIncident } from "../../../src/lib/data-types";
import type { IncidentRecord } from "../../../src/lib/options";

const page = () =>
  readFileSync(
    path.join(__dirname, "..", "..", "..", "src", "app", "(workspace)", "upload", "page.tsx"),
    "utf8",
  );

test("[efficiency-402] the upload page keeps the import plan in useMemo keyed on the file and the records", () => {
  const src = page().replace(/\s+/g, " ");
  assert.match(src, /import \{[^}]*\buseMemo\b[^}]*\} from "react"/);
  assert.match(
    src,
    /useMemo\( ?\(\) => \(?checked \? planImport\(checked\.good, records\) : [A-Z_]+\)?, \[checked, records\],? ?\)/,
  );
  // No bare planImport call left in the component body.
  assert.equal(src.match(/planImport\(/g)?.length, 1);
});

const incident = (description: string): NewIncident =>
  ({
    eventDate: "1979-03-14",
    eventTime: "",
    location: "Loading dock",
    buildingName: "",
    shift: "Day",
    eventType: "Injury",
    severity: "First aid only",
    daysAway: null,
    equipment: "Forklift",
    description,
    immediateAction: "",
    reporterName: "Pat Northfield",
    reporterEmail: "pat@northfield.test",
  }) as unknown as NewIncident;

test("[efficiency-402 guard] planImport still skips rows already in the register and repeated rows", () => {
  const a = incident("Northfield dock: a crate slipped, call 555-0101.");
  const b = incident("Northfield shop: a guard was missing on the saw.");
  const existing = [{ ...a, id: "r-1979-1" } as unknown as IncidentRecord];
  const plan = planImport([a, b, b], existing);
  assert.equal(plan.duplicateCount, 2);
  assert.deepEqual(plan.records, [b]);
});

test("[efficiency-402 guard] the preview still counts all rows when duplicates are allowed", () => {
  const src = page().replace(/\s+/g, " ");
  assert.match(src, /allowDuplicates \? \(checked\?\.good\.length \?\? 0\) : plan\.records\.length/);
});
