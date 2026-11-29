import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api/response";
import { COMMUNITY_META, guardRead, guardWrite, readJson } from "@/lib/community/api";
import { noticeReadSchema } from "@/lib/community/rules";

export const dynamic = "force-dynamic";

/** Replies and comments aimed at this browser. Empty for a browser with no identity yet. */
export async function GET(request: NextRequest) {
  const guard = await guardRead(request, "community-notices", 240);
  if (!guard.ok) return guard.response;
  const { requestId, rate, store, viewerHash } = guard.context;
  if (!viewerHash) return jsonOk({ items: [], unread: 0 }, { ...COMMUNITY_META }, { requestId, rate, cache: "no-store" });
  try {
    return jsonOk(await store.listNotices(viewerHash), { ...COMMUNITY_META }, { requestId, rate, cache: "no-store" });
  } catch (error) {
    console.error("community_notices_error", error);
    return jsonError(500, "INTERNAL_ERROR", "Unable to load your notices.", { requestId, rate });
  }
}

export async function POST(request: NextRequest) {
  const guard = await guardWrite(request, { scope: "community-notices-read", limit: 120 });
  if (!guard.ok) return guard.response;
  const { requestId, rate, store, visitor } = guard.context;
  const body = await readJson(request, noticeReadSchema, { requestId, rate });
  if (!body.ok) return body.response;
  try {
    const marked = await store.markNoticesRead(visitor.hash, body.data.all || !body.data.ids ? null : body.data.ids);
    return jsonOk({ marked }, { ...COMMUNITY_META }, { requestId, rate, cache: "no-store" });
  } catch (error) {
    console.error("community_notices_read_error", error);
    return jsonError(500, "INTERNAL_ERROR", "Unable to update your notices.", { requestId, rate });
  }
}
