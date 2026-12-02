// Written by Claude (big run, task fix-efficiency-403, Nov 30, 2026).
// Finding efficiency-403: the import preview measured
// JSON.stringify({ records, requestId }), but the store sends
// { records, allowDuplicates, requestId }, 23 or 24 bytes more. A CSV whose
// valid rows landed just under the limit was shown as ready, then the server
// answered "Request is too large." The preview must measure the same body.
// Invented fixtures only (Northfield, 555-01xx).
import test from "node:test";
import assert from "node:assert/strict";
import { checkIncidentCsv } from "../../../src/lib/incident-import";
import { MAX_JSON_BYTES } from "../../../src/lib/import-limits";
import { validateReport } from "../../../src/lib/validation";
import { CSV_HEADER } from "../../../src/lib/export";
import { toCsv } from "../../../src/lib/csv";
import type { NewIncident } from "../../../src/lib/data-types";

const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174000";
const bytes = (s: string) => new TextEncoder().encode(s).length;
// The exact body store.ts importRecords posts to /api/import (worst case: allowDuplicates false).
const sentBytes = (records: NewIncident[]) =>
  bytes(JSON.stringify({ records, allowDuplicates: false, requestId: REQUEST_ID }));
// The smaller body the preview used to measure.
const oldPreviewBytes = (records: NewIncident[]) =>
  bytes(JSON.stringify({ records, requestId: REQUEST_ID }));

const eventDate = new Date(Date.now() - 25 * 86_400_000).toISOString().slice(0, 10);
const PAD = "Northfield dock note, call 555-0142. ";
function description(length: number) {
  return PAD.repeat(Math.ceil(length / PAD.length)).slice(0, length).trimEnd().padEnd(length, "x");
}
function row(descLength: number) {
  const fields: Record<string, string> = {
    eventDate,
    eventTime: "",
    location: "Loading dock",
    buildingName: "",
    shift: "Day",
    eventType: "Near miss",
    severity: "None",
    daysAway: "",
    equipment: "Forklift",
    description: description(descLength),
    immediateAction: "",
    reporterName: "Pat Northfield",
    reporterEmail: "pat@northfield.test",
  };
  return CSV_HEADER.map((c) => fields[c]);
}
function record(cells: string[]): NewIncident {
  const input = Object.fromEntries(CSV_HEADER.map((c, i) => [c, cells[i]]));
  const result = validateReport(input);
  assert.ok(result.ok, "fixture row must be valid");
  return result.record;
}

// Builds valid rows whose measured body is exactly `target` bytes.
function rowsMeasuring(target: number, measure: (r: NewIncident[]) => number) {
  const full = record(row(2000));
  const one = measure([full]);
  const perRow = measure([full, full]) - one;
  const lengths = Array<number>(1 + Math.ceil((target - one) / perRow)).fill(2000);
  const recordsFor = () => lengths.map((n) => record(row(n)));
  let excess = one + (lengths.length - 1) * perRow - target;
  for (let i = lengths.length - 1; excess > 0 && i >= 0; i--) {
    const cut = Math.min(excess, lengths[i] - 20);
    lengths[i] -= cut;
    excess -= cut;
  }
  const records = recordsFor();
  assert.equal(measure(records), target, "fixture size");
  return { csv: toCsv(CSV_HEADER, lengths.map(row)), records };
}

test("[efficiency-403] a file whose sent import body is over the limit is refused in the preview", () => {
  const { csv, records } = rowsMeasuring(MAX_JSON_BYTES - 10, oldPreviewBytes);
  assert.ok(sentBytes(records) > MAX_JSON_BYTES, "the body the store sends is over the server limit");
  const checked = checkIncidentCsv("northfield.csv", csv);
  assert.match(checked.error ?? "", /too large for one import/);
  assert.equal(checked.good.length, 0);
});

test("[efficiency-403 guard] a file whose sent body is exactly at the limit still passes", () => {
  const { csv, records } = rowsMeasuring(MAX_JSON_BYTES, sentBytes);
  const checked = checkIncidentCsv("northfield.csv", csv);
  assert.equal(checked.error, undefined);
  assert.equal(checked.good.length, records.length);
  assert.deepEqual(checked.bad, []);
});

test("[efficiency-403 guard] one byte over the sent-body limit is refused with the same message", () => {
  const { csv } = rowsMeasuring(MAX_JSON_BYTES + 1, sentBytes);
  const checked = checkIncidentCsv("northfield.csv", csv);
  assert.equal(
    checked.error,
    "These records are too large for one import. Split the CSV into smaller files.",
  );
});
