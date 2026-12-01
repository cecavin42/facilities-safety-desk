// Written by Claude (big run, task fix-efficiency-306, Nov 30, 2026).
// Finding efficiency-306: the overview chart picked its six months from the UTC
// date, so on a month's last evening in Central time it showed next month empty
// and dropped the oldest month. Records are invented (Northfield).
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import OverviewChart from "../../../src/components/OverviewChart";
import type { IncidentRecord } from "../../../src/lib/options";

const records = [
  { id: "n-1", eventDate: "2026-06-20", location: "Northfield Hall" },
  { id: "n-2", eventDate: "2026-11-15", location: "Northfield Hall" },
  { id: "n-3", eventDate: "2026-11-30", location: "Northfield Annex" },
] as unknown as IncidentRecord[];

function labelsAt(iso: string) {
  mock.timers.enable({ apis: ["Date"], now: new Date(iso) });
  try {
    const html = renderToStaticMarkup(createElement(OverviewChart, { records }));
    const aria = html.match(/aria-label="([^"]*)"/)?.[1] ?? "";
    return aria.split("; ");
  } finally {
    mock.timers.reset();
  }
}

test("[efficiency-306] Nov 30, 7 pm Central (already Dec 1 in UTC) still shows Jun to Nov", () => {
  assert.deepEqual(labelsAt("2026-12-01T01:00:00Z"), [
    "Jun: 1 reports",
    "Jul: 0 reports",
    "Aug: 0 reports",
    "Sep: 0 reports",
    "Oct: 0 reports",
    "Nov: 2 reports",
  ]);
});

test("[efficiency-306] guard: the middle of the month is unchanged", () => {
  const labels = labelsAt("2026-11-15T18:00:00Z");
  assert.equal(labels[0], "Jun: 1 reports");
  assert.equal(labels[5], "Nov: 2 reports");
});

test("[efficiency-306] guard: once it is Dec 1 in Central the window moves to Jul to Dec", () => {
  const labels = labelsAt("2026-12-01T07:00:00Z");
  assert.equal(labels[0], "Jul: 0 reports");
  assert.equal(labels[4], "Nov: 2 reports");
  assert.equal(labels[5], "Dec: 0 reports");
});
