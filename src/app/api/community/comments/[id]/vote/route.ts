import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api/response";
import { COMMUNITY_META, guardWrite, readJson, withVisitorCookie } from "@/lib/community/api";
import { uuidSchema, voteSchema } from "@/lib/community/rules";

export const dynamic = "force-dynamic";

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await guardWrite(request, { scope: "community-vote", limit: 600 });
  if (!guard.ok) return guard.response;
  const context = guard.context;
  const { requestId, rate } = context;
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) return jsonError(404, "NOT_FOUND", "Not found.", { requestId, rate });
  const body = await readJson(request, voteSchema, { requestId, rate });
  if (!body.ok) return body.response;
  try {
    const result = await context.store.vote("comment", id, body.data.value, context.visitor.hash);
    if (!result.ok) return jsonError(404, "NOT_FOUND", result.message, { requestId, rate });
    return withVisitorCookie(jsonOk(result.data, { ...COMMUNITY_META }, { requestId, rate, cache: "no-store" }), context);
  } catch (error) {
    console.error("community_vote_error", error);
    return jsonError(500, "INTERNAL_ERROR", "Unable to record your vote.", { requestId, rate });
  }
}
