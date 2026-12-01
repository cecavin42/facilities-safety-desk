// ux-504: the sign-in page shows the real wait on a 429. Two limits answer
// 429: the per-address lock in api/auth/[...all]/route.ts (Retry-After 900)
// and the library limiter (X-Retry-After, in seconds, often under a minute).
// Without a readable header the old, cautious 15-minute text stays.
type HeaderSource = { get(name: string): string | null };

function retryAfterSeconds(headers: HeaderSource): number | null {
  for (const name of ["Retry-After", "X-Retry-After"]) {
    const raw = headers.get(name)?.trim();
    if (raw && /^\d+$/.test(raw)) {
      const seconds = Number(raw);
      if (seconds > 0) return seconds;
    }
  }
  return null;
}

export function signInErrorMessage(response: {
  status: number;
  headers: HeaderSource;
}): string {
  if (response.status === 429) {
    const seconds = retryAfterSeconds(response.headers);
    if (seconds === null)
      return "Too many attempts. Wait 15 minutes before trying again.";
    const minutes = Math.max(1, Math.ceil(seconds / 60));
    return `Too many attempts. Try again in about ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
  }
  return response.status >= 500
    ? "Sign-in is not available. Ask the administrator to check the server setup."
    : "Unable to sign in. Check your email and password, or ask an administrator about access.";
}
