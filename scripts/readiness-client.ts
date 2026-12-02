import { readFile, mkdir } from "node:fs/promises";
import { createHmac } from "node:crypto";
import { Pool } from "pg";
// Where the readiness checks run (robustness-407). The defaults are the fixed
// local ports; an isolated copy is chosen in the shell with READINESS_BASE_URL
// and READINESS_DB_PORT. Both must stay on 127.0.0.1.
export function readinessTarget(env: NodeJS.ProcessEnv = process.env) {
  const problem = "READINESS_BASE_URL must be http://127.0.0.1:<port>.";
  let base: URL;
  try {
    base = new URL(env.READINESS_BASE_URL?.trim() || "http://127.0.0.1:3103");
  } catch {
    throw new Error(problem);
  }
  if (
    base.protocol !== "http:" ||
    base.hostname !== "127.0.0.1" ||
    !base.port ||
    base.pathname !== "/" ||
    base.search ||
    base.hash ||
    base.username ||
    base.password
  )
    throw new Error(problem);
  const dbPort = env.READINESS_DB_PORT?.trim() || "54331";
  if (!/^[1-9][0-9]{0,4}$/.test(dbPort) || Number(dbPort) > 65535)
    throw new Error("READINESS_DB_PORT must be a port number.");
  return { base: base.origin, dbPort };
}
export function requireLocalDatabase(
  databaseUrl: string | undefined,
  dbPort: string,
) {
  let url: URL;
  try {
    url = new URL(databaseUrl ?? "");
  } catch {
    throw new Error("Requires isolated local database.");
  }
  if (url.hostname !== "127.0.0.1" || url.port !== dbPort)
    throw new Error("Requires isolated local database.");
  return url;
}
const TARGET = readinessTarget();
export const BASE = TARGET.base;
type Query = Pick<Pool, "query">;
// The sign-in counters of the review accounts (keyed like the sign-in route:
// an HMAC of the address) and the library's rate-limit rows for this machine's
// own addresses. Lockouts of other accounts stay.
const LOOPBACK_KEYS = ["127.0.0.1", "::1", "::ffff:127.0.0.1", "no-trusted-ip"];
export function testLockoutKeys(emails: string[], secret: string) {
  return emails.map((e) =>
    createHmac("sha256", secret).update(e.trim().toLowerCase()).digest("hex"),
  );
}
export async function clearTestLockouts(
  pool: Query,
  emails: string[],
  secret = process.env.BETTER_AUTH_SECRET,
) {
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set.");
  await pool.query("DELETE FROM auth_attempts WHERE key = ANY($1::text[])", [
    testLockoutKeys(emails, secret),
  ]);
  await pool.query(
    `DELETE FROM "rateLimit" WHERE split_part(key, '|', 1) = ANY($1::text[])`,
    [LOOPBACK_KEYS],
  );
}
// The reports one run of test:concurrency made (its run tag, alone or with a
// number after it) and the request batches that point at them.
export async function removeSyntheticReports(pool: Query, tag: string) {
  if (
    !/^SYNTHETIC CONCURRENCY [0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(tag)
  )
    throw new Error("Not a synthetic run tag.");
  const { rows } = await pool.query(
    "DELETE FROM incident_records WHERE description = $1 OR description LIKE $2 RETURNING id",
    [tag, tag + " %"],
  );
  const ids = rows.map((r: { id: string }) => r.id);
  if (ids.length)
    await pool.query(
      "DELETE FROM record_batches WHERE record_ids && $1::text[]",
      [ids],
    );
  return ids.length;
}
export class Client {
  cookies = new Map<string, string>();
  async request(path: string, method = "GET", body?: unknown) {
    const form = body instanceof FormData;
    const r = await fetch(BASE + path, {
      method,
      headers: {
        Origin: BASE,
        Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
        ...(form ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : form ? body : JSON.stringify(body),
      redirect: "manual",
    });
    for (const value of r.headers.getSetCookie()) {
      const p = value.split(";", 1)[0];
      const i = p.indexOf("=");
      if (i > 0) {
        if (p.slice(i + 1)) this.cookies.set(p.slice(0, i), p.slice(i + 1));
        else this.cookies.delete(p.slice(0, i));
      }
    }
    const text = await r.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
    return { status: r.status, data, headers: r.headers };
  }
  login(email: string, password: string) {
    return this.request("/api/auth/sign-in/email", "POST", {
      email,
      password,
      rememberMe: false,
    });
  }
}
export async function localSetup() {
  await mkdir("test-results", { recursive: true });
  process.loadEnvFile(".env.local");
  const url = requireLocalDatabase(process.env.DATABASE_URL, TARGET.dbPort);
  const pool = new Pool({ connectionString: url.toString() });
  const accounts = JSON.parse(
    await readFile(".local/review-accounts.json", "utf8"),
  ) as { email: string; password: string; role: string }[];
  await clearTestLockouts(pool, accounts.map((a) => a.email));
  const admin = new Client();
  const a = accounts.find((a) => a.role === "admin")!;
  if ((await admin.login(a.email, a.password)).status !== 200)
    throw new Error("Local admin login failed.");
  return { pool, accounts, admin };
}
