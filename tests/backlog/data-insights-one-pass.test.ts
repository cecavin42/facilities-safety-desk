// Written by Claude (big run, fix-efficiency-302, Nov 30, 2026).
// Finding: efficiency-302. Safety insights redid the month-by-type and
// week-by-week counts with one full scan of the rows per bucket, and
// re-parsed every question date inside each weekly pass. These tests ask for
// one pass, and guard that every number on the page stays the same.
// Invented fixtures only (Northfield, 1979).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as analytics from "../../src/lib/analytics";
import { EVENT_TYPES, type IncidentRecord } from "../../src/lib/options";
import type { QuestionLogEntry } from "../../src/lib/data-types";

const DAY = 86_400_000;
const NOW = new Date("1979-06-14T15:30:00Z"); // a Thursday

// The window as it was computed before the fix (copied from run/integration,
// refit onto the merged code: grouped review questions and model use
// included), used only to check that the numbers do not change.
const iso = (d: Date) => d.toISOString().slice(0, 10);
function oldWindow(questions: QuestionLogEntry[], now: Date) {
  const monday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const first = new Date(monday);
  first.setUTCDate(first.getUTCDate() - 77);
  const end = new Date(monday);
  end.setUTCDate(end.getUTCDate() + 7);
  const selected = questions.filter((q) => {
    const d = new Date(q.askedAt);
    return d >= first && d < end && d <= now;
  });
  const weeks = Array.from({ length: 12 }, (_, i) => {
    const start = new Date(first);
    start.setUTCDate(start.getUTCDate() + i * 7);
    const stop = new Date(start);
    stop.setUTCDate(stop.getUTCDate() + 7);
    const rows = selected.filter(
      (q) => new Date(q.askedAt) >= start && new Date(q.askedAt) < stop,
    );
    return {
      label: iso(start).slice(5),
      start: iso(start),
      values: [
        rows.filter((q) => q.answered).length,
        rows.filter((q) => !q.answered).length,
      ],
      usage: oldModelUse(rows),
    };
  });
  const [modelWritten, inputTokens, outputTokens] = oldModelUse(selected);
  const review = new Map<string, { text: string; count: number; last: number }>();
  for (const q of selected)
    if (!q.answered) {
      const text = q.question.trim().replace(/\s+/g, " ");
      const key = text.toLowerCase().replace(/[\s?!.]+$/, "");
      const at = new Date(q.askedAt).getTime();
      const group = review.get(key);
      if (!group) review.set(key, { text, count: 1, last: at });
      else {
        group.count++;
        if (at >= group.last) {
          group.last = at;
          group.text = text;
        }
      }
    }
  const declinedAll = [...review.values()]
    .sort((a, b) => b.count - a.count || b.last - a.last)
    .map((group): [string, number] => [group.text, group.count]);
  return {
    selected,
    weeks,
    from: iso(first),
    to: iso(now),
    answered: selected.filter((q) => q.answered).length,
    declined: declinedAll.slice(0, 5),
    declinedAll,
    usage: { modelWritten, inputTokens, outputTokens },
  };
}
function oldModelUse(rows: QuestionLogEntry[]) {
  const sum = (pick: (q: QuestionLogEntry) => number | null | undefined) =>
    rows.reduce((n, q) => n + (Number(pick(q)) || 0), 0);
  return [
    rows.filter((q) => q.modelWritten === true).length,
    sum((q) => q.inputTokens),
    sum((q) => q.outputTokens),
  ];
}

function northfieldQuestions(count: number): QuestionLogEntry[] {
  const out: QuestionLogEntry[] = [];
  const startMs = NOW.getTime() - 100 * DAY; // some fall before the window
  for (let i = 0; i < count; i++) {
    const t = startMs + ((i * 7_919_311) % (110 * DAY)); // some fall after now
    out.push({
      question: `Northfield question ${i % 9}`,
      answered: i % 3 !== 0,
      askedAt: new Date(t).toISOString(),
    });
  }
  // Edges: exact week starts, the window start, now itself, just after now,
  // a bad date, and the end of the window.
  const first = Date.parse(oldWindow([], NOW).from + "T00:00:00Z");
  for (let w = 0; w <= 12; w++)
    out.push({
      question: "Northfield edge",
      answered: w % 2 === 0,
      askedAt: new Date(first + w * 7 * DAY).toISOString(),
    });
  out.push(
    { question: "Northfield edge", answered: false, askedAt: new Date(first - 1).toISOString() },
    { question: "Northfield now", answered: true, askedAt: NOW.toISOString() },
    { question: "Northfield late", answered: false, askedAt: new Date(NOW.getTime() + 1).toISOString() },
    { question: "Northfield bad", answered: false, askedAt: "not a date" },
    { question: "Northfield day only", answered: false, askedAt: "1979-06-11" },
  );
  return out;
}

