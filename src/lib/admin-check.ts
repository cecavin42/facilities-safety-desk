import "server-only";
import type { PoolClient } from "pg";
import { HttpError } from "./server-access";

// One place for two checks that used to be written out in several files
// (finding robustness-508): who counts as an administrator inside an open
// transaction, and what a source version id looks like.

const SOURCE_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True when `id` has the shape of a source version id (a UUID). */
export function isSourceId(id: string) {
  return SOURCE_ID.test(id);
}

/**
 * Re-checks, inside the caller's transaction, that `actorId` is still an
 * administrator who is not banned, and holds a share lock on that row until
 * the transaction ends. Throws 403 otherwise.
 */
export async function requireAdminInTransaction(
  client: Pick<PoolClient, "query">,
  actorId: string,
) {
  const actor = await client.query(
    "SELECT id FROM \"user\" WHERE id=$1 AND role='admin' AND COALESCE(banned,false)=false FOR SHARE",
    [actorId],
  );
  if (!actor.rowCount)
    throw new HttpError("Administrator access is required.", 403);
}
