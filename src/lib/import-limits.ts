// The browser preview and server must agree on import bounds.
export const MAX_IMPORT_ROWS = 5000;
export const MAX_CSV_BYTES = 5_000_000;
export const MAX_JSON_BYTES = 3_500_000;

// The body the store posts to /api/import; the preview measures this same body.
export function importRequestBody(
  records: unknown[],
  allowDuplicates: boolean,
  requestId: string,
) {
  return JSON.stringify({ records, allowDuplicates, requestId });
}
