// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-forms-save-error-placement.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: page-08. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// frontend-a11y#8: a failed save was reported only at the top of the page,
// out of sight of the Save button at the foot of the long form; a failed
// status change in the register was reported above the list, away from the
// open record. Each message now sits next to the control that was used.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const src = (...parts: string[]) =>
  readFileSync(path.join(__dirname, "..", "..", "src", ...parts), "utf8");

test("[page-08] the report form shows 'Report not saved' just above the Save button", () => {
  const form = src("components", "IncidentReportForm.tsx");
  const alert = form.indexOf("<strong>Report not saved.</strong>");
  const lastSection = form.indexOf('id="reporter"');
  const submit = form.indexOf('type="submit"');
  assert.ok(alert > 0, "the save error block is missing");
  assert.equal(form.indexOf("<strong>Report not saved.</strong>", alert + 1), -1, "the save error is shown twice");
  assert.ok(alert > lastSection && alert < submit, "the save error is not between the last section and the Save button");
});

test("[page-08] the register shows a failed status change inside the open record", () => {
  const page = src("app", "(workspace)", "records", "page.tsx");
  const cardEnd = page.indexOf("export default function RecordsPage");
  const statusSelect = page.indexOf("Status of {r.id}");
  const alert = page.indexOf('role="alert"');
  assert.ok(alert > statusSelect && alert < cardEnd, "the status error is not inside the record card");
  assert.equal(page.indexOf('role="alert"', alert + 1), -1, "a second status alert remains above the list");
});
