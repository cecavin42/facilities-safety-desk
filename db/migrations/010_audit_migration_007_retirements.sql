-- Migration 007 retired three reference documents with a bare UPDATE, so the
-- audit page (it reads only audit_log) never showed those retirements. Record
-- one system entry (no actor) per version it retired, at the time it was
-- retired. Versions that already have a 'source.retired' entry (retired in the
-- app) are left alone, so this adds nothing on a second run or a fresh database.
-- Later data migrations should write their own audit entries the same way.
INSERT INTO audit_log (actor_id, action, target_id, details, occurred_at)
SELECT NULL, 'source.retired', v.id::text, '{"by": "migration 007"}'::jsonb, COALESCE(v.retired_at, now())
FROM source_versions v
WHERE v.document_id IN ('ut-sags130-k', 'ut-saad022-k', 'ut-saad021-k')
  AND v.state = 'retired'
  AND NOT EXISTS (
    SELECT 1 FROM audit_log a
    WHERE a.action = 'source.retired' AND a.target_id = v.id::text
  );
