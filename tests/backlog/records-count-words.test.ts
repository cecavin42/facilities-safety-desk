// answers-109 / gate-10 (written by Claude, Nov 30, 2026): the records rule
// took "how many ... reports" alone for a count of past events, so a policy
// question about how many reports to file was turned away; and "this month"
// was not one of its time words. Invented fixtures only (Northfield).
import { test } from "node:test";
import assert from "node:assert/strict";
import { scopeGap } from "../../src/lib/assistant/answer";

const RECORDS = /^I search policy documents, not individual incident records\./;

test("[answers-109] a count of required reports is a policy question and reaches the documents", () => {
  const stopped = [
    "How many reports must a Northfield supervisor file after a forklift tip-over?",
    "How many fire incidents does the Northfield annual fire report list?",
    "How many incident reports do I need to file for one event at Northfield?",
  ].filter((q) => scopeGap(q, true) !== undefined);
  assert.deepEqual(stopped, []);
});

test("[answers-109] a count or list of past events is still a records question, also 'this month'", () => {
  const missed = [
    "How many injuries last year?",
    "How many injuries were there at Northfield in the warehouse?",
    "Which incidents happened this month?",
    "Were there any spills at Northfield this week?",
  ].filter((q) => !RECORDS.test(scopeGap(q, true) ?? ""));
  assert.deepEqual(missed, []);
});

test("[answers-109 guard] a plain count of events with no sign of a rule stays a records question", () => {
  const missed = [
    "How many incidents?",
    "How many injuries at Northfield?",
    "How many accidents in 1979?",
    "How many incidents are in the system?",
    "How many injury reports are on file?",
    "How many near misses at the dock?",
    "How many records exist for the Northfield dock?",
    "How many incidents does the system list?",
  ].filter((q) => !RECORDS.test(scopeGap(q, true) ?? ""));
  assert.deepEqual(missed, []);
});

test("[answers-109 guard] the records questions and policy counts already settled end as before", () => {
  for (const q of [
    "How many mold incidents were reported last month?",
    "How many injuries were reported this year?",
    "How many forklift incidents happened at the dock?",
    "How many near misses did we log?",
    "What is the status of record R-1979?",
    "Show me last week's incidents.",
  ])
    assert.match(scopeGap(q, true) ?? "", RECORDS, q);
  for (const q of [
    "How many days do I have to report an injury?",
    "How many doctors must the employer offer me for a back injury?",
    "I got hurt yesterday. What do I do?",
    "Were there changes to the alcohol policy last month?",
  ])
    assert.equal(scopeGap(q, true), undefined, q);
});
