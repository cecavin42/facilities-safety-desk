import { requireUser, json, failure } from "@/lib/server-access";
import { database } from "@/lib/database";
import { auditPage } from "./list";
export async function GET(request: Request) {
  try {
    await requireUser(request, true);
    return json(
      await auditPage(
        (text, values) => database().query(text, values),
        new URL(request.url).searchParams.get("before"),
      ),
    );
  } catch (error) {
    return failure(error);
  }
}
