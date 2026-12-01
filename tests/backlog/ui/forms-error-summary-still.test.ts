// ux-303 / backlog row page-07, written by Claude (Nov 30, 2026).
// After a failed save the error summary (role="alert") was rebuilt from the
// live errors on every keystroke: "Description must be 20 to 2,000 characters
// (it is 5)" became "(it is 6)", so a screen reader re-read the whole alert at
// each letter typed. The summary must keep the messages of the last save
// attempt and only drop a field once that field is corrected.
// Fixtures are invented (Northfield, 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import * as form from "../../../src/components/IncidentReportForm";
import { validateReport } from "../../../src/lib/validation";

const base = {
  eventDate: "1979-03-02",
  location: "Loading dock",
  shift: "Day",
  eventType: "Near miss",
  severity: "None",
  equipment: "Forklift",
  reporterName: "Northfield Reporter",
  reporterEmail: "reporter@northfield.example.test",
  reporterPhone: "555-0142",
};

function errorsFor(description: string, extra: Record<string, string> = {}) {
  const checked = validateReport({ ...base, ...extra, description }, "1979-03-10");
  return checked.ok ? {} : checked.errors;
}

type Summary = (atSave: Record<string, string>, current: Record<string, string>) => [string, string][];
function summaryHelper(): Summary {
  const helper = (form as Record<string, unknown>).errorSummary;
  assert.equal(typeof helper, "function", "IncidentReportForm has no errorSummary helper for the alert");
  return helper as Summary;
}

const source = readFileSync(
  path.join(__dirname, "..", "..", "..", "src", "components", "IncidentReportForm.tsx"),
  "utf8",
);

test("[ux-303] typing into a field listed in the summary does not change the summary text", () => {
  const errorSummary = summaryHelper();
  const atSave = errorsFor("Short");
  const typing = errorsFor("Short!");
  assert.match(atSave.description ?? "", /it is 5/);
  assert.match(typing.description ?? "", /it is 6/);
  assert.deepEqual(errorSummary(atSave, typing), [["description", atSave.description]]);
});

test("[ux-303] the alert is drawn from the save-time summary, not the live errors", () => {
  assert.ok(source.includes("errorSummary(summary, errors)"), "the summary is not built with errorSummary(summary, errors)");
  assert.ok(!source.includes("{FIELD_LABELS[name]}: {errors[name]}"), "the summary still shows the live message");
  assert.ok(/setSummary\(checked\.errors\)/.test(source), "a failed save does not record the summary");
});

// Guards: what must not change.
test("[ux-303 guard] a corrected field leaves the summary", () => {
  const errorSummary = summaryHelper();
  const atSave = errorsFor("Short");
  assert.deepEqual(errorSummary(atSave, errorsFor("Northfield forklift brushed a rack in 1979.")), []);
});

test("[ux-303 guard] other fields stay listed in form order with their save-time message", () => {
  const errorSummary = summaryHelper();
  const atSave = errorsFor("Short", { location: "" });
  const typing = errorsFor("Short!", { location: "" });
  const names = errorSummary(atSave, typing).map(([name]) => name);
  assert.ok(names.includes("description") && names.includes("location"), names.join(","));
  assert.deepEqual(errorSummary(atSave, typing), errorSummary(atSave, atSave));
});

test("[ux-303 guard] the summary is still an alert and the per-field message stays live", () => {
  assert.ok(source.includes('role="alert"'), "the error summary lost its alert role");
  assert.ok(/\{error\}/.test(source), "the message under each field no longer shows the live error");
});
