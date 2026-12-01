import { SEVERITIES, type IncidentRecord } from "./options";
import type { QuestionLogEntry } from "./data-types";
const iso = (d: Date) => d.toISOString().slice(0, 10);
const WEEK_MS = 7 * 86_400_000;
// Counts records per month and event type in one pass over the rows.
export function monthTypeCounts(
  records: IncidentRecord[],
  months: { key: string; label: string }[],
  types: readonly string[],
) {
  const index = new Map(months.map((m, i) => [m.key, i]));
  const counts = months.map(() => types.map(() => 0));
  for (const r of records) {
    const i = index.get(r.eventDate.slice(0, 7));
    if (i === undefined) continue;
    for (let j = 0; j < types.length; j++)
      if (r.eventType === types[j]) counts[i][j]++;
  }
  return months.map((m, i) => ({ label: m.label, values: counts[i] }));
}
export function monthSeries(
  records: IncidentRecord[],
  from = "",
  to = "",
  now = new Date(),
) {
  const dates = records.map((r) => r.eventDate).sort();
  const first = (from || dates[0] || iso(now)).slice(0, 7);
  const last = (to || dates.at(-1) || iso(now)).slice(0, 7);
  const start = new Date(first + "-01T00:00:00Z");
  const end = new Date(last + "-01T00:00:00Z");
  const count =
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    end.getUTCMonth() -
    start.getUTCMonth() +
    1;
  if (!Number.isFinite(count) || count < 1 || count > 60)
    return {
      months: [],
      warning:
        "Choose a range of up to 60 months for the monthly chart. The totals and CSV still include all matching records.",
    };
  const months = Array.from({ length: count }, (_, i) => {
    const d = new Date(
      Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1),
    );
    return {
      key: iso(d).slice(0, 7),
      label: d.toLocaleDateString("en-US", {
        month: "short",
        year: "2-digit",
        timeZone: "UTC",
      }),
    };
  });
  return { months, warning: null };
}
export function assistantWindow(
  questions: QuestionLogEntry[],
  now = new Date(),
) {
  const monday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const first = new Date(monday);
  first.setUTCDate(first.getUTCDate() - 77);
  const end = new Date(monday);
  end.setUTCDate(end.getUTCDate() + 7);
  // One pass: each date is parsed once and counted into its week.
  const firstMs = first.getTime();
  const endMs = end.getTime();
  const nowMs = now.getTime();
  const counts = Array.from({ length: 12 }, () => [0, 0]);
  const weekRows = Array.from({ length: 12 }, (): QuestionLogEntry[] => []);
  const selected: QuestionLogEntry[] = [];
  let answered = 0;
  for (const q of questions) {
    const t = Date.parse(q.askedAt);
    if (!(t >= firstMs && t < endMs && t <= nowMs)) continue;
    selected.push(q);
    if (q.answered) answered++;
    const week = Math.floor((t - firstMs) / WEEK_MS);
    counts[week][q.answered ? 0 : 1]++;
    weekRows[week].push(q);
  }
  const weeks = counts.map((values, i) => {
    const start = new Date(first);
    start.setUTCDate(start.getUTCDate() + i * 7);
    return {
      label: iso(start).slice(5),
      start: iso(start),
      values,
      // [model-written answers, input tokens, output tokens]
      usage: modelUse(weekRows[i]),
    };
  });
  const [modelWritten, inputTokens, outputTokens] = modelUse(selected);
  // Questions without a full answer: most asked first, and among equals the
  // most recent first. Wording that differs only in capitals, spacing or the
  // closing mark is one question, shown the way it was last typed.
  // A question turned away as personal (pay, medical, one person's case) is
  // counted above but not listed: its words can be personal (wiring-107).
  const review = new Map<string, { text: string; count: number; last: number }>();
  for (const q of selected)
    if (!q.answered && !q.scopeRule) {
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
    answered,
    // The five shown first; the whole list for the page and the export.
    declined: declinedAll.slice(0, 5),
    declinedAll,
    usage: { modelWritten, inputTokens, outputTokens },
  };
}

/** Cost measures from the same filtered rows: severity in scale order,
 *  lost-time cases and the total of days away from work (cost-204). */
export function costMeasures(records: IncidentRecord[]) {
  const daysOf = (r: IncidentRecord) =>
    typeof r.daysAway === "number" && Number.isFinite(r.daysAway) ? r.daysAway : 0;
  return {
    bySeverity: SEVERITIES.map((label) => ({
      label,
      value: records.filter((r) => r.severity === label).length,
    })),
    lostTimeCases: records.filter((r) => r.severity === "Days away from work").length,
    daysAway: records.reduce((sum, r) => sum + daysOf(r), 0),
    daysAwayIn: (monthKey: string) =>
      records
        .filter((r) => r.eventDate.startsWith(monthKey))
        .reduce((sum, r) => sum + daysOf(r), 0),
  };
}
// Model-written answers and token totals; missing values count as zero.
function modelUse(rows: QuestionLogEntry[]) {
  const sum = (pick: (q: QuestionLogEntry) => number | null | undefined) =>
    rows.reduce((n, q) => n + (Number(pick(q)) || 0), 0);
  return [
    rows.filter((q) => q.modelWritten === true).length,
    sum((q) => q.inputTokens),
    sum((q) => q.outputTokens),
  ];
}
