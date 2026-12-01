import {
  requireFreshAdmin,
  readBody,
  json,
  failure,
  HttpError,
} from "@/lib/server-access";
import { updateAccount } from "@/lib/authorized-data";
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requireFreshAdmin(request);
    const body = await readBody(request, 2048);
    if (typeof body.role !== "string" || typeof body.active !== "boolean")
      throw new HttpError("Role and active status are required.");
    // What the page showed for the account, when it says so.
    const expected = body.expected as
      | { role?: unknown; active?: unknown }
      | undefined;
    if (
      expected !== undefined &&
      (!expected ||
        typeof expected !== "object" ||
        typeof expected.role !== "string" ||
        typeof expected.active !== "boolean")
    )
      throw new HttpError("Role and active status are required.");
    await updateAccount(
      actor,
      (await context.params).id,
      body.role,
      body.active,
      expected as { role: string; active: boolean } | undefined,
    );
    return json({ success: true });
  } catch (error) {
    return failure(error);
  }
}
