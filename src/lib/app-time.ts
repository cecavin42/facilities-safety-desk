// The calendar on the wall where the work happens.
//
// A server keeps UTC. Nashville is five or six hours behind it, so from six in
// the evening (seven in summer) the UTC date is already tomorrow, and
// tomorrow's date passed the rule "not in the future". "Today" follows the
// organisation's time zone instead, the same in the browser and on the server.
export const APP_TIME_ZONE = "America/Chicago";

// The calendar date (YYYY-MM-DD) in the organisation's time zone.
export function localDate(at: Date = new Date(), timeZone: string = APP_TIME_ZONE): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(at);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
