// The Overview footer says when the records on screen last came from the
// server (the store checks again every 15 seconds), not a date fixed when the
// server process started.
export function freshnessLabel(
  loadedAt: Date | null,
  timeZone: string = "America/Chicago",
): string {
  if (!loadedAt) return "Records not loaded from the server yet";
  const time = loadedAt.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  });
  return `Records last loaded from the server at ${time}`;
}
