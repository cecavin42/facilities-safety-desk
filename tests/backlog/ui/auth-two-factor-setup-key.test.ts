// Written by Claude (big run, task fix-ux-509, Nov 30, 2026), adapted from
// forrest/quality-pass b61fa72 (tests/quality-auth-two-factor-setup.test.ts).
// Backlog row: auth-14. Finding: ux/509.
// Two-step sign-in set-up showed only a QR picture; the key inside it was never
// shown as text, so a screen-reader user, or someone whose authenticator app is
// on the same phone as the browser, could not finish set-up.
// Run with: node node_modules/tsx/dist/cli.mjs --test <this file>
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import * as settings from "../../../src/components/TwoFactorSettings";

const source = readFileSync(
  path.join(__dirname, "..", "..", "..", "src", "components", "TwoFactorSettings.tsx"),
  "utf8",
);

test("[auth-14] the key is read from the set-up address and grouped in fours", () => {
  const setupKey = (settings as { setupKey?: (uri: string) => string }).setupKey;
  assert.equal(typeof setupKey, "function", "TwoFactorSettings exports no setupKey");
  const uri =
    "otpauth://totp/Northfield%20Desk:pat%40northfield.test?secret=JBSWY3DPEHPK3PXP&issuer=Northfield%20Desk&digits=6&period=30";
  assert.equal(setupKey!(uri), "JBSW Y3DP EHPK 3PXP");
  assert.equal(setupKey!("not an address"), "");
  assert.equal(setupKey!("otpauth://totp/Northfield?issuer=Northfield"), "");
});

test("[auth-14] the set-up step shows the key as text with a copy button", () => {
  assert.match(source, /setupKey\(setup\.totpURI\)/);
  assert.match(source, /Or type this key into your app/);
  assert.match(source, /Copy key/);
});

test("[auth-14 guard] the QR picture and the six-digit code check stay", () => {
  assert.match(source, /alt="Private authenticator setup QR code"/);
  assert.match(source, /QRCode\.toDataURL\(/);
  assert.match(source, /pattern="\[0-9\]\{6\}"/);
});
