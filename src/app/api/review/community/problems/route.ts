import type { NextRequest } from "next/server";
import { errorResponse } from "@/lib/auth/server";
import { guardReviewRoute, reviewOk } from "@/lib/api/review-route";
import { CommunityStore } from "@/lib/data/postgres/community";
import { requireReviewDatabase } from "@/lib/data/postgres/review-database";

export const dynamic = "force-dynamic";

/** Open problem reports, takedown requests first. */
export async function GET(request: NextRequest) {
  const guarded = await guardReviewRoute(request, { scope: "review-problems", mutation: false });
  if (!guarded.ok) return guarded.response;
  try {
    const items = await new CommunityStore(requireReviewDatabase()).listOpenProblems();
    return reviewOk({ items }, guarded.context.requestId, { count: items.length });
  } catch (error) {
    console.error("review_problems_list_failed", error);
    return errorResponse("internal", "The problem reports could not be read.", 500, guarded.context.requestId);
  }
}
