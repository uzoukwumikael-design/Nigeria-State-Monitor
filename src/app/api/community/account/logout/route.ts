import type { NextRequest } from "next/server";
import { jsonOk } from "@/lib/api/response";
import { COMMUNITY_META, guardWrite } from "@/lib/community/api";
import { clearSessionCookie, sessionTokenFromRequest } from "@/lib/community/identity";
import { hashSessionToken } from "@/lib/community/password";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const guard = await guardWrite(request, { scope: "community-logout", limit: 60 });
  if (!guard.ok) return guard.response;
  const { requestId, rate, accounts } = guard.context;
  const token = sessionTokenFromRequest(request);
  if (token) await accounts.deleteSession(hashSessionToken(token)).catch(() => undefined);
  const response = jsonOk({ signedOut: true }, { ...COMMUNITY_META }, { requestId, rate, cache: "no-store" });
  clearSessionCookie(response);
  return response;
}
