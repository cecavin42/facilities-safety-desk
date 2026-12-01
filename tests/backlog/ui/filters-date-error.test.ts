// Written by Claude (fix-ux-308, Nov 30, 2026). Finding ux-308.
// A From date after the To date sets filterError, and applyFilters then
// returns no records. The Filters button could close the panel while the bad
// dates stayed set: the error stayed on screen but the From and To fields it
// describes were gone. The panel now stays open while the date error is set.
// The panel's open state is local (useState), so these tests stand in for
// "the person clicked Filters to close it" by making useState report closed.
// Invented fixtures only (Northfield, 1979).
import { test, mock, afterEach } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Filters, { EMPTY_FILTERS, applyFilters, type FilterState } from "../../../src/components/Filters";
import type { IncidentRecord } from "../../../src/lib/options";

const noop = () => {};
const badDates: FilterState = { ...EMPTY_FILTERS, from: "1979-05-10", to: "1979-05-01" };
const goodDates: FilterState = { ...EMPTY_FILTERS, from: "1979-05-01", to: "1979-05-10" };

afterEach(() => mock.restoreAll());

/** Render the filters as they look after the person closed the panel. */
function renderClosed(value: FilterState) {
  const real = React.useState;
  mock.method(React, "useState", (init: unknown) =>
    typeof init === "boolean" ? [false, noop] : real(init as never),
  );
  return renderToStaticMarkup(createElement(Filters, { value, onChange: noop }));
}

test("[ux-308] a date-range error keeps the From and To fields on screen after the panel is closed", () => {
  const html = renderClosed(badDates);
  assert.match(html, /role="alert"[^>]*>The start date must be on or before the end date\./);
  assert.match(html, /<input type="date"[^>]*value="1979-05-10"/, "the From field the error describes is not shown");
  assert.match(html, /<input type="date"[^>]*value="1979-05-01"/, "the To field the error describes is not shown");
  assert.match(html, /aria-expanded="true"/, "the Filters button says closed while the panel shows");
});

test("[ux-308] guard: the list is still empty while From is after To", () => {
  const record = {
    id: "R-1979-0001",
    eventDate: "1979-05-05",
    location: "Northfield",
  } as unknown as IncidentRecord;
  assert.deepEqual(applyFilters([record], badDates), []);
});

test("[ux-308] guard: with valid dates, closing the panel still hides the fields", () => {
  const html = renderClosed(goodDates);
  assert.doesNotMatch(html, /<input type="date"/);
  assert.doesNotMatch(html, /role="alert"/);
  assert.match(html, /aria-expanded="false"/);
});

test("[ux-308] guard: with no filters the panel starts closed", () => {
  const html = renderToStaticMarkup(createElement(Filters, { value: { ...EMPTY_FILTERS }, onChange: noop }));
  assert.doesNotMatch(html, /<input type="date"/);
  assert.match(html, /aria-expanded="false"/);
});
