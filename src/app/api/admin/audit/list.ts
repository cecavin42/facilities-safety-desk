import { AUDIT_PAGE_SIZE } from "@/lib/access";
import { HttpError } from "@/lib/server-access";

type Query = (
  text: string,
  values?: unknown[],
) => Promise<{ rows: Record<string, unknown>[] }>;

// One page of the activity log, newest first. With `before` (an entry's id),
// the page holds the entries older than that one, so every entry can be
// reached by asking for the page after the last one shown.
export async function auditPage(query: Query, before: string | null) {
  if (before !== null && !/^[1-9]\d{0,17}$/.test(before))
    throw new HttpError("Choose where the activity list continues.", 400);
  return (
    await query(
      `SELECT a.id,a.action,COALESCE(t.name,sv.title,a.target_id) AS "targetId",a.details,a.occurred_at AS "occurredAt",u.name AS actor FROM audit_log a LEFT JOIN "user" u ON u.id=a.actor_id LEFT JOIN "user" t ON t.id=a.target_id LEFT JOIN source_versions sv ON sv.id::text=a.target_id WHERE $1::bigint IS NULL OR a.id < $1::bigint ORDER BY a.id DESC LIMIT ${AUDIT_PAGE_SIZE}`,
      [before],
    )
  ).rows;
}
