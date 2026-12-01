// ux-312 / rec-07: Excel's plain "CSV (Comma delimited)" saves in Windows-1252.
// Read as UTF-8 (file.text()), a curly apostrophe, an accent or a dash became
// U+FFFD and the row was imported with the damage and no warning.
// Invented fixtures only (Northfield, 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import * as csvLib from "../../../src/lib/csv";
import { toCsv } from "../../../src/lib/csv";
import { CSV_HEADER } from "../../../src/lib/export";
import { checkIncidentCsv } from "../../../src/lib/incident-import";

// A date safely in the past, so the row passes the date check.
const localDate = () => new Date(Date.now() - 20 * 86_400_000).toISOString().slice(0, 10);

type Reader = (file: Blob) => Promise<string>;
const readCsvFile = (csvLib as unknown as { readCsvFile?: Reader }).readCsvFile;

const description =
  "Northfield worker didn’t see the café cart – near miss; call 555-0142 (dock built 1979).";
const csv = toCsv(
  [...CSV_HEADER],
  [[localDate(), "08:30", "Loading dock", "", "Day", "Near miss", "None", "", "Forklift", description, "", "Northfield Reporter", "reporter@northfield.test"]],
);

// Windows-1252 bytes, made by hand: ASCII as is, and the three characters
// above as 0x92, 0xE9 and 0x96.
function windows1252(text: string) {
  const map: Record<string, number> = { "’": 0x92, "é": 0xe9, "–": 0x96 };
  return Uint8Array.from(Array.from(text), (c) => map[c] ?? c.charCodeAt(0));
}

test("ux-312: a Windows-1252 CSV is read with its characters intact", async () => {
  assert.equal(typeof readCsvFile, "function", "src/lib/csv.ts has no readCsvFile");
  const bytes = windows1252(csv);
  // The problem as it was: plain UTF-8 decoding damages the text.
  assert.equal(new TextDecoder().decode(bytes).includes("�"), true);
  const text = await readCsvFile!(new Blob([bytes]));
  assert.equal(text.includes("�"), false);
  const checked = checkIncidentCsv("northfield.csv", text);
  assert.equal(checked.error, undefined);
  assert.equal(checked.good.length, 1);
  assert.equal(checked.good[0].description, description);
});

test("ux-312 guard: a UTF-8 CSV, with or without a byte-order mark, is read unchanged", async () => {
  assert.equal(typeof readCsvFile, "function", "src/lib/csv.ts has no readCsvFile");
  const utf8 = new TextEncoder().encode(csv);
  assert.equal(await readCsvFile!(new Blob([utf8])), csv);
  const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8]);
  assert.equal((await readCsvFile!(new Blob([withBom]))).replace(/^﻿/, ""), csv);
  const checked = checkIncidentCsv("northfield.csv", await readCsvFile!(new Blob([utf8])));
  assert.equal(checked.good[0].description, description);
});

test("ux-312: the import page reads the file through readCsvFile, not file.text()", () => {
  const source = readFileSync(
    path.join(__dirname, "..", "..", "..", "src", "app", "(workspace)", "upload", "page.tsx"),
    "utf8",
  );
  assert.ok(source.includes("readCsvFile(file)"), "upload/page.tsx does not call readCsvFile(file)");
  assert.ok(!source.includes("file.text()"), "upload/page.tsx still calls file.text()");
  // Guards that must not change: the 5 MB limit and the unreadable-file message.
  assert.ok(source.includes("file.size > MAX_CSV_BYTES"));
  assert.ok(source.includes("The file could not be read."));
});
