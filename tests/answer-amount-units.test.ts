// Written by Claude (fix-answers-203, Nov 30, 2026). Finding answers-203: the
// unit check was skipped when a word stood between number and unit ("24
// consecutive days"), when they were joined ("24days"), or when the unit was
// short ("24 hrs"). Then only the bare number was checked, so the right number
// with the wrong unit passed. Invented Northfield text only.
import test from "node:test";
import assert from "node:assert/strict";
import { checkReply, type WriterPassage } from "../src/lib/assistant/written-answer";

const passage = (text: string): WriterPassage => ({
  tag: "P1",
  id: "p1",
  title: "Northfield Incident Notice",
  publisher: "Northfield College (fictional)",
  dated: "1979 edition",
  label: "page 1",
  text,
  upload: true,
});
const reasonOf = (body: string, text: string) => {
  const r = checkReply(
    JSON.stringify({ supported: "full", points: [{ heading: "Reporting", text: body, cites: ["P1"] }], not_covered: "" }),
    "When must an incident be reported?",
    [passage(text)],
  );
  return r.ok ? "ok" : r.reason;
};

const HOURS = "An employee reports every incident to the Northfield safety office within 24 hours, by calling 555-0142.";
const DAYS = "The supervisor must keep the form for 24 days after the incident, then send it to the Northfield records office.";
const BUSINESS = "The Northfield safety office answers each report within 2 business days of receiving it.";

test("[answers-203] a word between number and unit does not turn the unit check off", () => {
  assert.equal(reasonOf("Report within 24 consecutive days.", HOURS), "unsupported-number");
  assert.equal(reasonOf("Report within 24 full days.", HOURS), "unsupported-number");
  assert.equal(reasonOf("Report within 24 more days.", HOURS), "unsupported-number");
});

test("[answers-203] a number joined to its unit is checked with its unit", () => {
  assert.equal(reasonOf("Report within 24days.", HOURS), "unsupported-number");
  assert.equal(reasonOf("Keep the form for 24hrs.", DAYS), "unsupported-number");
});

test("[answers-203] a short unit is checked as the unit it stands for", () => {
  assert.equal(reasonOf("Report within 24 hrs.", DAYS), "unsupported-number");
  assert.equal(reasonOf("Report within 24 hr.", DAYS), "unsupported-number");
  assert.equal(reasonOf("Keep the form for 24 wks.", DAYS), "unsupported-number");
  assert.equal(reasonOf("Keep the form for 24 mins.", DAYS), "unsupported-number");
});

test("[answers-203 guard] the right unit still passes in every form", () => {
  assert.equal(reasonOf("Report within 24 hours.", HOURS), "ok");
  assert.equal(reasonOf("Report within 24 straight hours.", HOURS), "ok");
  assert.equal(reasonOf("Report within 24hrs.", HOURS), "ok");
  assert.equal(reasonOf("Report within 24 hrs, by calling 555-0142.", HOURS), "ok");
  assert.equal(reasonOf("Report within twenty-four (24) hours.", HOURS), "ok");
  assert.equal(reasonOf("This is a 24-hour deadline.", HOURS), "ok");
  assert.equal(reasonOf("Keep the form for 24 days.", DAYS), "ok");
  assert.equal(reasonOf("Keep the form for 24 consecutive days.", DAYS), "ok");
  assert.equal(reasonOf("Expect an answer within 2 business days.", BUSINESS), "ok");
  assert.equal(reasonOf("Expect an answer within 2 full business days.", BUSINESS), "ok");
});

test("[answers-203 guard] the business, calendar, working or school word still counts", () => {
  assert.equal(reasonOf("Expect an answer within 2 calendar days.", BUSINESS), "unsupported-number");
  assert.equal(reasonOf("Expect an answer within 2 full calendar days.", BUSINESS), "unsupported-number");
  assert.equal(reasonOf("Expect an answer within 3 business days.", BUSINESS), "unsupported-number");
});
