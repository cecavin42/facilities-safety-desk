// Written by Claude (fix-ux-903, Nov 30, 2026). Finding ux-903.
// Tailwind 4 draws a bare `border`, `border-b` or `divide-y` in currentColor
// (the text colour), so a line with no colour class shows near-black next to
// the pale slate lines everywhere else. Read from the page files themselves:
// no browser needed. The look in a browser is not re-rendered here (untested).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const SRC = path.join(__dirname, "..", "..", "..", "src");
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return walk(full);
    return full.endsWith(".tsx") ? [full] : [];
  });
const read = (...parts: string[]) => readFileSync(path.join(SRC, ...parts), "utf8");

// Every static className as [file:line, classes].
const classNames = (file: string) => {
  const text = readFileSync(file, "utf8");
  return [...text.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)].map((m) => {
    const line = text.slice(0, m.index).split("\n").length;
    return [
      `${path.relative(SRC, file).replace(/\\/g, "/")}:${line}`,
      (m[1] ?? m[2]).split(/\s+/).filter(Boolean),
    ] as const;
  });
};

const isDivide = (c: string) => /^divide-[xy](-\d+)?$/.test(c);
const isDivideColor = (c: string) => /^divide-/.test(c) && !isDivide(c) && c !== "divide-x-reverse" && c !== "divide-y-reverse";
const isBorderWidth = (c: string) => /^border(-[trblxy])?(-\d+)?$/.test(c);
const isBorderColor = (c: string) =>
  /^border(-[trblxy])?-(?:[a-z]+-\d{2,3}(?:\/\d+)?|white|black|transparent|current|inherit|\[.+\])$/.test(c);

test("[ux-903] every divide-y or divide-x in the pages names a colour", () => {
  const bare = walk(SRC).flatMap((file) =>
    classNames(file)
      .filter(([, cls]) => cls.some(isDivide) && !cls.some(isDivideColor))
      .map(([where]) => where),
  );
  assert.deepEqual(bare, []);
});

test("[ux-903] every border or border-b in the pages names a colour", () => {
  const bare = walk(SRC).flatMap((file) =>
    classNames(file)
      .filter(([, cls]) => cls.some(isBorderWidth) && !cls.some(isBorderColor))
      .map(([where]) => where),
  );
  assert.deepEqual(bare, []);
});

test("[ux-903] guard: the audit list on Team access still separates its rows", () => {
  const admin = read("app", "(workspace)", "admin", "page.tsx");
  assert.match(admin, /Recent security and record activity[\s\S]{0,200}<ul className="[^"]*\bdivide-y\b/);
});

test("[ux-903] guard: the Source library list header still has its line", () => {
  const sources = read("app", "(workspace)", "sources", "page.tsx");
  assert.match(sources, /<div className="[^"]*\bborder-b\b[^"]*">\s*<h2 className="font-semibold">\s*\{admin \? "Source versions" : "Active sources"\}/);
});

test("[ux-903] guard: the matcher itself sees a bare line and a coloured one", () => {
  // Invented sample, not from the pages: Northfield, 1979.
  const sample = ["mt-4", "divide-y"];
  assert.equal(sample.some(isDivide) && !sample.some(isDivideColor), true);
  const coloured = ["border-b", "border-slate-100", "p-5"];
  assert.equal(coloured.some(isBorderWidth) && !coloured.some(isBorderColor), false);
});
