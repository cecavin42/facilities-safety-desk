import { parseCsv } from "./csv";
import { CSV_HEADER } from "./export";
import {
  MAX_IMPORT_ROWS,
  MAX_JSON_BYTES,
  importRequestBody,
} from "./import-limits";
import type { NewIncident } from "./data-types";
import { FORM_FIELDS, type ReportInput } from "./options";
import { validateReport } from "./validation";

export type CheckedImport = {
  fileName: string;
  good: NewIncident[];
  bad: { row: number; reasons: string[] }[];
  error?: string;
  ignoredColumns?: string[];
};

// Keeps a message readable when a header has thousands of stray columns.
function listNames(names: string[], max = 10): string {
  const shown = names.slice(0, max).join(", ");
  return names.length > max
    ? `${shown} and ${names.length - max} more`
    : shown;
}

// A spreadsheet program rewrites dates and times when it saves a CSV. Excel in
// the United States turns 2026-11-05 into 11/5/2026 and 08:30 into 8:30 or
// 8:30:00 AM, so a template that was opened and saved once failed on every
// row. The import reads those forms and stores the form's own (YYYY-MM-DD and
// 24-hour HH:MM). The order is month/day/year; a value it cannot read is left
// as typed, so the shared validation names it.
export function spreadsheetDate(value: string): string {
  const m = value.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/);
  if (!m) return value;
  const year = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${year}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}

export function spreadsheetTime(value: string): string {
  const m = value
    .trim()
    .match(/^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?(?:\s*([ap])\.?m\.?)?$/i);
  if (!m) return value;
  let hour = Number(m[1]);
  if (m[3]) {
    if (hour < 1 || hour > 12) return value;
    hour = (hour % 12) + (m[3].toLowerCase() === "p" ? 12 : 0);
  }
  if (hour > 23) return value;
  return `${String(hour).padStart(2, "0")}:${m[2]}`;
}

const DATE_FORMS =
  "Date must be a real date written as YYYY-MM-DD or month/day/year, for example 2026-11-05 or 11/5/2026.";

// The shared rules keep a days-away number only for "Days away from work" and
// a building name only for "Inside a campus building". A file may hold them
// for other rows; such a row is listed to correct so no value is lost unseen.
function droppedValues(input: ReportInput): string[] {
  const value = (k: keyof ReportInput) => (input[k] ?? "").trim();
  const reasons: string[] = [];
  if (value("daysAway") && value("severity") !== "Days away from work")
    reasons.push(
      `Days away from work (${value("daysAway")}) is kept only when the severity is Days away from work. Clear it or change the severity.`,
    );
  if (value("buildingName") && value("location") !== "Inside a campus building")
    reasons.push(
      `Building name (${value("buildingName")}) is kept only when the location is Inside a campus building. Clear it or change the location.`,
    );
  return reasons;
}

