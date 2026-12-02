// Backlog row priv-01 (lens-privacy#3): names and medical details pass in free
// text; the report form asks people to leave them out, but the import page,
// where an old spreadsheet with names comes in, says nothing. Written by Claude
// (task 06, Nov 28, 2026) after forrest/quality-pass:tests/quality-forms-privacy-hint.test.ts,
// rewritten without the quality pass's shared notice constant. Source checks.
//
// Round 2 (Claude, Nov 29, 2026): both checks now read the text a page shows,
// with any string constant it imports from the app's own modules written in
// place ({NOTICE} or ${NOTICE}). They used to look only for literal wording in
// the page file, so the quality pass's repair (bae1af5), which moves the
// sentence into a shared constant, kept the test red and tripped the guard.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const SRC = path.join(__dirname, "..", "..", "..", "src");

function moduleFile(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? path.join(SRC, spec.slice(2)) : spec.startsWith(".") ? path.join(path.dirname(from), spec) : null;
  if (!base) return null;
  for (const f of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")]) if (existsSync(f) && f.match(/\.tsx?$/)) return f;
  return null;
}

// The page's text with imported string constants written in place.
function shownText(...parts: string[]) {
  const file = path.join(SRC, ...parts);
  let text = readFileSync(file, "utf8");
  for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)) {
    const mod = moduleFile(file, m[2]);
    if (!mod) continue;
    const source = readFileSync(mod, "utf8");
    for (const spec of m[1].split(",").map((s) => s.trim()).filter(Boolean)) {
      const [name, local = name] = spec.replace(/^type\s+/, "").split(/\s+as\s+/);
      const def = source.match(new RegExp(`export\\s+const\\s+${name}\\s*(?::[^=]+)?=\\s*(["'\`])((?:\\\\.|(?!\\1)[\\s\\S])*)\\1`));
      if (!def) continue;
      text = text.replaceAll(`\${${local}}`, def[2]).replaceAll(`{${local}}`, def[2]);
    }
  }
  return text;
}

// A word that asks to leave them out, then "names ... medical details", in
// one sentence: the live form's "without injured-person names or medical
// details" and the quality pass's "Leave out the names of injured people or
// students and any medical details" both count; "include injured-person names
// and medical details" does not (round 2b, after the review).
const ASKS = /(?:without|leave out|keep\b[^.<>{}]{0,40}\bout|do not (?:include|enter|write|put)|omit)[^.<>{}]{0,80}names[^.<>{}]{0,80}medical details/i;

test("[priv-01 guard] the report form asks people to leave out injured-person names and medical details", () => {
  assert.match(shownText("components", "IncidentReportForm.tsx"), ASKS);
});

test("[priv-01] the import page asks the same before a spreadsheet with names comes in (source check)", () => {
  assert.match(shownText("app", "(workspace)", "upload", "page.tsx"), ASKS, "the import page says nothing about names or medical details");
});
