import { betterAuth } from "better-auth";
import { admin, twoFactor } from "better-auth/plugins";
import type { Pool } from "pg";
import { authOrigins } from "./auth-url";

// How long a sign-in lasts, counted from the sign-in itself. The sign-in
// library's own setting (expiresIn, below) is not enough: for a session
// without "remember me" it keeps one day regardless, so currentUser() in
// server-access.ts applies this limit on every request.
export const SESSION_HOURS = 8;

// The sign-in address, when it is one sign-in may use: HTTPS, or http on this
// computer, and no user name or password in it. Null otherwise.
function signInUrl(base: string) {
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    return null;
  }
  if (
    url.username ||
    url.password ||
    (url.protocol !== "https:" &&
      !(
        url.protocol === "http:" &&
        ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
      ))
  )
    return null;
  return url;
}
export function authOptions(pool: Pool) {
  const secret = process.env.BETTER_AUTH_SECRET;
  const { base: baseURL, trusted } = authOrigins();
  if (!secret || secret.length < 32 || !baseURL)
    throw new Error("Authentication is not configured");
  const url = signInUrl(baseURL);
  if (!url) throw new Error("Authentication requires HTTPS");
  return {
    appName: "Facilities Safety Desk",
    baseURL: url.origin,
    secret,
    database: pool,
    trustedOrigins: trusted.includes(url.origin)
      ? trusted
      : [url.origin, ...trusted],
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 15,
      maxPasswordLength: 128,
      requireEmailVerification: false,
    },
    session: {
      expiresIn: 60 * 60 * SESSION_HOURS,
      disableSessionRefresh: true,
      updateAge: 60 * 30,
      freshAge: 60 * 15,
      cookieCache: { enabled: false },
    },
    rateLimit: {
      enabled: true,
      storage: "database" as const,
      window: 60,
      max: 100,
      customRules: { "/sign-in/email": { window: 60, max: 20 } },
    },
    advanced: {
      cookiePrefix: "fsa",
      useSecureCookies: url.protocol === "https:",
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax" as const,
        secure: url.protocol === "https:",
      },
    },
    plugins: [admin(), twoFactor()],
    logger: { disabled: true },
    telemetry: { enabled: false },
  };
}
export function createAuth(pool: Pool) {
  return betterAuth(authOptions(pool));
}
// True when this deployment has what authOptions needs to run sign-in: a secret
// of at least 32 characters and a sign-in address that authOptions accepts. A
// Vercel preview that shares the live database has no address by design (see
// auth-url.ts).
export function signInConfigured(env: NodeJS.ProcessEnv = process.env) {
  const secret = env.BETTER_AUTH_SECRET;
  const base = authOrigins(env).base;
  return Boolean(secret && secret.length >= 32 && base && signInUrl(base));
}
