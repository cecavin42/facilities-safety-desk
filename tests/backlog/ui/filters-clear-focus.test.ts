// Written by Claude (fix-ux-307, Nov 30, 2026). Finding ux-307.
// The "Clear filters" button is shown only while a filter is set. Clicking it
// empties the filters, so the button disappears while it has keyboard focus
// and the browser drops focus to the page body. The fix moves focus to the
// search box after clearing. Invented fixtures only (Northfield).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Filters, { EMPTY_FILTERS, type FilterState } from "../../../src/components/Filters";

type AnyEl = ReactElement<Record<string, unknown>>;

// Render Filters once on the server and keep the element tree it returned,
// so the test can reach the click handler and the search box's ref.
function renderTree(value: FilterState, onChange: (f: FilterState) => void) {
  let tree: ReactNode = null;
  function Capture() {
    tree = Filters({ value, onChange });
    return tree;
  }
  const html = renderToStaticMarkup(createElement(Capture));
  return { html, tree };
}

function find(node: ReactNode, match: (el: AnyEl) => boolean): AnyEl | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = find(child, match);
      if (hit) return hit;
    }
    return undefined;
  }
  if (!isValidElement(node)) return undefined;
  const el = node as AnyEl;
  if (match(el)) return el;
  return find(el.props.children as ReactNode, match);
}

const northfield: FilterState = { ...EMPTY_FILTERS, search: "Northfield boiler room", status: "Open" };
const isClear = (el: AnyEl) => el.type === "button" && el.props.className === "filter-clear";
const isSearch = (el: AnyEl) => el.type === "input" && el.props.type === "search";

test("[ux-307] clearing the filters moves keyboard focus to the search box", () => {
  let cleared: FilterState | null = null;
  const { tree } = renderTree(northfield, (f) => {
    cleared = f;
  });
  const button = find(tree, isClear);
  const search = find(tree, isSearch);
  assert.ok(button, "the Clear filters button is shown while a filter is set");
  assert.ok(search, "the search box is shown");
  const ref = (search as unknown as { ref?: unknown }).ref ?? search.props.ref;
  assert.ok(ref && typeof ref === "object" && "current" in ref, "the search box has no ref to move focus to");
  let focused = 0;
  (ref as { current: unknown }).current = { focus: () => (focused += 1) };
  (button.props.onClick as () => void)();
  assert.deepEqual(cleared, EMPTY_FILTERS, "clearing still empties every filter");
  assert.equal(focused, 1, "focus was not moved to the search box after clearing");
});

test("[ux-307] guard: the Clear filters button still shows only while a filter is set", () => {
  const empty = renderTree({ ...EMPTY_FILTERS }, () => {}).html;
  assert.doesNotMatch(empty, /Clear filters/);
  const set = renderTree(northfield, () => {}).html;
  assert.match(set, /Clear filters/);
  assert.match(set, /type="search"[^>]*value="Northfield boiler room"/);
});
