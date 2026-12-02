// Written by Claude (fix-robustness-103, Nov 30, 2026), reusing the repair from
// forrest/quality-pass fffa69f with invented Northfield fixtures.
// Backlog row: rec-07. Finding: robustness-103.
// Excel's plain "CSV (Comma delimited)" saves in Windows-1252. Read as UTF-8, a
// curly apostrophe, an accent or a dash became U+FFFD and the row was imported
// with the damage and no warning.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { readCsvFile, toCsv } from "../../src/lib/csv";
import { CSV_HEADER } from "../../src/lib/export";
import { checkIncidentCsv } from "../../src/lib/incident-import";

// A date a few days back, so the row is not refused as a future date.
function localDate() {
  return new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
}

const description = "Worker’s glove caught near the Northfield café cart – near miss.";
const reporter = "Renée Example";
const csv = toCsv(
  [...CSV_HEADER],
  [[localDate(), "08:30", "Loading dock", "", "Day", "Near miss", "None", "", "Forklift", description, "", reporter, "renee@northfield.test"]],
);

// Windows-1252 bytes, built by the test: ASCII as is, and the four non-ASCII
// characters above as 0x92, 0xE9, 0x96 and 0xE9.
function windows1252(text: string) {
  const map: Record<string, number> = { "’": 0x92, "é": 0xe9, "–": 0x96 };
  return Uint8Array.from(Array.from(text), (c) => {
    const b = map[c] ?? c.charCodeAt(0);
    assert.ok(b < 0x100, `no Windows-1252 byte for ${c}`);
    return b;
  });
}

test("a Windows-1252 CSV is read with its characters intact", async () => {
  const bytes = windows1252(csv);
  // The old way (UTF-8 only) damages the text: this is the problem.
  assert.equal(new TextDecoder().decode(bytes).includes("�"), true);
  const text = await readCsvFile(new Blob([bytes]));
  assert.equal(text.includes("�"), false);
  const checked = checkIncidentCsv("northfield.csv", text);
  assert.equal(checked.error, undefined);
  assert.equal(checked.good.length, 1);
  assert.equal(checked.good[0].description, description);
  assert.equal(checked.good[0].reporterName, reporter);
});

test("guard: a UTF-8 CSV, with or without a byte-order mark, is read unchanged", async () => {
  const utf8 = new TextEncoder().encode(csv);
  assert.equal(await readCsvFile(new Blob([utf8])), csv);
  const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8]);
  assert.equal((await readCsvFile(new Blob([withBom]))).replace(/^﻿/, ""), csv);
});

test("guard: a plain ASCII CSV is read unchanged", async () => {
  const ascii = toCsv([...CSV_HEADER], [[localDate(), "", "Loading dock", "", "Day", "Near miss", "None", "", "Forklift", "Pallet slid at Northfield dock.", "", "Pat Example", "pat@northfield.test"]]);
  assert.equal(await readCsvFile(new Blob([new TextEncoder().encode(ascii)])), ascii);
});

test("the import page reads the file through readCsvFile, not file.text()", () => {
  const source = readFileSync(
    path.join(__dirname, "..", "..", "src", "app", "(workspace)", "upload", "page.tsx"),
    "utf8",
  );
  assert.ok(source.includes("readCsvFile(file)"), "upload/page.tsx does not call readCsvFile(file)");
  assert.ok(!source.includes("file.text()"), "upload/page.tsx still calls file.text()");
});
