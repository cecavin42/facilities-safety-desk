import { downloadText, toCsv } from "./csv";
import { api } from "./client-api";
import { FIELD_LABELS, FORM_FIELDS, type IncidentRecord } from "./options";

export const CSV_HEADER = [...FORM_FIELDS];

export function recordsToCsv(records: IncidentRecord[]): string {
  // A Safety manager's copy also says which account filed each report.
  const withAccount = records.some((r) => r.enteredBy !== undefined);
  const header = ["id", "status", "createdAt", ...FORM_FIELDS];
  if (withAccount) header.push("enteredBy");
  return toCsv(
    header,
    records.map((r) => [
      r.id,
      r.status,
      r.createdAt,
      ...FORM_FIELDS.map((f) => r[f] ?? ""),
      ...(withAccount ? [r.enteredBy ?? ""] : []),
    ]),
  );
}

function daysAgo(n: number) {
  return new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
}

export function templateCsv(): string {
  return toCsv(CSV_HEADER, [
    [daysAgo(20), "08:30", "Loading dock", "", "Day", "Near miss", "None", "", "Forklift", "Forklift reversed toward a worker who stepped behind it.", "Spotter added.", "Pat Lee", "pat.lee@example.edu"],
    [daysAgo(75), "", "Inside a campus building", "Science Hall", "Evening", "Injury", "Days away from work", "3", "Ladder", "Worker fell from the second step of a ladder and sprained an ankle.", "", "Jo Kim", "jo.kim@example.edu"],
  ]);
}

export const COLUMN_HELP = FORM_FIELDS.map((f) => `${f} (${FIELD_LABELS[f]})`).join(", ");

// safety-501: the file holds reporters' names, e-mails and injury details, so
// each export is written to the audit log before the download starts.
export const EXPORT_NOTICE =
  "The file holds names, e-mails and injury details; store it securely.";
export async function exportRecords(
  filename: string,
  records: IncidentRecord[],
  from: "records" | "reports",
) {
  await api("/api/records/export-log", {
    method: "POST",
    body: JSON.stringify({ count: records.length, from }),
  });
  downloadText(filename, recordsToCsv(records));
}
