// Authenticator changes need a sign-in from the last 15 minutes. One rule for
// the server check (requireFreshUser) and for the page that warns up front.
export const FRESH_SIGN_IN_MS = 15 * 60_000;
export function signedInRecently(createdAt: Date | string, now = Date.now()) {
  const age = now - new Date(createdAt).getTime();
  return Number.isFinite(age) && age <= FRESH_SIGN_IN_MS;
}
