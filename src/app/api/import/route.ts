import { requireUser, readBody, json, failure } from "@/lib/server-access";
import { createRecords } from "@/lib/authorized-data";
import { recordRequest } from "@/lib/record-request";
import { MAX_IMPORT_ROWS, MAX_JSON_BYTES } from "@/lib/import-limits";
export async function POST(request: Request) {
  try {
    const user = await requireUser(request, true);
    const raw = await readBody(request, MAX_JSON_BYTES);
    const body = recordRequest(raw, MAX_IMPORT_ROWS);
    return json(
      await createRecords(
        user,
        body.records,
        body.requestId,
        true,
        raw.allowDuplicates === true,
      ),
      201,
    );
  } catch (error) {
    return failure(error);
  }
}
