import type { NextRequest } from "next/server";
import { errorResponse } from "@/lib/auth/server";
import { guardReviewRoute, parseReviewBody, reviewFailure, reviewOk } from "@/lib/api/review-route";
import { problemDecisionSchema } from "@/lib/community/rules";
import { CommunityStore } from "@/lib/data/postgres/community";
import { requireReviewDatabase } from "@/lib/data/postgres/review-database";

export const dynamic = "force-dynamic";

/** Marks a problem report handled. Recorded against the reviewer, with an optional note. */
export async function POST(request: NextRequest) {
  const guarded = await guardReviewRoute(request, { scope: "review-problems-decision", mutation: true, limit: 120 });
  if (!guarded.ok) return guarded.response;
  const body = await parseReviewBody(request, problemDecisionSchema);
  if (!body.ok) return body.response;
  try {
    const result = await new CommunityStore(requireReviewDatabase()).handleProblem(
      body.data.id,
      guarded.context.reviewerId,
      body.data.note || null,
    );
    if (!result.ok) return reviewFailure(result.code, result.message);
    return reviewOk(result.data, guarded.context.requestId);
  } catch (error) {
    console.error("review_problems_decision_failed", error);
    return errorResponse("internal", "The decision could not be saved.", 500, guarded.context.requestId);
  }
}
