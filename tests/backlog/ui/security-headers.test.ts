// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/security-headers.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: plat-05. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import nextConfig from "../../../next.config";

async function headersForEveryPath() {
  const rules = await nextConfig.headers!();
  const all = rules.find((rule) => rule.source === "/:path*");
  assert.ok(all, "one rule covers every path");
  return new Map(all.headers.map((h) => [h.key.toLowerCase(), h.value]));
}

test("[plat-05] every response carries the browser protections a security review asks for", async () => {
  const headers = await headersForEveryPath();
  // Private data: never kept by a browser or a proxy.
  assert.equal(headers.get("cache-control"), "no-store");
  assert.equal(headers.get("x-content-type-options"), "nosniff");
  // No other site may show these pages inside a frame.
  assert.equal(headers.get("x-frame-options"), "DENY");
  assert.equal(headers.get("referrer-policy"), "same-origin");
  // Only over an encrypted connection, for two years.
  assert.match(
    headers.get("strict-transport-security") ?? "",
    /^max-age=63072000(;|$)/,
  );
  // The app uses no camera, microphone or location; say so.
  const permissions = headers.get("permissions-policy") ?? "";
  for (const feature of ["camera", "microphone", "geolocation"])
    assert.match(permissions, new RegExp(`${feature}=\\(\\)`));
});

test("[plat-05] the content security policy holds the parts that cannot break a page", async () => {
  const policy = (await headersForEveryPath()).get("content-security-policy") ?? "";
  const parts = policy.split(";").map((p) => p.trim());
  for (const part of [
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ])
    assert.ok(parts.includes(part), `the policy should hold: ${part}`);
  // No rule on scripts or styles yet: the framework writes small scripts into
  // each page, and a rule without a per-request key for them would stop the app.
  assert.ok(!/script-src|style-src|default-src/.test(policy));
});

test("[plat-05] the framework is not named in a header", () => {
  assert.equal(nextConfig.poweredByHeader, false);
});