function countDates<T>(run: () => T): { result: T; made: number } {
  const RealDate = Date;
  let made = 0;
  class CountingDate extends RealDate {
    constructor(...args: ConstructorParameters<typeof Date>) {
      super(...args);
      made++;
    }
  }
  globalThis.Date = CountingDate as DateConstructor;
  try {
    return { result: run(), made };
  } finally {
    globalThis.Date = RealDate;
  }
}

test("[efficiency-302] the assistant window reads each question date once, not once per week", () => {
  const questions = northfieldQuestions(4_000);
  const { made } = countDates(() => analytics.assistantWindow(questions, NOW));
  // Before the fix: about 2 x 12 x (questions in the window) + 1 per question.
  assert.ok(
    made <= questions.length + 50,
    `${made} dates were built for ${questions.length} questions`,
  );
});

test("[efficiency-302] the month-by-type chart counts the rows in one pass", () => {
  const fn = (analytics as Record<string, unknown>).monthTypeCounts;
  assert.equal(typeof fn, "function", "analytics exports monthTypeCounts");
  const months = Array.from({ length: 60 }, (_, i) => ({
    key: `19${74 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`,
    label: `m${i}`,
  }));
  let reads = 0;
  const rows = Array.from({ length: 500 }, (_, i) => {
    const date = `1979-${String((i % 12) + 1).padStart(2, "0")}-15`;
    return {
      get eventDate() {
        reads++;
        return date;
      },
      eventType: EVENT_TYPES[i % EVENT_TYPES.length],
    } as unknown as IncidentRecord;
  });
  (fn as typeof monthTypeCountsShape)(rows, months, EVENT_TYPES);
  // Before the fix: 60 months x 4 types x 500 rows = 120,000 reads.
  assert.ok(reads <= rows.length, `${reads} date reads for ${rows.length} rows`);
});

test("[efficiency-302] the insights page uses the one-pass month count", () => {
  const page = readFileSync("src/app/(workspace)/reports/page.tsx", "utf8");
  assert.match(page, /monthTypeCounts\(/);
  assert.doesNotMatch(page, /rows\.filter\(\s*\(r\) => r\.eventDate\.startsWith\(m\.key\)/);
});

declare function monthTypeCountsShape(
  rows: IncidentRecord[],
  months: { key: string; label: string }[],
  types: readonly string[],
): { label: string; values: number[] }[];

test("[efficiency-302 guard] the assistant window gives the same numbers as before", () => {
  const questions = northfieldQuestions(3_000);
  for (const now of [
    NOW,
    new Date("1979-06-11T00:00:00Z"), // a Monday, midnight
    new Date("1979-06-17T23:59:59Z"), // a Sunday night
    new Date("1979-12-31T12:00:00Z"),
  ])
    assert.deepEqual(analytics.assistantWindow(questions, now), oldWindow(questions, now));
  assert.deepEqual(analytics.assistantWindow([], NOW), oldWindow([], NOW));
});

test("[efficiency-302 guard] the month-by-type counts match a full filter per month and type", () => {
  const fn = (analytics as Record<string, unknown>).monthTypeCounts as
    | typeof monthTypeCountsShape
    | undefined;
  assert.ok(fn, "analytics exports monthTypeCounts");
  const rows = Array.from({ length: 900 }, (_, i) => ({
    eventDate: `${1978 + (i % 3)}-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`,
    eventType: EVENT_TYPES[(i * 7) % EVENT_TYPES.length],
  })) as unknown as IncidentRecord[];
  const { months } = analytics.monthSeries(rows, "1979-02-01", "1979-11-30");
  const expected = months.map((m) => ({
    label: m.label,
    values: EVENT_TYPES.map(
      (type) =>
        rows.filter((r) => r.eventDate.startsWith(m.key) && r.eventType === type).length,
    ),
  }));
  assert.deepEqual(fn(rows, months, EVENT_TYPES), expected);
  assert.deepEqual(fn([], months, EVENT_TYPES), months.map((m) => ({ label: m.label, values: EVENT_TYPES.map(() => 0) })));
});
