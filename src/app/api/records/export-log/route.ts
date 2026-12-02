import { requireUser, readBody, json, failure, HttpError } from "@/lib/server-access";
import { logExport } from "@/lib/authorized-data";

// safety-501: the CSV is built in the browser, so the page records each export
// here first; the download only starts once this audit entry is written.
export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const body = await readBody(request, 1024);
    if (
      !Number.isInteger(body.count) ||
      (body.count as number) < 0 ||
      (body.from !== "records" && body.from !== "reports")
    )
      throw new HttpError("A record count and the page exported from are required.");
    await logExport(user, body.count as number, body.from as "records" | "reports");
    return json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
