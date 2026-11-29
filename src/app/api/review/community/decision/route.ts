import type { NextRequest } from "next/server";
import { errorResponse } from "@/lib/auth/server";
import { guardReviewRoute, parseReviewBody, reviewFailure, reviewOk } from "@/lib/api/review-route";
import { moderationDecisionSchema } from "@/lib/community/rules";
import { CommunityStore } from "@/lib/data/postgres/community";
import { requireReviewDatabase } from "@/lib/data/postgres/review-database";
import { deliverPush } from "@/lib/community/push";

export const dynamic = "force-dynamic";

/** Restore (keep it up and stop auto-hiding) or remove a community item. Recorded against the reviewer. */
export async function POST(request: NextRequest) {
  const guarded = await guardReviewRoute(request, { scope: "review-community-decision", mutation: true, limit: 120 });
  if (!guarded.ok) return guarded.response;
  const body = await parseReviewBody(request, moderationDecisionSchema);
  if (!body.ok) return body.response;
  try {
    const store = new CommunityStore(requireReviewDatabase());
    const result = await store.moderate(
      body.data.targetType,
      body.data.id,
      body.data.action,
      guarded.context.reviewerId,
      body.data.notes || null,
      (deliveries) => void deliverPush(store, deliveries).catch(() => undefined),
    );
    if (!result.ok) return reviewFailure(result.code, result.message);
    return reviewOk(result.data, guarded.context.requestId);
  } catch (error) {
    console.error("review_community_decision_failed", error);
    return errorResponse("internal", "The decision could not be saved.", 500, guarded.context.requestId);
  }
}
