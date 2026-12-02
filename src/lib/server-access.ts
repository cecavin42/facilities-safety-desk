import "server-only";
import { inspect } from "node:util";
import { cache } from "react";
import { headers } from "next/headers";
import { auth } from "./auth";
import { SESSION_HOURS, signInConfigured } from "./auth-config";
import { authOrigins } from "./auth-url";
import { database } from "./database";
import { signedInRecently } from "./session-freshness";
import type { CurrentUser } from "./access";

export class HttpError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export async function currentUser(
  requestHeaders: Headers,
): Promise<CurrentUser | null> {
  // Where sign-in is switched off (a preview that shares the live database), a
  // visitor is simply signed out: pages send them to the sign-in page and the
  // API answers 401, instead of the page failing with a server error.
  if (!requestHeaders.get("cookie") || !signInConfigured()) return null;
  const session = await auth().api.getSession({
    headers: requestHeaders,
    query: { disableCookieCache: true },
  });
  if (!session) return null;
  // A sign-in ends SESSION_HOURS after it began. The sign-in library keeps a
  // session without "remember me" for a day whatever expiresIn says, so the
  // limit is applied here, on every request, from the time the session began.
  const {
    rows: [user],
  } = await database().query(
    'SELECT u.id, u.name, u.email, u.role, u.banned, u."twoFactorEnabled", s.mfa_verified FROM "user" u JOIN "session" s ON s."userId"=u.id WHERE u.id=$1 AND s.id=$2 AND s."createdAt" > now() - make_interval(hours => $3::int)',
    [session.user.id, session.session.id, SESSION_HOURS],
  );
  if (!user || user.banned || !["user", "admin"].includes(user.role))
    return null;
  // A password-only session is never sufficient after MFA is enabled.
  if (user.twoFactorEnabled && !user.mfa_verified) return null;
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}
// One render (layout, AdminOnly, page) shares one sign-in lookup per request.
export const pageUser = cache(async () => currentUser(await headers()));
export async function requireUser(request: Request, adminOnly = false) {
  const user = await currentUser(request.headers);
  if (!user) throw new HttpError("Sign in to continue.", 401);
  if (adminOnly && user.role !== "admin")
    throw new HttpError(
      "This action requires a safety manager or administrator.",
      403,
    );
  return user;
}
// Changes to accounts and to the Source library need a sign-in from the last
// 15 minutes. The refusal names what the person was changing.
export function staleSignIn(subject: "accounts" | "sources") {
  return new HttpError(
    subject === "sources"
      ? "Sign out and sign in again before changing the Source library: uploading, activating and retiring need a sign-in from the last 15 minutes."
      : "Sign out and sign in again before changing account access.",
    403,
  );
}
export async function requireFreshAdmin(
  request: Request,
  subject: "accounts" | "sources" = "accounts",
) {
  const user = await requireUser(request, true);
  const session = await auth().api.getSession({
    headers: request.headers,
    query: { disableCookieCache: true },
  });
  if (
    !session ||
    Date.now() - new Date(session.session.createdAt).getTime() > 15 * 60_000
  )
    throw staleSignIn(subject);
  return user;
}
export async function requireFreshUser(request: Request) {
  const user = await requireUser(request);
  const session = await auth().api.getSession({
    headers: request.headers,
    query: { disableCookieCache: true },
  });
  if (!session || !signedInRecently(session.session.createdAt))
    throw new HttpError(
      "Sign out and sign in again before changing authenticator settings.",
      403,
    );
  return user;
}
export function json(value: unknown, status = 200) {
  return Response.json(value, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}
// Faults that a retry can help with: the database is busy, restarting or out
// of reach for a moment (connection errors, Postgres classes 08 and 53, an
// administrator shutdown, a statement time-out, a lock or serialization
// conflict). Any other fault happens again on a retry, among them a database
// host name that does not exist (ENOTFOUND), which is a wrong DATABASE_URL.
const RETRY_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "EPIPE",
  "40001",
  "40P01",
  "55P03",
  "57014",
  "57P01",
  "57P02",
  "57P03",
]);
const RETRY_MESSAGES =
  /timeout exceeded when trying to connect|Connection terminated|Connection ended unexpectedly/i;

function errorCode(error: unknown) {
  return error && typeof error === "object" && "code" in error
    ? String((error as { code: unknown }).code)
    : "";
}

export function failure(error: unknown) {
  if (error instanceof HttpError)
    return json({ error: error.message }, error.status);
  // An unexpected fault goes to the server log, with its name and Postgres
  // code and any connection string removed, so that it can be found
  // afterwards. The person asking gets no detail of it.
  const code = errorCode(error);
  const detail =
    error instanceof Error ? (error.stack ?? error.message) : inspect(error);
  console.error(
    `[api] unexpected error${code ? ` (${code})` : ""}:`,
    detail.replace(/postgres(ql)?:\/\/\S+/gi, "[connection string]"),
  );
  const retry =
    RETRY_CODES.has(code) ||
    /^(08|53)/.test(code) ||
    (error instanceof Error && RETRY_MESSAGES.test(error.message));
  if (retry)
    return json(
      {
        error:
          "The service is unavailable. No change has been confirmed. Please retry.",
      },
      503,
    );
  return json(
    {
      error:
        "Something went wrong on the server. No change has been confirmed. The error was recorded.",
    },
    500,
  );
}
export async function readBody(
  request: Request,
  limit = 3_500_000,
): Promise<Record<string, unknown>> {
  const origin = request.headers.get("origin");
  if (
    request.headers.get("sec-fetch-site") === "cross-site" ||
    (origin && !authOrigins().trusted.includes(origin))
  )
    throw new HttpError("Cross-site requests are not allowed.", 403);
  if (
    !request.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("application/json")
  )
    throw new HttpError("Send JSON data.", 415);
  if (Number(request.headers.get("content-length")) > limit)
    throw new HttpError("Request is too large.", 413);
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError("Request body is required.");
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) {
        await reader.cancel();
        throw new HttpError("Request is too large.", 413);
      }
      parts.push(value);
    }
    const body: unknown = JSON.parse(Buffer.concat(parts).toString("utf8"));
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new Error();
    return body as Record<string, unknown>;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError("Request body must be a JSON object.");
  } finally {
    reader.releaseLock();
  }
}
