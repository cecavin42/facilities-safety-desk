-- Why each question ended where it did, so the statistics can tell a gap in
-- the library from a refusal rule or a model call: "rule", "guide",
-- "guide-partial", "search", "nothing", "no-sources", "written", "assisted"
-- or "cancelled" (the person left before the reply). Empty on rows logged
-- before this column existed.
ALTER TABLE question_log ADD COLUMN stop_reason text;
