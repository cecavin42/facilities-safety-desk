// Written by Claude (fix-ux-508, Nov 30, 2026). Finding ux-508.
// The authenticator section returned null while it was still loading, so
// "Checking security settings…" never showed, and when /api/account/security
// failed the error paragraph sat after that early return and never rendered.
// A plain server render runs no effects, so the first render shows the loading
// state; the later states are checked through the exported visibility rule
// the component itself uses. Fixtures are invented (Northfield).
import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import TwoFactorSettings, {
  twoFactorSectionHidden,
} from "../../../src/components/TwoFactorSettings";

test("[ux-508] the first render shows the loading text instead of nothing", () => {
  const html = renderToStaticMarkup(createElement(TwoFactorSettings));
  assert.match(html, /Checking security settings/);
  assert.match(html, /Authenticator protection/);
});

test("[ux-508] a failed security check keeps the section, so its error can show", () => {
  assert.equal(
    twoFactorSectionHidden({
      loading: false,
      available: false,
      enabled: false,
      error: "Northfield security check failed",
    }),
    false,
  );
});

test("[ux-508] the section is not hidden while loading", () => {
  assert.equal(
    twoFactorSectionHidden({ loading: true, available: false, enabled: false, error: "" }),
    false,
  );
});

test("[ux-508 guard] still hidden where MFA is off and the account has none", () => {
  assert.equal(
    twoFactorSectionHidden({ loading: false, available: false, enabled: false, error: "" }),
    true,
  );
});

test("[ux-508 guard] shown where MFA is available or already enabled", () => {
  assert.equal(
    twoFactorSectionHidden({ loading: false, available: true, enabled: false, error: "" }),
    false,
  );
  assert.equal(
    twoFactorSectionHidden({ loading: false, available: false, enabled: true, error: "" }),
    false,
  );
});

test("[ux-508 guard] the loading render offers no password form yet", () => {
  const html = renderToStaticMarkup(createElement(TwoFactorSettings));
  assert.doesNotMatch(html, /type="password"/);
  assert.doesNotMatch(html, /Set up authenticator|Disable authenticator/);
});
