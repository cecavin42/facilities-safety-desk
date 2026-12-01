// robustness-101: a CSV with a very wide header must not freeze the import
// preview. The repeated-column check was quadratic and the error messages
// listed every column. Invented fixtures only (Northfield, 1979).
import { test } from "node:test";
import assert from "node:assert/strict";
import { toCsv } from "../../../src/lib/csv";
import { CSV_HEADER } from "../../../src/lib/export";
import { checkIncidentCsv } from "../../../src/lib/incident-import";

const wide = (count: number) =>
  Array.from({ length: count }, (_, i) => `northfield_1979_${i}`);

test("robustness-101: a 60,000-column header is refused quickly with a short message", () => {
  const csv = toCsv([...CSV_HEADER, ...wide(60_000)], []);
  const started = performance.now();
  const checked = checkIncidentCsv("northfield-wide.csv", csv);
  const elapsed = performance.now() - started;
  assert.match(checked.error!, /Unrecognized columns/);
  assert.ok(elapsed < 1500, `took ${Math.round(elapsed)} ms`);
  assert.ok(checked.error!.length < 1024, `message is ${checked.error!.length} chars`);
  assert.match(checked.error!, /and 59990 more/);
});

test("robustness-101: repeats far to the right are still found, with a short message", () => {
  const extra = wide(60_000);
  const csv = toCsv([...CSV_HEADER, ...extra, ...extra], []);
  const started = performance.now();
  const checked = checkIncidentCsv("northfield-repeats.csv", csv);
  const elapsed = performance.now() - started;
  assert.match(checked.error!, /^Repeated column names: northfield_1979_0, /);
  assert.ok(elapsed < 1500, `took ${Math.round(elapsed)} ms`);
  assert.ok(checked.error!.length < 1024, `message is ${checked.error!.length} chars`);
});

test("robustness-101 guard: short lists keep their exact wording", () => {
  const repeated = checkIncidentCsv(
    "northfield-dup.csv",
    toCsv([...CSV_HEADER, "description"], []),
  );
  assert.equal(
    repeated.error,
    "Repeated column names: description. Keep each column once.",
  );
  const unknown = checkIncidentCsv(
    "northfield-extra.csv",
    toCsv([...CSV_HEADER, "Northfield wing", "1979 code"], []),
  );
  assert.equal(
    unknown.error,
    "Unrecognized columns: Northfield wing, 1979 code. Use the template column names so no data is silently discarded.",
  );
});
