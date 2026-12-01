// Written by Claude (big run, Nov 30, 2026). Finding: rag-103.
// Keyword search: "how often" / "every" / "daily" switch on a boost for
// passages with a frequency in them (daily, shift, year, annual, month,
// least). The word test had no word boundary, so "everyone", "everything"
// and "everywhere" switched it on too, and a question about who must do
// something pulled in a passage about how often it is done.
// All text is made up ("Northfield", 555-0100, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { retrieveCandidates } from "../../src/lib/search";

const FILLER = Array.from({ length: 10 }, (_, i) => ({
  id: `filler-${i}`,
  docId: "nf-hall",
  label: `page ${i + 1}`,
  text: `Northfield Hall work rule ${i}: the custodial staff clean room ${i} after work and return the keys to the front desk before the building closes.`,
}));
const WEAR = {
  id: "wear",
  docId: "nf-paint",
  label: "page 1",
  text: "Safety goggles are required in the Northfield paint shop since 1979. Questions go to the shop office at 555-0100.",
};
const INSPECT = {
  id: "inspect",
  docId: "nf-paint",
  label: "page 2",
  text: "Paint shop goggles are inspected each month, and at least once a year the annual check is logged for the daily shift.",
};
const PASSAGES = [...FILLER, WEAR, INSPECT];
const top = (question: string) =>
  retrieveCandidates(question, 1, PASSAGES).map((p) => p.id)[0];

test("[rag-103] 'everyone' is not a 'how often' word", () => {
  assert.equal(top("Does everyone need goggles in the paint shop?"), "wear");
  assert.equal(top("Is everything in the paint shop covered by the goggles rule?"), "wear");
});

test("[rag-103 guard] without 'everyone' the same question finds the same passage", () => {
  assert.equal(top("Do I need goggles in the paint shop?"), "wear");
});

test("[rag-103 guard] 'how often', 'every' and 'daily' still ask how often", () => {
  assert.equal(top("How often are paint shop goggles checked?"), "inspect");
  assert.equal(top("Are paint shop goggles checked every year?"), "inspect");
  assert.equal(top("Are paint shop goggles checked daily?"), "inspect");
});
