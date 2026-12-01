// Backlog row page-17 (audit finding ux-01, Dec 1, 2026). On the New report page the label
// "Incident reporting", the heading and the description were loose children of .page-header, a
// flex row (space-between, align-items end). At laptop width (1280 px) the small label and the big
// heading sat side by side, pushed apart; at projector width (1920 px) the label, the heading, the
// description and the section links all shared one row. Every other page wraps the three in one
// block (PageHeader). This test renders the form and reads the header's real markup; the
// source-text test of the same row is tests/backlog/forms-report-header.test.ts.
// Written by Claude (Dec 1, 2026). Invented fixtures only (Northfield, 1979, 555-01xx).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import IncidentReportForm from "../../../src/components/IncidentReportForm";

const page = renderToStaticMarkup(
  createElement(IncidentReportForm, {
    ready: true,
    draftKey: "northfield.header-test.1979",
    onSave: async () => "NF-1979-0117",
    storageDescription: "Northfield test records (555-0117)",
  }),
);

// A small walker for React's static markup (balanced tags, text escaped).
type Element = { tag: string; open: string; html: string };
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
function elementAt(html: string, start: number): Element {
  const open = html.slice(start, html.indexOf(">", start) + 1);
  const tag = /^<([a-zA-Z0-9-]+)/.exec(open)![1].toLowerCase();
  if (VOID.has(tag) || open.endsWith("/>")) return { tag, open, html: open };
  const tags = /<(\/?)([a-zA-Z0-9-]+)[^>]*>/g;
  tags.lastIndex = start;
  let depth = 0;
  for (let t = tags.exec(html); t; t = tags.exec(html)) {
    const name = t[2].toLowerCase();
    if (!t[1] && (VOID.has(name) || t[0].endsWith("/>"))) continue;
    depth += t[1] ? -1 : 1;
    if (depth === 0) return { tag, open, html: html.slice(start, t.index + t[0].length) };
  }
  throw new Error(`<${tag}> is never closed`);
}
function childrenOf(el: Element): Element[] {
  const inner = el.html.slice(el.open.length, el.html.length - `</${el.tag}>`.length);
  const kids: Element[] = [];
  for (let at = inner.indexOf("<"); at >= 0; ) {
    if (inner.startsWith("<!--", at)) {
      at = inner.indexOf("<", inner.indexOf("-->", at) + 3);
      continue;
    }
    const kid = elementAt(inner, at);
    kids.push(kid);
    at = inner.indexOf("<", at + kid.html.length);
  }
  return kids;
}
const text = (el: Element) => el.html.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

const headerAt = page.indexOf('<header class="page-header report-page-header">');
const header = headerAt >= 0 ? elementAt(page, headerAt) : null;
const parts = header ? childrenOf(header) : [];

test("[page-17] the report header puts its label, heading and description in one block, beside the section links only", () => {
  assert.ok(header, "no report page header in the rendered form");
  assert.equal(parts[0]?.tag, "div", `the header's first part is <${parts[0]?.tag}>, not one wrapping block`);
  const inside = childrenOf(parts[0]);
  assert.deepEqual(
    inside.map((el) => el.tag),
    ["p", "h1", "p"],
    "the block does not hold the label, the heading and the description in that order",
  );
  assert.equal(text(inside[0]), "Incident reporting");
  assert.equal(text(inside[1]), "New incident report");
  assert.match(text(inside[2]), /^Record what happened, where and when\. Fields marked \* are required\.$/);
  assert.deepEqual(
    parts.map((el) => el.tag),
    ["div", "nav"],
    "the header holds more than the block and the section links",
  );
});

// Guards: what must not change.
test("[page-17 guard] the section links stay the header's last part, with their name and three targets", () => {
  assert.ok(header, "no report page header in the rendered form");
  const nav = parts.at(-1)!;
  assert.equal(nav.tag, "nav");
  assert.match(nav.open, /aria-label="Report sections"/);
  const links = childrenOf(nav);
  assert.deepEqual(links.map(text), ["1 · When & where", "2 · Event", "3 · Reporter"]);
  assert.deepEqual(
    links.map((a) => /href="([^"]+)"/.exec(a.open)?.[1]),
    ["#f-eventDate", "#f-eventType", "#f-reporterName"],
  );
});

test("[page-17 guard] the label, heading and description keep their classes", () => {
  assert.match(page, /<p class="text-xs font-bold uppercase tracking-\[0\.16em\] text-teal-800">Incident reporting<\/p>/);
  assert.match(page, /<h1 id="report-heading" class="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">New incident report<\/h1>/);
  assert.match(page, /<p class="max-w-3xl text-base leading-7 text-slate-600">Record what happened/);
});

test("[page-17 guard] the heading keeps its id, is the only h1, and still names the form", () => {
  assert.equal(page.match(/<h1[\s>]/g)?.length, 1, "the form renders more or fewer than one h1");
  assert.equal(page.match(/id="report-heading"/g)?.length, 1);
  assert.match(page, /<form[^>]*aria-labelledby="report-heading"/);
});
