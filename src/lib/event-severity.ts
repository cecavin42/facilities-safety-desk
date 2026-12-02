import type { ReportInput } from "./options";

const NONE_ONLY = ["Near miss", "Unsafe condition"];

// ux-301: a near miss or unsafe condition must use severity None, but a
// severity the user already chose is kept aside and comes back when the event
// type changes back, so stepping through Near miss no longer loses it.
export function changeEventType(
  values: ReportInput,
  eventType: string,
  kept: string,
): { values: ReportInput; kept: string } {
  const severity = values.severity ?? "";
  if (NONE_ONLY.includes(eventType)) {
    return {
      values: { ...values, eventType, severity: "None" },
      kept: severity && severity !== "None" ? severity : kept,
    };
  }
  if (kept && severity === "None")
    return { values: { ...values, eventType, severity: kept }, kept: "" };
  return { values: { ...values, eventType }, kept };
}
