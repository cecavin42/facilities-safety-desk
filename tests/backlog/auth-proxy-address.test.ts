// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-auth-proxy-address.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: auth-15. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { getIP } from "@better-auth/core/utils/ip";
import { authOptions } from "../../src/lib/auth-config";

// The sign-in library's own limit (20 sign-in tries a minute) counts by the
// address it reads from X-Forwarded-For. Behind a second proxy that header
// holds two addresses, the library finds none it can trust, and every
// visitor shares one count. FSA_TRUSTED_PROXIES names the proxies in front
// of the app, so the address before them is read.
function withEnv<T>(env: Record<string, string | undefined>, work: () => T) {
  const saved = Object.fromEntries(Object.keys(env).map((n) => [n, process.env[n]]));
  for (const [n, v] of Object.entries(env))
    if (v === undefined) delete process.env[n];
    else process.env[n] = v;
  try {
    return work();
  } finally {
    for (const [n, v] of Object.entries(saved))
      if (v === undefined) delete process.env[n];
      else process.env[n] = v;
  }
}
const base = {
  BETTER_AUTH_SECRET: "test-secret-only-".repeat(4),
  BETTER_AUTH_URL: "https://desk.example.invalid",
  NODE_ENV: "production",
};
const addressFor = (forwarded: string, env: Record<string, string | undefined>) =>
  withEnv({ ...base, ...env }, () => {
    const pool = new Pool();
    try {
      const options = authOptions(pool);
      return getIP(
        new Headers({ "x-forwarded-for": forwarded }),
        options as Parameters<typeof getIP>[1],
      );
    } finally {
      void pool.end();
    }
  });

test("[auth-15] behind a named second proxy, each visitor is counted by their own address", () => {
  const env = { FSA_TRUSTED_PROXIES: "10.0.0.0/8" };
  const seen = new Set<string | null>();
  for (let i = 1; i <= 24; i++)
    seen.add(addressFor(`203.0.113.${i}, 10.0.0.1`, env));
  assert.equal(seen.size, 24);
  assert.ok(!seen.has(null));
  assert.equal(addressFor("203.0.113.7, 10.0.0.1", env), "203.0.113.7");
});

test("[auth-15] an address a visitor writes into the header is not trusted more than before", () => {
  // With the proxy named, an address the visitor put in front is skipped:
  // the address the proxy saw is the one counted.
  assert.equal(
    addressFor("198.51.100.9, 203.0.113.7, 10.0.0.1", { FSA_TRUSTED_PROXIES: "10.0.0.0/8" }),
    "203.0.113.7",
  );
  // Without the setting (Vercel, one address in the header) nothing changes.
  assert.equal(addressFor("203.0.113.7", { FSA_TRUSTED_PROXIES: undefined }), "203.0.113.7");
  assert.equal(addressFor("203.0.113.7, 10.0.0.1", { FSA_TRUSTED_PROXIES: undefined }), null);
});

test("[auth-15] the library's warnings reach the server log; nothing else does", () => {
  const options = withEnv(base, () => {
    const pool = new Pool();
    try {
      return authOptions(pool);
    } finally {
      void pool.end();
    }
  });
  const logger = options.logger as {
    disabled?: boolean;
    log?: (level: string, message: string) => void;
  };
  assert.notEqual(logger.disabled, true);
  const original = console.warn;
  const written: string[] = [];
  console.warn = (...args: unknown[]) => void written.push(args.join(" "));
  try {
    logger.log?.("warn", "Rate limiting could not determine a client IP");
    logger.log?.("error", "something with postgres://user:secret@host/db");
    logger.log?.("info", "ordinary information");
  } finally {
    console.warn = original;
  }
  assert.equal(written.length, 1);
  assert.match(written[0], /could not determine a client IP/);
});
