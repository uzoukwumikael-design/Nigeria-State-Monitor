import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api/response";
import { COMMUNITY_META, guardWrite, withVisitorCookie } from "@/lib/community/api";
import { PhotoError, processPhoto } from "@/lib/community/photo";
import { sendAutoHideAlert } from "@/lib/community/alerts";
import { MAX_PHOTO_INPUT_BYTES, photosEnabled, photosNeedReview, uuidSchema } from "@/lib/community/rules";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Adds one photo to your own report. Photos are off unless COMMUNITY_PHOTOS=on. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await guardWrite(request, { scope: "community-photo", limit: 40, needsPosting: true });
  if (!guard.ok) return guard.response;
  const context = guard.context;
  const { requestId, rate } = context;
  if (!photosEnabled()) {
    return jsonError(404, "PHOTOS_OFF", "Photos are not switched on for this site.", { requestId, rate });
  }
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) return jsonError(404, "NOT_FOUND", "Report not found.", { requestId, rate });

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_PHOTO_INPUT_BYTES + 64 * 1024) {
    return jsonError(413, "TOO_LARGE", "That photo is too large. Choose one under 4 MB.", { requestId, rate });
  }
  let file: File | null = null;
  try {
    const form = await request.formData();
    const value = form.get("photo");
    file = value instanceof File ? value : null;
  } catch {
    return jsonError(400, "INVALID_UPLOAD", "The upload could not be read.", { requestId, rate });
  }
  if (!file) return jsonError(400, "VALIDATION_ERROR", "Choose a photo to upload.", { requestId, rate });

  try {
    const processed = await processPhoto(Buffer.from(await file.arrayBuffer()));
    const needsReview = photosNeedReview();
    const result = await context.store.addPhoto(id, context.visitor.hash, processed, !needsReview);
    if (!result.ok) {
      return jsonError(result.code === "photo_limit" ? 409 : 404, result.code.toUpperCase(), result.message, { requestId, rate });
    }
    if (needsReview) {
      // Best effort: tell reviewers a photo is waiting.
      void context.store
        .describeTarget("report", id)
        .then((excerpt) => sendAutoHideAlert({ target: "photo", excerpt, reviewUrl: `${new URL(request.url).origin}/review` }))
        .catch(() => undefined);
    }
    return withVisitorCookie(
      jsonOk(result.data, { ...COMMUNITY_META }, { requestId, rate, cache: "no-store", status: 201 }),
      context,
    );
  } catch (error) {
    if (error instanceof PhotoError) return jsonError(400, "INVALID_PHOTO", error.message, { requestId, rate });
    console.error("community_photo_error", error);
    return jsonError(500, "INTERNAL_ERROR", "Unable to save the photo. Please try again.", { requestId, rate });
  }
}
