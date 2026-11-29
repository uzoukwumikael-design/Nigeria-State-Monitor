import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api/response";
import {
  COMMUNITY_META,
  guardRead,
  guardWrite,
  parseSearchParams,
  readJson,
  withVisitorCookie,
} from "@/lib/community/api";
import { createReportSchema, reportListQuerySchema } from "@/lib/community/rules";
import { canonicalLgaName } from "@/lib/geo/lga";
import { flattenZodError } from "@/lib/validation/query";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const guard = await guardRead(request, "community-list");
  if (!guard.ok) return guard.response;
  const { requestId, rate, store, viewerHash } = guard.context;
  const parsed = parseSearchParams(reportListQuerySchema, request.nextUrl.searchParams);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Invalid community report query parameters", {
      requestId,
      rate,
      details: flattenZodError(parsed.error),
    });
  }
  let query = parsed.data;
  if (query.lga) {
    const lga = query.state ? canonicalLgaName(query.state, query.lga) : null;
    if (!lga) {
      return jsonError(400, "VALIDATION_ERROR", "Choose a state and one of its local governments.", { requestId, rate });
    }
    query = { ...query, lga };
  }
  try {
    const { items, total } = await store.listReports(query, viewerHash);
    return jsonOk(items, {
      ...COMMUNITY_META,
      count: items.length,
      total,
      limit: query.limit,
      offset: query.offset,
      filters: query,
    }, { requestId, rate, cache: "no-store" });
  } catch (error) {
    console.error("community_list_error", error);
    return jsonError(500, "INTERNAL_ERROR", "Unable to load community reports.", { requestId, rate });
  }
}

export async function POST(request: NextRequest) {
  const guard = await guardWrite(request, { scope: "community-post", limit: 30, needsPosting: true });
  if (!guard.ok) return guard.response;
  const context = guard.context;
  const { requestId, rate } = context;
  const body = await readJson(request, createReportSchema, { requestId, rate });
  if (!body.ok) return body.response;
  try {
    const created = await context.store.createReport(
      { ...body.data, authorName: body.data.authorName || context.account?.username },
      context.visitor.hash,
      context.notify,
    );
    if (!created.ok) {
      const status = (created.code === "daily_limit" || created.code === "hourly_limit") ? 429 : 409;
      return jsonError(status, created.code.toUpperCase(), created.message, { requestId, rate });
    }
    // Housekeeping now and then: delete data nobody needs any more. Never delays or fails a post.
    if (Math.random() < 0.025) void context.store.purgeExpired().catch(() => undefined);
    return withVisitorCookie(
      jsonOk(created.data, { ...COMMUNITY_META }, { requestId, rate, cache: "no-store", status: 201 }),
      context,
    );
  } catch (error) {
    console.error("community_create_error", error);
    return jsonError(500, "INTERNAL_ERROR", "Unable to save your report. Please try again.", { requestId, rate });
  }
}