export function checkIncidentCsv(
  fileName: string,
  text: string,
): CheckedImport {
  const failure = (error: string): CheckedImport => ({
    fileName,
    good: [],
    bad: [],
    error,
  });
  let rows: string[][];
  try {
    rows = parseCsv(text);
  } catch (error) {
    return failure(
      error instanceof Error ? error.message : "Could not read this CSV.",
    );
  }
  const nonempty = (row: string[]) => row.some((cell) => cell.trim() !== "");
  const headerIndex = rows.findIndex(nonempty);
  if (headerIndex < 0) return failure("The file has no data rows.");
  const header = rows[headerIndex].map((h) => h.trim());
  // One pass with Sets: indexOf per column was quadratic and froze the tab on
  // a very wide header (robustness-101).
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const h of header) {
    if (!h) continue;
    if (seen.has(h)) repeated.add(h);
    else seen.add(h);
  }
  const duplicates = [...repeated];
  if (duplicates.length)
    return failure(
      `Repeated column names: ${listNames(duplicates)}. Keep each column once.`,
    );
  const missing = CSV_HEADER.filter((c) => !header.includes(c));
  if (missing.length)
    return failure(
      `The header is missing these column names: ${missing.join(", ")}.`,
    );
  // An empty-named column (often a trailing comma) is ignored only when no data
  // row has a value under it; otherwise it is refused and named by position.
  const unnamedWithData = header
    .map((h, i) => ({ h, i }))
    .filter(
      ({ h, i }) =>
        h === "" &&
        rows.slice(headerIndex + 1).some((r) => (r[i] ?? "").trim() !== ""),
    )
    .map(({ i }) => `an unnamed column (column ${i + 1})`);
  const ignoredColumns = header.filter(
    (c) => c !== "" && !CSV_HEADER.includes(c as (typeof CSV_HEADER)[number]),
  );
  const unknown = [
    ...ignoredColumns.filter(
      (c) => !["id", "status", "createdAt", "updatedAt", "enteredBy"].includes(c),
    ),
    ...unnamedWithData,
  ];
  if (unknown.length)
    return failure(
      `Unrecognized columns: ${listNames(unknown)}. Use the template column names so no data is silently discarded.`,
    );
  const dataRows = rows
    .slice(headerIndex + 1)
    .map((cells, i) => ({ cells, row: headerIndex + i + 2 }))
    .filter((r) => nonempty(r.cells));
  if (!dataRows.length) return failure("The file has no data rows.");
  if (dataRows.length > MAX_IMPORT_ROWS)
    return failure(`The file has more than ${MAX_IMPORT_ROWS} data rows.`);
  const good: NewIncident[] = [];
  const bad: CheckedImport["bad"] = [];
  for (const { cells, row } of dataRows) {
    if (cells.length !== header.length) {
      bad.push({
        row,
        reasons: [
          `Expected ${header.length} columns but found ${cells.length}. Check commas and quotation marks.`,
        ],
      });
      continue;
    }
    const input: ReportInput = {};
    CSV_HEADER.forEach((c) => {
      input[c] = cells[header.indexOf(c)];
    });
    input.eventDate = spreadsheetDate(input.eventDate ?? "");
    input.eventTime = spreadsheetTime(input.eventTime ?? "");
    const result = validateReport(input);
    const dropped = droppedValues(input);
    if (result.ok && !dropped.length) good.push(result.record);
    else {
      // The form only ever sends YYYY-MM-DD; a file may hold either form.
      if (!result.ok && result.errors.eventDate?.startsWith("Date must be a real date"))
        result.errors.eventDate = DATE_FORMS;
      bad.push({
        row,
        reasons: [...(result.ok ? [] : Object.values(result.errors)), ...dropped],
      });
    }
  }
  // A UUID is always 36 characters; allowDuplicates false is the longer body.
  const bytes = new TextEncoder().encode(
    importRequestBody(good, false, "0".repeat(36)),
  ).length;
  if (bytes > MAX_JSON_BYTES)
    return failure(
      "These records are too large for one import. Split the CSV into smaller files.",
    );
  return { fileName, good, bad, ignoredColumns };
}

/** The one sentence the import page's lasting status region says, so a
 *  screen reader hears the check and the import (WCAG 4.1.3). A refused file
 *  is said by its own alert. */
export function importStatus({
  checked,
  duplicateCount,
  loading,
  completed,
}: {
  checked: CheckedImport | null;
  duplicateCount: number;
  loading: boolean;
  completed: { count: number; skipped: number } | null;
}): string {
  if (loading) return "Reading and checking the file…";
  if (completed)
    return `${completed.count} ${completed.count === 1 ? "report" : "reports"} imported. ${completed.skipped} duplicate or invalid rows were skipped.`;
  if (!checked || checked.error) return "";
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return `${checked.fileName} checked: ${plural(checked.good.length, "valid row", "valid rows")}, ${plural(checked.bad.length, "needs correction", "need correction")}, ${plural(duplicateCount, "exact duplicate", "exact duplicates")}.`;
}

function fingerprint(record: NewIncident) {
  return JSON.stringify(
    FORM_FIELDS.map((field) =>
      typeof record[field] === "string" ? record[field].trim() : record[field],
    ),
  );
}
export function planImport(
  incoming: NewIncident[],
  existing: NewIncident[],
) {
  const seen = new Set(existing.map(fingerprint));
  const records: NewIncident[] = [];
  let duplicateCount = 0;
  for (const record of incoming) {
    const key = fingerprint(record);
    if (seen.has(key)) duplicateCount++;
    else {
      seen.add(key);
      records.push(record);
    }
  }
  return { records, duplicateCount };
}
