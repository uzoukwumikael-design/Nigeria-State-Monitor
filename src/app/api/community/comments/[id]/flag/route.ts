import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api/response";
import { COMMUNITY_META, guardWrite, readJson, withVisitorCookie } from "@/lib/community/api";
import { sendAutoHideAlert } from "@/lib/community/alerts";
import { autoHideThreshold, flaggerMinAgeMinutes, flagSchema, uuidSchema } from "@/lib/community/rules";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await guardWrite(request, { scope: "community-flag", limit: 60 });
  if (!guard.ok) return guard.response;
  const context = guard.context;
  const { requestId, rate } = context;
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) return jsonError(404, "NOT_FOUND", "Not found.", { requestId, rate });
  const body = await readJson(request, flagSchema, { requestId, rate });
  if (!body.ok) return body.response;
  try {
    const result = await context.store.flag("comment", id, body.data.reason, context.visitor.hash, autoHideThreshold(), flaggerMinAgeMinutes(), context.notify);
    if (!result.ok) return jsonError(404, "NOT_FOUND", result.message, { requestId, rate });
    if (result.data.hidden) {
      // Best effort: tell reviewers. Never delays or fails the flag itself.
      void context.store
        .describeTarget("comment", id)
        .then((excerpt) =>
          sendAutoHideAlert({ target: "comment", excerpt, reviewUrl: `${new URL(request.url).origin}/review` }),
        )
        .catch(() => undefined);
    }
    return withVisitorCookie(jsonOk({ flagged: true }, { ...COMMUNITY_META }, { requestId, rate, cache: "no-store" }), context);
  } catch (error) {
    console.error("community_flag_error", error);
    return jsonError(500, "INTERNAL_ERROR", "Unable to send your report.", { requestId, rate });
  }
}
