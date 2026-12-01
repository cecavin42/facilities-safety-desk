-- Questions that have passed the hourly question limit and are still being
-- answered (gate-18 race). The limit counts an account's rows in question_log
-- of the last hour plus its holds here, under a lock per account, and adds the
-- hold in the same step; the ask route removes the hold once the question's
-- log row is written or the answer failed. A hold that was never removed (a
-- request that was cut off) counts for one hour, like a question.
CREATE TABLE question_holds (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  asked_by text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  held_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX question_holds_asked_by_idx ON question_holds (asked_by, held_at);
