import type { NextRequest } from "next/server";
import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { COMMUNITY_META, guardRead, guardWrite, readJson, withVisitorCookie } from "@/lib/community/api";
import { createCommentSchema, uuidSchema } from "@/lib/community/rules";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const sortSchema = z.enum(["oldest", "top", "new"]).default("oldest");

export async function GET(request: NextRequest, { params }: Ctx) {
  const guard = await guardRead(request, "community-comments");
  if (!guard.ok) return guard.response;
  const { requestId, rate, store, viewerHash } = guard.context;
  const { id } = await params;
  const sort = sortSchema.safeParse(request.nextUrl.searchParams.get("sort") ?? undefined);
  if (!uuidSchema.safeParse(id).success || !sort.success) {
    return jsonError(404, "NOT_FOUND", "Report not found.", { requestId, rate });
  }
  try {
    const comments = await store.listComments(id, viewerHash, sort.data);
    if (!comments) return jsonError(404, "NOT_FOUND", "Report not found.", { requestId, rate });
    return jsonOk(comments, { ...COMMUNITY_META, count: comments.length }, { requestId, rate, cache: "no-store" });
  } catch (error) {
    console.error("community_comments_error", error);
    return jsonError(500, "INTERNAL_ERROR", "Unable to load comments.", { requestId, rate });
  }
}

export async function POST(request: NextRequest, { params }: Ctx) {
  const guard = await guardWrite(request, { scope: "community-comment", limit: 120, needsPosting: true });
  if (!guard.ok) return guard.response;
  const context = guard.context;
  const { requestId, rate } = context;
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return jsonError(404, "NOT_FOUND", "Report not found.", { requestId, rate });
  }
  const body = await readJson(request, createCommentSchema, { requestId, rate });
  if (!body.ok) return body.response;
  try {
    const created = await context.store.createComment(
      id,
      { ...body.data, authorName: body.data.authorName || context.account?.username },
      context.visitor.hash,
      context.notify,
    );
    if (!created.ok) {
      const status = created.code === "not_found" ? 404 : (created.code === "daily_limit" || created.code === "hourly_limit") ? 429 : 409;
      return jsonError(status, created.code.toUpperCase(), created.message, { requestId, rate });
    }
    return withVisitorCookie(
      jsonOk(created.data, { ...COMMUNITY_META }, { requestId, rate, cache: "no-store", status: 201 }),
      context,
    );
  } catch (error) {
    console.error("community_comment_create_error", error);
    return jsonError(500, "INTERNAL_ERROR", "Unable to save your comment. Please try again.", { requestId, rate });
  }
}
