-- wiring-107 / priv-02: why an unanswered question is kept out of the
-- managers' review list ("pay-medical", or "individual" for a decision about
-- one person). Empty for every other question.
ALTER TABLE question_log ADD COLUMN scope_rule text;
