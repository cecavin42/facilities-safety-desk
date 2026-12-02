export class SessionEndedError extends Error {}
// What a person sees when a reply is not the app's own JSON: a host's error
// page (a time-out, a size limit) or an empty body. Before this, the parser's
// words were shown ("Unexpected token '<' ... is not valid JSON").
export const NOT_THE_APP =
  "The server did not answer as expected. Please try again in a moment.";
export const NO_ANSWER =
  "The service did not answer in time. Please try again in a moment.";
export const NO_CONNECTION =
  "Could not reach the server. Check your connection and try again.";
// robustness-203: a save that lost the connection may or may not have arrived.
export const NO_CONNECTION_SAVE =
  "Could not reach the server, so this change may not have been saved. Check your connection, then reload the page to see whether it went through before sending it again.";
export const TOO_LARGE =
  "The request is too large for the server. Try a smaller file or less text.";

function plainMessage(status: number) {
  if (status === 413) return TOO_LARGE;
  if (status === 502 || status === 503 || status === 504) return NO_ANSWER;
  return NOT_THE_APP;
}

// Reads a response body as JSON without throwing: a proxy, timeout or crash
// page can be HTML or plain text, and its parser error must never reach the
// screen (ux-501). Returns null when the body is empty or not JSON.
export async function readJsonBody(response: Response): Promise<unknown> {
  const text = await response.text().catch(() => "");
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// The server's own message when it sent one, else a plain message by status.
export function errorMessage(
  status: number,
  data: unknown,
  fallback = "The request could not be completed.",
): string {
  const body = (data ?? {}) as { error?: unknown; message?: unknown };
  if (typeof body.error === "string" && body.error) return body.error;
  if (typeof body.message === "string" && body.message) return body.message;
  if (status >= 500)
    return "The service is unavailable. Nothing was changed. Please retry.";
  return fallback;
}

// The slowest routes reached through api() may run for 60 s on the server
// (maxDuration in src/app/api/sources), so the default limit sits above that.
export const API_TIMEOUT_MS = 70_000;
export const API_TIMEOUT_MESSAGE =
  "The server did not answer in time. Your entry is still here; try again.";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    // The name stays "Error": callers and tests read errors as "Error: <message>".
    super(message);
  }
}

// The Source library's file limit, the same as createSource's in sources.ts.
// The host refuses bodies over 4.5 MB with a page of its own, so the page
// checks the size before sending and names a host 413 the same way.
export const UPLOAD_MAX_BYTES = 4_000_000;
export const UPLOAD_TOO_LARGE = "Choose a nonempty file up to 4 MB.";

/** The reply's JSON, or undefined when the body is not JSON. */
export async function readJson(response: Response) {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

/** Sends a source upload form; refuses a file over 4 MB before sending. */
export async function sendUpload<T>(url: string, form: FormData): Promise<T> {
  const file = form.get("file");
  if (file instanceof File && file.size > UPLOAD_MAX_BYTES)
    throw new Error(UPLOAD_TOO_LARGE);
  const response = await fetch(url, { method: "POST", body: form });
  const data = await readJson(response);
  if (data === undefined)
    throw new Error(response.status === 413 ? UPLOAD_TOO_LARGE : NOT_THE_APP);
  if (!response.ok)
    throw new Error(
      typeof data.error === "string" ? data.error : "Upload failed.",
    );
  return data;
}

export async function api<T>(
  url: string,
  init?: RequestInit,
  options?: { redirectOnUnauthorized?: boolean; timeoutMs?: number },
): Promise<T> {
  const limit = AbortSignal.timeout(options?.timeoutMs ?? API_TIMEOUT_MS);
  const signal = init?.signal ? AbortSignal.any([init.signal, limit]) : limit;
  // Our own time limit ran out (not the caller's cancel).
  const timedOut = () => limit.aborted && !init?.signal?.aborted;
  let response: Response;
  try {
    response = await fetch(url, {
      cache: "no-store",
      ...init,
      signal,
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
  } catch (error) {
    if (timedOut()) throw new Error(API_TIMEOUT_MESSAGE);
    // A request the page cancelled itself stays a cancellation.
    if (init?.signal?.aborted || (error as { name?: unknown })?.name === "AbortError")
      throw error;
    const method = (init?.method ?? "GET").toUpperCase();
    throw new Error(method === "GET" || method === "HEAD" ? NO_CONNECTION : NO_CONNECTION_SAVE);
  }
  // The sign-in redirect does not depend on what the body holds.
  if (response.status === 401 && options?.redirectOnUnauthorized !== false) {
    window.location.replace("/sign-in");
    throw new SessionEndedError("Your session has ended. Sign in again.");
  }
  let data: unknown;
  try {
    data = JSON.parse(await response.text());
  } catch (error) {
    if (timedOut()) throw new Error(API_TIMEOUT_MESSAGE);
    if (init?.signal?.aborted) throw error;
    throw new Error(plainMessage(response.status));
  }
  if (!response.ok) {
    const body = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
    throw new ApiError(
      typeof body.error === "string"
        ? body.error
        : typeof body.message === "string"
          ? body.message
          : data && typeof data === "object"
            ? "The request could not be completed."
            : plainMessage(response.status),
      typeof body.code === "string" ? body.code : undefined,
    );
  }
  return data as T;
}

// The pending two-factor sign-in lasts ten minutes; after that the library
// answers INVALID_TWO_FACTOR_COOKIE ("Invalid two factor cookie"). Say it plainly.
export function verifyErrorText(e: unknown): string {
  if (e instanceof ApiError && e.code === "INVALID_TWO_FACTOR_COOKIE")
    return "Your sign-in waited too long. Start sign-in again.";
  return e instanceof Error ? e.message : "Verification failed.";
}
