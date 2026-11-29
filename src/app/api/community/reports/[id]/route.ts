import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api/response";
import { COMMUNITY_META, guardRead, guardWrite, withVisitorCookie } from "@/lib/community/api";
import { uuidSchema } from "@/lib/community/rules";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Ctx) {
  const guard = await guardRead(request, "community-detail");
  if (!guard.ok) return guard.response;
  const { requestId, rate, store, viewerHash } = guard.context;
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return jsonError(404, "NOT_FOUND", "Report not found.", { requestId, rate });
  }
  try {
    const report = await store.getReport(id, viewerHash);
    if (!report) return jsonError(404, "NOT_FOUND", "Report not found.", { requestId, rate });
    return jsonOk(report, { ...COMMUNITY_META }, { requestId, rate, cache: "no-store" });
  } catch (error) {
    console.error("community_detail_error", error);
    return jsonError(500, "INTERNAL_ERROR", "Unable to load this report.", { requestId, rate });
  }
}

/** Authors can withdraw their own report. */
export async function DELETE(request: NextRequest, { params }: Ctx) {
  const guard = await guardWrite(request, { scope: "community-delete", limit: 30 });
  if (!guard.ok) return guard.response;
  const context = guard.context;
  const { requestId, rate } = context;
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return jsonError(404, "NOT_FOUND", "Report not found.", { requestId, rate });
  }
  try {
    const result = await context.store.removeOwn("report", id, context.visitor.hash);
    if (!result.ok) return jsonError(404, "NOT_FOUND", result.message, { requestId, rate });
    return withVisitorCookie(jsonOk(result.data, { ...COMMUNITY_META }, { requestId, rate, cache: "no-store" }), context);
  } catch (error) {
    console.error("community_delete_error", error);
    return jsonError(500, "INTERNAL_ERROR", "Unable to remove this report.", { requestId, rate });
  }
}
