// Written by Claude (big run, task fix-ux-405, Nov 30, 2026). Finding: ux-405.
// The Overview donut's slices must each reach 3:1 against the white card and
// against the grey track they sit on (WCAG 1.4.11, parts of a graphic). On
// 0f07525 the Open slice (#dba757) is 2.17:1 on white and 1.91:1 on the track,
// and Under review (#7a8ecc) is 2.81:1 on the track.
// Invented fixture for the worked example: the Northfield site with 3 open,
// 2 under review and 5 closed reports (call 555-0142 since 1979).
// Run with: tsx --test tests/backlog/ui/overview-donut-contrast.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const dashboard = readFileSync(
  path.join(__dirname, "..", "..", "..", "src", "components", "Dashboard.tsx"),
  "utf8",
);

function luminance(hex: string): number {
  const n = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(n.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function segments(): { label: string; color: string }[] {
  const block = dashboard.match(/const segments = \[([\s\S]*?)\];/);
  assert.ok(block, "Dashboard.tsx still declares the donut segments");
  return [...block[1].matchAll(/label: "([^"]+)",[^}]*color: "(#[0-9a-fA-F]{6})"/g)].map(
    (m) => ({ label: m[1], color: m[2] }),
  );
}

const WHITE = "#ffffff";
const TRACK = "#edf1f2";

test("[ux-405] the contrast helper agrees with the finding's numbers on the old colours", () => {
  assert.equal(contrast("#dba757", WHITE).toFixed(2), "2.17");
  assert.equal(contrast("#dba757", TRACK).toFixed(2), "1.91");
  assert.equal(contrast("#7a8ecc", TRACK).toFixed(2), "2.81");
});

test("[ux-405] every donut slice reaches 3:1 against the white card", () => {
  for (const s of segments()) {
    const ratio = contrast(s.color, WHITE);
    assert.ok(ratio >= 3, `${s.label} ${s.color} is ${ratio.toFixed(2)}:1 on white`);
  }
});

test("[ux-405] every donut slice reaches 3:1 against the grey track", () => {
  for (const s of segments()) {
    const ratio = contrast(s.color, TRACK);
    assert.ok(ratio >= 3, `${s.label} ${s.color} is ${ratio.toFixed(2)}:1 on the track`);
  }
});

// Guards: what must not change.
test("[ux-405 guard] the slices keep their labels and order (Northfield: 3 open, 2 review, 5 closed)", () => {
  assert.deepEqual(
    segments().map((s) => s.label),
    ["Open", "Under review", "Closed"],
  );
  assert.match(dashboard, /\{ label: "Open", value: counts\.open,/);
  assert.match(dashboard, /\{ label: "Under review", value: counts\.review,/);
  assert.match(dashboard, /\{ label: "Closed", value: counts\.closed,/);
});

test("[ux-405 guard] the track colour, the hidden chart and the written counts stay", () => {
  assert.match(dashboard, /stroke="#edf1f2"/);
  assert.match(dashboard, /<svg viewBox="0 0 36 36" aria-hidden="true">/);
  assert.match(dashboard, /<i style=\{\{ background: s\.color \}\} \/>/);
  assert.match(dashboard, /<dd>\{ready \? s\.value : "—"\}<\/dd>/);
});

test("[ux-405 guard] the three slice colours stay distinct from each other", () => {
  const colors = segments().map((s) => s.color.toLowerCase());
  assert.equal(new Set(colors).size, 3);
});
