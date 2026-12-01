// Backlog row page-13 (finding ux-305): choosing Hospitalization inserted the
// TOSHA 24-hour reminder as a plain block with no role="status" or aria-live,
// so a screen-reader user who chose it heard nothing. The reminder now fills a
// status region that stays mounted in the form. Written by Claude (fix-ux-305,
// Nov 30, 2026) after forrest/quality-pass 41441c6. Invented fixtures only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import IncidentReportForm from "../../../src/components/IncidentReportForm";

const FILE = path.join(__dirname, "..", "..", "..", "src", "components", "IncidentReportForm.tsx");
const source = readFileSync(FILE, "utf8");

// A fresh form: no severity chosen yet (invented Northfield test store).
const page = renderToStaticMarkup(
  createElement(IncidentReportForm, {
    ready: true,
    draftKey: "northfield.test-draft.1979",
    onSave: async () => "NF-1979-0101",
    storageDescription: "Northfield test records (555-0101)",
  }),
);

test("[page-13 guard] a fresh form does not show the TOSHA reminder", () => {
  assert.ok(!page.includes("TOSHA within"), "the reminder shows before Hospitalization is chosen");
});

test("[page-13 guard] the reminder wording is unchanged", () => {
  const flat = source.replace(/\s+/g, " ");
  assert.match(flat, /reported to TOSHA within 24 hours \(a work-related death within 8 hours\)/);
  assert.match(flat, /0800-01-03-\.05\(1\)\(a\)/);
  assert.match(flat, /This app does not file the report for you\./);
});

test("[page-13] the reminder's status region is mounted before Hospitalization is chosen", () => {
  // Rendered empty: a live region must exist before its text arrives, or
  // screen readers do not announce the text when it is inserted.
  assert.match(page, /<div[^>]*role="status"[^>]*class="sr-only"[^>]*><\/div>|<div[^>]*class="sr-only"[^>]*role="status"[^>]*><\/div>/, "no empty status region for the reminder in a fresh form");
});

test("[page-13] the reminder text sits inside that always-mounted status region (source check)", () => {
  const at = source.indexOf("reported to TOSHA within 24 hours");
  assert.ok(at > 0, "no TOSHA reminder");
  const role = source.lastIndexOf('role="status"', at);
  assert.ok(role > 0, "the reminder is not inside a status region");
  const open = source.lastIndexOf("<div", role);
  const between = source.slice(open, at);
  assert.equal((between.match(/<\/div>/g) ?? []).length, 0, "the status region closes before the reminder text");
  assert.ok(!/&&\s*\(\s*$/.test(source.slice(0, open)), "the status region is mounted only for Hospitalization");
  assert.match(between, /values\.severity === "Hospitalization"/, "the region's content does not depend on the severity");
});
