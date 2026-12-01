-- Authenticator codes already accepted at sign-in, so that one code signs in
-- once (wiring-505, auth-13). Only a hash of the account and the code is
-- kept, for two minutes (the sign-in route clears older rows).
CREATE TABLE used_totp_codes (
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  used_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, code_hash)
);
CREATE INDEX used_totp_codes_used_at_idx ON used_totp_codes(used_at);
