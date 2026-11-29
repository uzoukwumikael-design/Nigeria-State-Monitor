import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api/response";
import { COMMUNITY_META, guardWrite, readJson, withVisitorCookie } from "@/lib/community/api";
import { setSessionCookie, SESSION_DAYS } from "@/lib/community/identity";
import { accountIdentityHash, newSessionToken, verifyAgainstDummy, verifyPassword } from "@/lib/community/password";
import { loginSchema } from "@/lib/community/rules";

export const dynamic = "force-dynamic";

const MAX_FAILED_ATTEMPTS = 8;
const LOCK_MINUTES = 15;

/** Signs in. Wrong guesses are rate limited per address and lock the account for a while. */
export async function POST(request: NextRequest) {
  const guard = await guardWrite(request, { scope: "community-login", limit: 30, windowMs: 10 * 60 * 1000 });
  if (!guard.ok) return guard.response;
  const context = guard.context;
  const { requestId, rate, accounts } = context;
  const body = await readJson(request, loginSchema, { requestId, rate });
  if (!body.ok) return body.response;
  const invalid = () => jsonError(401, "INVALID_LOGIN", "Wrong username or password.", { requestId, rate });
  try {
    const record = await accounts.findByUsername(body.data.username.toLowerCase());
    if (!record) {
      // Spend the same time as a real check so timing does not reveal which usernames exist.
      await verifyAgainstDummy(body.data.password);
      return invalid();
    }
    if (record.lockedUntil && record.lockedUntil.getTime() > Date.now()) {
      return jsonError(429, "ACCOUNT_LOCKED", "Too many wrong attempts. Try again in a few minutes.", { requestId, rate });
    }
    if (!(await verifyPassword(body.data.password, record.passwordHash))) {
      await accounts.recordFailure(record.id, MAX_FAILED_ATTEMPTS, LOCK_MINUTES);
      return invalid();
    }
    await accounts.recordSuccess(record.id);
    const { token, tokenHash } = newSessionToken();
    await accounts.createSession(record.id, tokenHash, SESSION_DAYS);
    await accounts.adoptIdentity(context.visitor.browserHash, accountIdentityHash(record.id));
    const response = jsonOk({ account: { username: record.username } }, { ...COMMUNITY_META }, { requestId, rate, cache: "no-store" });
    setSessionCookie(response, token);
    return withVisitorCookie(response, context);
  } catch (error) {
    console.error("community_login_error", error);
    return jsonError(500, "INTERNAL_ERROR", "Unable to sign in. Please try again.", { requestId, rate });
  }
}
