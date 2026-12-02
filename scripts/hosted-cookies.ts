import assert from "node:assert/strict";

// robustness-406: the session cookie is found by name and checked on its own,
// so a strong sibling cookie cannot hide a weak session cookie.
const sessionNames = new Set(["fsa.session_token", "__Secure-fsa.session_token"]);

function parse(line: string) {
  const [pair, ...rest] = line.split(";");
  const name = pair.split("=", 1)[0].trim();
  const attrs = rest.map((a) => a.trim().toLowerCase());
  return { name, attrs };
}

export function assertSessionCookieAttributes(setCookies: string[]) {
  const parsed = setCookies.map(parse);
  const session = parsed.filter((c) => sessionNames.has(c.name));
  assert.ok(session.length > 0, "The session cookie was not set at sign-in.");
  for (const c of session)
    assert.ok(
      c.attrs.includes("httponly") &&
        c.attrs.includes("secure") &&
        c.attrs.includes("samesite=lax"),
      "Secure session cookie attributes are required.",
    );
  for (const c of parsed)
    assert.ok(c.attrs.includes("secure"), "Every cookie over HTTPS must be Secure.");
}
