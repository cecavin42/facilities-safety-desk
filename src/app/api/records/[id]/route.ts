import {
  requireUser,
  readBody,
  json,
  failure,
  HttpError,
} from "@/lib/server-access";
import { scopedRecord, updateStatus } from "@/lib/authorized-data";
import { STATUSES, type Status } from "@/lib/options";
type Context = { params: Promise<{ id: string }> };
// The report version is the updatedAt text this API sends (PostgreSQL's
// timestamptz text, for example "2026-11-30 20:08:17.089123+00"); the ISO
// form is accepted too. Anything else, or a day or time that does not exist,
// is refused here with 400: Date.parse accepted loose text ("foo 1") that the
// database's timestamptz cast then refused, which answered 503 (wiring-206).
const VERSION =
  /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:Z|[+-](\d{2})(?::?(\d{2}))?(?::(\d{2}))?)$/;
function isVersion(text: string) {
  const m = VERSION.exec(text);
  if (!m) return false;
  const [y, mo, d, h, mi, s, oh, om, os] = m
    .slice(1)
    .map((part) => Number(part ?? 0));
  const day = new Date(Date.UTC(y, mo - 1, d));
  return (
    y >= 1000 &&
    day.getUTCFullYear() === y &&
    day.getUTCMonth() === mo - 1 &&
    day.getUTCDate() === d &&
    h < 24 &&
    mi < 60 &&
    s < 60 &&
    oh <= 15 &&
    om < 60 &&
    os < 60
  );
}
export async function GET(request: Request, context: Context) {
  try {
    return json(
      await scopedRecord(await requireUser(request), (await context.params).id),
    );
  } catch (error) {
    return failure(error);
  }
}
export async function PATCH(request: Request, context: Context) {
  try {
    const user = await requireUser(request, true);
    const body = await readBody(request, 2048);
    if (
      !STATUSES.includes(body.status as Status) ||
      typeof body.expectedUpdatedAt !== "string" ||
      !isVersion(body.expectedUpdatedAt)
    )
      throw new HttpError("A status and current report version are required.");
    return json(
      await updateStatus(
        user,
        (await context.params).id,
        body.status as Status,
        body.expectedUpdatedAt,
      ),
    );
  } catch (error) {
    return failure(error);
  }
}
