import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api/response";
import { COMMUNITY_META, guardWrite, readJson, withVisitorCookie } from "@/lib/community/api";
import { setSessionCookie, SESSION_DAYS } from "@/lib/community/identity";
import { accountIdentityHash, hashPassword, newSessionToken } from "@/lib/community/password";
import { signupSchema } from "@/lib/community/rules";

export const dynamic = "force-dynamic";

/** Creates an account and signs in. The browser's earlier posts, votes and notices move onto it. */
export async function POST(request: NextRequest) {
  const guard = await guardWrite(request, { scope: "community-signup", limit: 8 });
  if (!guard.ok) return guard.response;
  const context = guard.context;
  const { requestId, rate, accounts } = context;
  const body = await readJson(request, signupSchema, { requestId, rate });
  if (!body.ok) return body.response;
  try {
    const created = await accounts.createAccount(body.data.username, await hashPassword(body.data.password));
    if (!created) {
      return jsonError(409, "USERNAME_TAKEN", "That username is taken. Try another.", { requestId, rate });
    }
    const { token, tokenHash } = newSessionToken();
    await accounts.createSession(created.id, tokenHash, SESSION_DAYS);
    await accounts.adoptIdentity(context.visitor.browserHash, accountIdentityHash(created.id));
    const response = jsonOk(
      { account: { username: body.data.username } },
      { ...COMMUNITY_META },
      { requestId, rate, cache: "no-store", status: 201 },
    );
    setSessionCookie(response, token);
    return withVisitorCookie(response, context);
  } catch (error) {
    console.error("community_signup_error", error);
    return jsonError(500, "INTERNAL_ERROR", "Unable to create the account. Please try again.", { requestId, rate });
  }
}
