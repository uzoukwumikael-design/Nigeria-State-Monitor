import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/lib/auth/server";
import { guardReviewRoute } from "@/lib/api/review-route";
import { uuidSchema } from "@/lib/community/rules";
import { CommunityStore } from "@/lib/data/postgres/community";
import { requireReviewDatabase } from "@/lib/data/postgres/review-database";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** A community photo for reviewers, including photos on hidden or removed posts. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guarded = await guardReviewRoute(request, { scope: "review-community-media", mutation: false });
  if (!guarded.ok) return guarded.response;
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) return errorResponse("not_found", "Photo not found.", 404, guarded.context.requestId);
  try {
    const photo = await new CommunityStore(requireReviewDatabase()).getPhotoForReview(id);
    if (!photo) return errorResponse("not_found", "Photo not found.", 404, guarded.context.requestId);
    return new NextResponse(new Uint8Array(photo.bytes), {
      headers: {
        "content-type": photo.mime,
        "cache-control": "private, no-store",
        "content-security-policy": "default-src 'none'; sandbox",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    console.error("review_community_media_failed", error);
    return errorResponse("internal", "The photo could not be read.", 500, guarded.context.requestId);
  }
}
