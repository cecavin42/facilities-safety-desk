import { requireUser, json, failure } from "@/lib/server-access";
import { auth } from "@/lib/auth";
import { database } from "@/lib/database";
import { mfaAvailable } from "@/lib/mfa";
import { signedInRecently } from "@/lib/session-freshness";
export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const {
      rows: [row],
    } = await database().query(
      'SELECT COALESCE("twoFactorEnabled",false) AS enabled FROM "user" WHERE id=$1',
      [user.id],
    );
    // Tell the page up front whether authenticator changes will be accepted
    // (requireFreshUser), so it does not ask for the password in vain.
    const session = await auth().api.getSession({
      headers: request.headers,
      query: { disableCookieCache: true },
    });
    const fresh = !!session && signedInRecently(session.session.createdAt);
    return json({ ...row, available: mfaAvailable(), fresh });
  } catch (error) {
    return failure(error);
  }
}
