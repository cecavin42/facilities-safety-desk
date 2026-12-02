// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-forms-report-header.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: page-17. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// frontend-a11y#21: the New report header put its label, heading and
// description straight into .page-header, a flex row, so at 1280px "Fields
// marked * are required." sat small and pale at the far right of the page.
// They are now wrapped in one block, as PageHeader does, and read top to
// bottom above the form.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const form = readFileSync(
  path.join(__dirname, "..", "..", "src", "components", "IncidentReportForm.tsx"),
  "utf8",
);

test("[page-17] the header's label, heading and description sit in one block", () => {
  const start = form.indexOf('<header className="page-header report-page-header">');
  assert.ok(start > 0, "no report page header");
  const header = form.slice(start, form.indexOf("</header>", start));
  const inner = header
    .slice(header.indexOf(">") + 1)
    .replace(/\{\/\*[^]*?\*\/\}/g, "")
    .trimStart();
  assert.ok(inner.startsWith("<div"), "the header's first child is not a wrapping block");
  const block = inner.slice(0, inner.indexOf("</div>"));
  assert.match(block, /Incident reporting/);
  assert.match(block, /<h1/);
  assert.match(block, /Fields marked/);
});
