// ux-304 (backlog row page-08), written by Claude, Nov 30, 2026.
// A failed save ("Report not saved.") was drawn above the long report form,
// while the Save button sits at the foot of section 3. A sighted person who
// pressed Save saw only the button text change back. The message now sits
// just above the Save button. Guards: it stays one role="alert" block with
// the same words, the validation summary stays above the form, and the Save
// button keeps its disabled rule. The test reads the source only; it needs
// no record data (no real names, phones or documents).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const form = readFileSync(
  path.join(__dirname, "..", "..", "..", "src", "components", "IncidentReportForm.tsx"),
  "utf8",
);

const SAVE_ALERT = "<strong>Report not saved.</strong> {saveError}";

test("[ux-304] 'Report not saved.' is drawn between the last section and the Save button", () => {
  const alert = form.indexOf(SAVE_ALERT);
  const lastSection = form.indexOf('id="reporter"');
  const submit = form.indexOf('type="submit"');
  assert.ok(alert > 0, "the save error block is missing");
  assert.ok(lastSection > 0 && submit > lastSection, "the form layout changed; update this test");
  assert.ok(
    alert > lastSection && alert < submit,
    "the save error is not next to the Save button (it is drawn above the form)",
  );
});

test("[ux-304] guard: the save error is shown once, still as an alert, with the same words", () => {
  const first = form.indexOf(SAVE_ALERT);
  assert.equal(form.indexOf("Report not saved.", first + SAVE_ALERT.length), -1, "the save error is shown twice");
  const block = form.slice(form.lastIndexOf("{saveError && (", first), first);
  assert.ok(block.includes('role="alert"'), "the save error lost role=\"alert\"");
  assert.ok(
    form.includes("Could not save your report. Your entries are still here; please try again."),
    "the fallback save message changed",
  );
});

test("[ux-304] guard: the validation summary still sits above the form, and Save keeps its disabled rule", () => {
  const summary = form.indexOf("{!!invalidFields.length && (");
  const formStart = form.indexOf("<form");
  assert.ok(summary > 0 && summary < formStart, "the validation summary moved");
  assert.ok(form.includes("disabled={!ready || saving}"), "the Save button's disabled rule changed");
});
