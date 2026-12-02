import "server-only";
import { generateRandomString, hashPassword } from "better-auth/crypto";
import { database } from "@/lib/database";
import { transaction } from "@/lib/db/repository";
import type { CurrentUser } from "@/lib/access";
import { HttpError } from "@/lib/server-access";

// wiring-402 (backlog row auth-17): the user, its password sign-in and the
// audit line are written in one transaction, so a failure part-way leaves no
// half-made account and no taken address behind. Written by Claude, Nov 30.
export async function createAccount(
  actor: CurrentUser,
  account: { name: string; email: string; password: string; role: string },
) {
  if (!["user", "admin"].includes(account.role))
    throw new HttpError("Choose an allowed role.");
  const taken = () =>
    new HttpError("An account with that email already exists.", 409);
  const passwordHash = await hashPassword(account.password);
  const newId = () => generateRandomString(32, "a-z", "A-Z", "0-9");
  return transaction(database(), async (client) => {
    const {
      rows: [manager],
    } = await client.query(
      'SELECT role, banned FROM "user" WHERE id=$1 FOR SHARE',
      [actor.id],
    );
    if (!manager || manager.banned)
      throw new HttpError("Sign in to continue.", 401);
    if (manager.role !== "admin")
      throw new HttpError("Administrator access is required.", 403);
    const existing = await client.query(
      'SELECT id FROM "user" WHERE email=$1',
      [account.email],
    );
    if (existing.rowCount) throw taken();
    const id = newId();
    await client.query(
      'INSERT INTO "user"(id,name,email,"emailVerified",role,banned,"createdAt","updatedAt") VALUES($1,$2,$3,false,$4,false,now(),now())',
      [id, account.name, account.email, account.role],
    );
    await client.query(
      'INSERT INTO "account"(id,"accountId","providerId","userId",password,"createdAt","updatedAt") VALUES($1,$2,\'credential\',$2,$3,now(),now())',
      [newId(), id, passwordHash],
    );
    // wiring-406 (auth-05): the line says which role the account was given,
    // so the trail shows who was made a manager, and by whom.
    await client.query(
      "INSERT INTO audit_log(actor_id,action,target_id,details) VALUES($1,'account.created',$2,$3)",
      [actor.id, id, JSON.stringify({ role: account.role })],
    );
    return id;
  }).catch((error) => {
    // Two managers adding the same address at once: the second is told so.
    if ((error as { code?: string })?.code === "23505") throw taken();
    throw error;
  });
}
