-- database-103: the sign-in route removes counts whose window ran out over a
-- day ago (DELETE ... WHERE resets_at < now() - interval '1 day'). This index
-- lets that clean-up find them without reading the whole table.
CREATE INDEX IF NOT EXISTS auth_attempts_resets_idx ON auth_attempts (resets_at);
