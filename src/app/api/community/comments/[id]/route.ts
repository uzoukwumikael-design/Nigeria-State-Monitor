import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api/response";
import { COMMUNITY_META, guardWrite, withVisitorCookie } from "@/lib/community/api";
import { uuidSchema } from "@/lib/community/rules";

export const dynamic = "force-dynamic";

/** Authors can withdraw their own comment. */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await guardWrite(request, { scope: "community-delete", limit: 30 });
  if (!guard.ok) return guard.response;
  const context = guard.context;
  const { requestId, rate } = context;
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) return jsonError(404, "NOT_FOUND", "Comment not found.", { requestId, rate });
  try {
    const result = await context.store.removeOwn("comment", id, context.visitor.hash);
    if (!result.ok) return jsonError(404, "NOT_FOUND", result.message, { requestId, rate });
    return withVisitorCookie(jsonOk(result.data, { ...COMMUNITY_META }, { requestId, rate, cache: "no-store" }), context);
  } catch (error) {
    console.error("community_comment_delete_error", error);
    return jsonError(500, "INTERNAL_ERROR", "Unable to remove this comment.", { requestId, rate });
  }
}
