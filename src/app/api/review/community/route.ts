import type { NextRequest } from "next/server";
import { errorResponse } from "@/lib/auth/server";
import { guardReviewRoute, reviewOk } from "@/lib/api/review-route";
import { CommunityStore } from "@/lib/data/postgres/community";
import { requireReviewDatabase } from "@/lib/data/postgres/review-database";

export const dynamic = "force-dynamic";

/** Hidden and flagged community items awaiting a reviewer decision. */
export async function GET(request: NextRequest) {
  const guarded = await guardReviewRoute(request, { scope: "review-community", mutation: false });
  if (!guarded.ok) return guarded.response;
  try {
    const items = await new CommunityStore(requireReviewDatabase()).moderationQueue();
    return reviewOk({ items }, guarded.context.requestId, { count: items.length });
  } catch (error) {
    console.error("review_community_list_failed", error);
    return errorResponse("internal", "The community queue could not be read.", 500, guarded.context.requestId);
  }
}
