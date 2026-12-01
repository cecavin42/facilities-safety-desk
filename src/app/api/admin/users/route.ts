import {
  requireUser,
  requireFreshAdmin,
  readBody,
  json,
  failure,
  HttpError,
} from "@/lib/server-access";
import { database } from "@/lib/database";
import { createAccount } from "./create";
const libraryEmail =
  /^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/;
export async function GET(request: Request) {
  try {
    await requireUser(request, true);
    return json(
      (
        await database().query(
          'SELECT id,name,email,role,COALESCE(banned,false) AS banned FROM "user" ORDER BY name',
        )
      ).rows,
    );
  } catch (error) {
    return failure(error);
  }
}
export async function POST(request: Request) {
  try {
    const actor = await requireFreshAdmin(request);
    const body = await readBody(request, 4096);
    if (
      typeof body.name !== "string" ||
      body.name.trim().length < 2 ||
      body.name.length > 80 ||
      typeof body.email !== "string" ||
      body.email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email) ||
      typeof body.password !== "string" ||
      body.password.length < 15 ||
      body.password.length > 128 ||
      !["user", "admin"].includes(body.role as string)
    )
      throw new HttpError(
        "Enter a name, email, allowed role and password of 15–128 characters.",
      );
    const email = body.email.trim().toLowerCase();
    // The sign-in library's own address rule (zod's email), kept now that the
    // route writes the account itself (wiring-402).
    if (!libraryEmail.test(email))
      throw new HttpError("Enter a valid email address.");
    const id = await createAccount(actor, {
      name: body.name.trim(),
      email,
      password: body.password,
      role: body.role as string,
    });
    return json({ id }, 201);
  } catch (error) {
    return failure(error);
  }
}
