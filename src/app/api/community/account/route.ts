import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api/response";
import { COMMUNITY_META, guardRead, guardWrite, readJson } from "@/lib/community/api";
import { clearSessionCookie } from "@/lib/community/identity";
import { accountIdentityHash, verifyPassword } from "@/lib/community/password";
import { deleteAccountSchema } from "@/lib/community/rules";

export const dynamic = "force-dynamic";

/** Who is signed in on this browser, if anyone. */
export async function GET(request: NextRequest) {
  const guard = await guardRead(request, "community-account", 240);
  if (!guard.ok) return guard.response;
  const { requestId, rate, account } = guard.context;
  return jsonOk(
    { account: account ? { username: account.username } : null },
    { ...COMMUNITY_META },
    { requestId, rate, cache: "no-store" },
  );
}

/** Deletes the account (needs the password). Posts stay, but are no longer linked to anyone. */
export async function DELETE(request: NextRequest) {
  const guard = await guardWrite(request, { scope: "community-account-delete", limit: 10 });
  if (!guard.ok) return guard.response;
  const { requestId, rate, account, accounts } = guard.context;
  if (!account) return jsonError(401, "NOT_SIGNED_IN", "You are not signed in.", { requestId, rate });
  const body = await readJson(request, deleteAccountSchema, { requestId, rate });
  if (!body.ok) return body.response;
  try {
    const record = await accounts.findById(account.id);
    if (!record || !(await verifyPassword(body.data.password, record.passwordHash))) {
      await accounts.recordFailure(account.id, 8, 15);
      return jsonError(401, "INVALID_LOGIN", "That password is not right.", { requestId, rate });
    }
    await accounts.deleteAccount(account.id, accountIdentityHash(account.id));
    const response = jsonOk({ deleted: true }, { ...COMMUNITY_META }, { requestId, rate, cache: "no-store" });
    clearSessionCookie(response);
    return response;
  } catch (error) {
    console.error("community_account_delete_error", error);
    return jsonError(500, "INTERNAL_ERROR", "Unable to delete the account.", { requestId, rate });
  }
}

