import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api/response";
import { COMMUNITY_META, guardWrite, readJson, withVisitorCookie } from "@/lib/community/api";
import { sendAutoHideAlert } from "@/lib/community/alerts";
import { createProblemSchema } from "@/lib/community/rules";
import { PROBLEM_KIND_LABELS } from "@/lib/community/types";

export const dynamic = "force-dynamic";

/**
 * "Report a problem": takedown requests, "this post is about me", privacy requests, bugs. Private to
 * reviewers. Works even when new posts are paused or the whole forum is switched off.
 */
export async function POST(request: NextRequest) {
  const guard = await guardWrite(request, { scope: "community-problem", limit: 10, allowWhenDisabled: true });
  if (!guard.ok) return guard.response;
  const context = guard.context;
  const { requestId, rate } = context;
  const body = await readJson(request, createProblemSchema, { requestId, rate });
  if (!body.ok) return body.response;
  try {
    const result = await context.store.createProblem(body.data, context.visitor.hash);
    if (!result.ok) {
      return jsonError(result.code === "daily_limit" ? 429 : 409, result.code.toUpperCase(), result.message, { requestId, rate });
    }
    // Best effort: tell reviewers. Only the kind is sent, never the message or contact details.
    void sendAutoHideAlert({
      target: "problem",
      excerpt: PROBLEM_KIND_LABELS[body.data.kind],
      reviewUrl: `${new URL(request.url).origin}/review`,
    }).catch(() => undefined);
    return withVisitorCookie(
      jsonOk({ received: true }, { ...COMMUNITY_META }, { requestId, rate, cache: "no-store", status: 201 }),
      context,
    );
  } catch (error) {
    console.error("community_problem_error", error);
    return jsonError(500, "INTERNAL_ERROR", "Your report could not be saved. Please try again or use the email address on this page.", { requestId, rate });
  }
}
