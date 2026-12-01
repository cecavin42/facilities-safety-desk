// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-forms-error-summary.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: page-07. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Left out here (needs a helper the quality pass created; the row has other proof): "typing into a field listed in the summary"
// Left out here (needs a helper the quality pass created; the row has other proof): "a corrected field leaves the summary"
// frontend-a11y#7: after a failed save, the error summary (role="alert") was
// rebuilt from the live errors on every keystroke. "Description must be 20 to
// 2,000 characters (it is 5)" became "(it is 6)", so a screen reader re-read
// the whole alert at each letter typed. The summary now keeps the messages of
// the last save attempt and only drops a field once it is corrected.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

test("[page-07] the alert is drawn from the summary, not the live errors", () => {
  const source = readFileSync(
    path.join(__dirname, "..", "..", "..", "src", "components", "IncidentReportForm.tsx"),
    "utf8",
  );
  assert.ok(source.includes("errorSummary(summary, errors)"), "the summary is not built with errorSummary(summary, errors)");
  assert.ok(!source.includes("{FIELD_LABELS[name]}: {errors[name]}"), "the summary still shows the live message");
});
