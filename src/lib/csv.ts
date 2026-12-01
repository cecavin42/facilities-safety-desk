// robustness-107: every blank line shares this one frozen row, so a file
// padded with millions of blank lines does not build millions of arrays.
const BLANK_ROW = Object.freeze([""]) as string[];

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let closedQuote = false;
  const s = text.replace(/^﻿/, "");

  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        inQuotes = false;
        closedQuote = true;
      } else field += c;
    } else if (c === '"') {
      if (closedQuote || field !== "")
        throw new Error(
          "Unexpected quote in an unquoted CSV field. Wrap the entire field in quotes and double any quotes inside it.",
        );
      inQuotes = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
      closedQuote = false;
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      if (row.length === 0 && field === "" && !closedQuote)
        rows.push(BLANK_ROW);
      else {
        row.push(field);
        rows.push(row);
      }
      row = [];
      field = "";
      closedQuote = false;
    } else if (closedQuote) {
      if (c !== " " && c !== "\t")
        throw new Error(
          "Unexpected text after a closing CSV quote. Check the quotation marks and separator.",
        );
    } else field += c;
  }
  if (inQuotes)
    throw new Error(
      "A CSV quoted field is not closed. Add its closing quote and try again.",
    );
  if (field !== "" || row.length > 0 || closedQuote) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

// Excel's plain "CSV (Comma delimited)" is saved in Windows-1252, not UTF-8.
// Read as UTF-8, a curly apostrophe, a dash or an accent became the
// replacement mark and was imported that way. A file that is not valid UTF-8
// is read as Windows-1252 instead, so its characters arrive intact.
// Node's "windows-1252" decoder reads bytes 0x80-0x9F as Latin-1 control
// characters (browsers do not), so those 27 characters are mapped here.
const WINDOWS_1252_HIGH =
  "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008DŽ\u008F" +
  "\u0090‘’“”•–—˜™š›œ\u009DžŸ";

export async function readCsvFile(file: Blob): Promise<string> {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252")
      .decode(bytes)
      .replace(/[\u0080-\u009F]/g, (c) => WINDOWS_1252_HIGH[c.charCodeAt(0) - 0x80]);
  }
}

function escapeField(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  // Leading =, +, - or @ would run as a formula when opened in Excel.
  const safe = /^[\s]*[=+\-@]/.test(s) ? "'" + s : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return (
    [header, ...rows].map((r) => r.map(escapeField).join(",")).join("\r\n") +
    "\r\n"
  );
}

export function downloadText(
  filename: string,
  text: string,
  type = "text/csv",
) {
  const blob = new Blob([text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
