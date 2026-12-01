// Written by Claude (big run, task fix-rag-104, Nov 30, 2026). Finding rag-104.
// Keyword search: a synonym family (hospitalization, examine, ride, refresher
// training) joins the forms of its own words, and no word that merely starts
// the same way ("hospitality", "checkout", "checklist", "ridge",
// "refreshments", "admittance"). All text is made up ("Northfield").
import test from "node:test";
import assert from "node:assert/strict";
import { retrieveCandidates, sharesAWord } from "../../src/lib/search";

const holder = (text: string) => [{ id: "x", docId: "x", label: "page 1", text }];
const same = (a: string, b: string) => sharesAWord(a, holder(b));

test("[rag-104] synonyms: the forms of a family's own words still meet", () => {
  const pairs = [
    ["hospitalization", "hospital"],
    ["hospitalized", "hospitals"],
    ["hospitalised", "hospitalization"],
    ["admitted", "hospitalization"],
    ["admits", "hospitalized"],
    ["checks", "examined"],
    ["checked", "inspection"],
    ["checking", "inspected"],
    ["check", "examination"],
    ["rides", "passenger"],
    ["riding", "passengers"],
    ["rider", "ride"],
    ["refresher", "retraining"],
    ["refreshers", "retrained"],
    ["refreshed", "refresher"],
    ["trucks", "forklift"],
    ["hurt", "injuries"],
    ["anonymous", "confidential"],
    ["boss", "supervisor"],
  ];
  for (const [a, b] of pairs) assert.equal(same(a, b), true, `${a} / ${b}`);
});

test("[rag-104] synonyms: a word that only starts like a family word stays outside", () => {
  const pairs = [
    ["hospitalization", "hospitality events"],
    ["hospital", "a hospitable welcome"],
    ["hospitalized", "admittance to the lobby"],
    ["checks", "the checkout desk"],
    ["inspected", "a printed checklist"],
    ["examined", "the security checkpoint"],
    ["ride", "the north ridge"],
    ["passenger", "good riddance"],
    ["refresher", "refreshments in the lobby"],
    ["retraining", "light refreshment"],
  ];
  for (const [a, b] of pairs) assert.equal(same(a, b), false, `${a} / ${b}`);
});

const filler = Array.from({ length: 10 }, (_, i) => ({
  id: `filler-${i}`,
  docId: "nf-hall",
  label: `page ${i + 1}`,
  text: `Northfield Hall rule ${i}: the custodial staff clean room ${i} every evening and return the keys to the front desk before the building closes.`,
}));

test("[rag-104] 'hospitality' does not outrank the hospitalization rule", () => {
  const hospitality = {
    id: "hospitality",
    docId: "nf-events",
    label: "page 3",
    text: "Hospitality events in the break room are reported to the safety office one week ahead.",
  };
  const rule = {
    id: "hospitalization-rule",
    docId: "nf-handbook",
    label: "page 12",
    text: "A work-related hospitalization must be reported to the Northfield safety office within 24 hours; call 555-0142.",
  };
  const found = retrieveCandidates(
    "When must a hospitalization be reported to the safety office?",
    12,
    [...filler, hospitality, rule],
    0.5,
  ).map((p) => p.id);
  assert.equal(found[0], "hospitalization-rule", found.join(", "));
});

test("[rag-104] 'checkout' does not outrank the forklift examination rule", () => {
  const checkout = {
    id: "checkout",
    docId: "nf-desk",
    label: "page 2",
    text: "The checkout desk lends forklift keys to staff who sign the 1979 log book.",
  };
  const rule = {
    id: "forklift-rule",
    docId: "nf-handbook",
    label: "page 8",
    text: "Operators examine the forklift before each shift.",
  };
  const found = retrieveCandidates(
    "Who checks the forklift before a shift?",
    12,
    [...filler, checkout, rule],
    0.5,
  ).map((p) => p.id);
  assert.equal(found[0], "forklift-rule", found.join(", "));
});
