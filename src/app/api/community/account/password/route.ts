import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api/response";
import { COMMUNITY_META, guardWrite, readJson } from "@/lib/community/api";
import { sessionTokenFromRequest } from "@/lib/community/identity";
import { hashPassword, hashSessionToken, verifyPassword } from "@/lib/community/password";
import { changePasswordSchema } from "@/lib/community/rules";

export const dynamic = "force-dynamic";

/** Changes the password (needs the current one) and signs the account out of its other devices. */
export async function POST(request: NextRequest) {
  const guard = await guardWrite(request, { scope: "community-password", limit: 10 });
  if (!guard.ok) return guard.response;
  const { requestId, rate, account, accounts } = guard.context;
  if (!account) return jsonError(401, "NOT_SIGNED_IN", "You are not signed in.", { requestId, rate });
  const body = await readJson(request, changePasswordSchema, { requestId, rate });
  if (!body.ok) return body.response;
  try {
    const record = await accounts.findById(account.id);
    if (!record || !(await verifyPassword(body.data.current, record.passwordHash))) {
      await accounts.recordFailure(account.id, 8, 15);
      return jsonError(401, "INVALID_LOGIN", "Your current password is not right.", { requestId, rate });
    }
    if (body.data.next.toLowerCase().includes(record.username)) {
      return jsonError(400, "VALIDATION_ERROR", "Password cannot contain your username.", { requestId, rate });
    }
    await accounts.changePassword(account.id, await hashPassword(body.data.next));
    const token = sessionTokenFromRequest(request);
    await accounts.deleteOtherSessions(account.id, token ? hashSessionToken(token) : null);
    return jsonOk({ changed: true }, { ...COMMUNITY_META }, { requestId, rate, cache: "no-store" });
  } catch (error) {
    console.error("community_password_error", error);
    return jsonError(500, "INTERNAL_ERROR", "Unable to change the password.", { requestId, rate });
  }
}
