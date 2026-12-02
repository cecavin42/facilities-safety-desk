"use client";
import { useState } from "react";
// ux-404: dark to light, so neighbours differ in lightness (1.56:1 or more), not only in hue; each 3:1 or more on white.
export const SERIES = ["#0f2f57", "#8c3811", "#1c7f60", "#c08a12"];
export type Stack = { label: string; values: number[] };
export function Legend({ names }: { names: string[] }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-700">
      {names.map((name, i) => (
        <li key={name} className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-3 w-3 rounded-sm"
            style={{ background: SERIES[i] }}
          />
          {name}
        </li>
      ))}
    </ul>
  );
}
// The rows behind "Where incidents happen": places first, then equipment,
// each label saying which it is (the same labels as the CSV summary).
export function whereRows(
  byLocation: { label: string; value: number }[],
  byEquipment: { label: string; value: number }[],
): [string, number][] {
  return [
    ...byLocation.map((r): [string, number] => [`Location: ${r.label}`, r.value]),
    ...byEquipment.map((r): [string, number] => [`Equipment: ${r.label}`, r.value]),
  ];
}
export function DataTable({
  caption,
  head,
  rows,
}: {
  // Names the table for a screen reader and tells the three tables apart.
  caption: string;
  head: string[];
  rows: (string | number)[][];
}) {
  return (
    <details className="mt-4 rounded-lg border border-slate-200">
      <summary className="min-h-11 cursor-pointer p-3 text-sm font-semibold text-teal-800">
        View exact values as a table
        <span className="sr-only">: {caption}</span>
      </summary>
      <div
        className="data-table-scroll overflow-x-auto p-3"
        tabIndex={0}
        aria-label={`${caption} data`}
      >
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="bg-slate-50 text-xs text-slate-600">
            <tr>
              {head.map((h) => (
                <th scope="col" key={h} className="p-2">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) =>
                  j === 0 ? (
                    <th scope="row" key={j} className="p-2 font-normal">
                      {cell}
                    </th>
                  ) : (
                    <td key={j} className="p-2 tabular-nums">
                      {cell}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
export function StackedColumns({
  title,
  data,
  names,
  height = 180,
  unit = "records",
}: {
  // Names the chart's group of column buttons (two charts share the page).
  // Optional so other callers keep working; without it the old name stays.
  title?: string;
  data: Stack[];
  names: string[];
  height?: number;
  unit?: string;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const max = Math.max(
    1,
    ...data.map((d) => d.values.reduce((a, b) => a + b, 0)),
  );
  const current = data.find((d) => d.label === selected);
  return (
    <div className="min-w-0">
      <Legend names={names} />
      <p className="chart-instructions my-3 min-h-10 text-xs leading-5 text-slate-600">
        {current
          ? `${current.label}: ${names.map((n, i) => `${n} ${current.values[i]}`).join(" · ")}`
          : "Select, focus, or hover a column to inspect counts. Scroll the chart to see every period."}
      </p>
      <p className="mb-2 text-xs text-slate-500">
        Scale: 0–{max} {unit}
      </p>
      <div
        className="chart-scroll max-w-full overflow-x-auto pb-2"
        role="group"
        aria-label={title ? `${title} chart` : "Interactive time-series chart"}
      >
        <div className="flex gap-2" style={{ minWidth: data.length * 48 }}>
          {data.map((d) => {
            const total = d.values.reduce((a, b) => a + b, 0);
            const bottom = d.values.findIndex((v) => v > 0);
            return (
              <button
                type="button"
                key={d.label}
                onMouseEnter={() => setSelected(d.label)}
                onFocus={() => setSelected(d.label)}
                onClick={() => setSelected(d.label)}
                aria-label={`${d.label}: ${names.map((n, i) => `${n} ${d.values[i]}`).join(", ")}`}
                className={`flex min-w-10 flex-1 flex-col rounded px-1 focus-visible:outline-2 focus-visible:outline-teal-700 ${selected === d.label ? "bg-teal-50" : "hover:bg-slate-50"}`}
              >
                <span
                  className="chart-column flex w-full items-end border-b border-slate-300"
                  style={{ height }}
                >
                  <span
                    className="flex w-full flex-col-reverse overflow-hidden rounded-t"
                    style={{ height: `${(total / max) * 100}%` }}
                  >
                    {d.values.map((v, i) => (
                      <span
                        key={i}
                        style={{
                          flexGrow: v,
                          background: SERIES[i],
                          // ux-404: a white line between stacked segments.
                          boxShadow:
                            v > 0 && i > bottom ? "inset 0 -1px 0 #fff" : undefined,
                        }}
                      />
                    ))}
                  </span>
                </span>
                <span className="mt-2 whitespace-nowrap text-[11px] text-slate-600">
                  {d.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
export function HorizontalBars({
  data,
}: {
  data: { label: string; value: number }[];
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="space-y-3">
      {data.map((d) => (
        <li
          key={d.label}
          className="grid grid-cols-[minmax(0,1fr)_5rem_2rem] items-center gap-3 text-sm"
        >
          <span className="text-slate-700">{d.label}</span>
          <span
            aria-hidden="true"
            className="h-3 overflow-hidden rounded bg-slate-100"
          >
            <span
              className="block h-full rounded bg-teal-700"
              style={{ width: `${(d.value / max) * 100}%` }}
            />
          </span>
          <span className="text-right font-semibold tabular-nums">
            {d.value}
          </span>
        </li>
      ))}
    </ul>
  );
}
