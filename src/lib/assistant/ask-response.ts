// Plain-language errors for the assistant page (finding ux-201).
// The reply body is read safely: a timeout page in plain text, an empty body or a
// lost connection never reaches the person as a programmer's error text.

export const COULD_NOT_REACH = "Could not reach the assistant. Please retry.";
export const DID_NOT_ANSWER = "The assistant did not answer in time. Your question is kept; please retry.";
const SIGN_IN_AGAIN = "Your session has ended. Please sign in again, then retry your question.";
const NOT_COMPLETED = "The assistant could not complete this request.";
const INCOMPLETE = "The assistant returned an incomplete response. Please retry.";

/** An error whose message is already written for the person reading the page. */
export class AskError extends Error {}

export async function readAskResponse(response: Response): Promise<unknown> {
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const serverText = data && typeof data === "object" ? (data as { error?: unknown }).error : undefined;
    if (typeof serverText === "string" && serverText.trim()) throw new AskError(serverText);
    if (response.status === 401) throw new AskError(SIGN_IN_AGAIN);
    if (response.status >= 500 || data === null) throw new AskError(DID_NOT_ANSWER);
    throw new AskError(NOT_COMPLETED);
  }
  if (data === null || typeof data !== "object") throw new AskError(INCOMPLETE);
  return data;
}

export function incompleteResponse(): AskError {
  return new AskError(INCOMPLETE);
}

/** The text to show: our own written messages as they are, anything else (fetch or parse failures) as the fixed sentence. */
export function askErrorMessage(error: unknown): string {
  return error instanceof AskError ? error.message : COULD_NOT_REACH;
}
