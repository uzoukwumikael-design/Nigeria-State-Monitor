import { NextResponse, type NextRequest } from "next/server";
import { enforceRateLimit, jsonError, newRequestId } from "@/lib/api/response";
import { communityAvailable, communityStore, guardWrite, resolveAccount, withVisitorCookie } from "@/lib/community/api";
import { CommunityAccountStore } from "@/lib/data/postgres/community-accounts";
import { accountIdentityHash } from "@/lib/community/password";
import { visitorFromRequest } from "@/lib/community/identity";
import { uuidSchema } from "@/lib/community/rules";
import { jsonOk } from "@/lib/api/response";
import { COMMUNITY_META } from "@/lib/community/api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** A community photo, only while its report is published. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const requestId = newRequestId();
  const rate = await enforceRateLimit(request, "community-media", 600);
  if (!rate.allowed) return jsonError(429, "RATE_LIMITED", "Too many requests.", { requestId, rate });
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success || !communityAvailable()) {
    return jsonError(404, "NOT_FOUND", "Photo not found.", { requestId, rate });
  }
  try {
    const store = communityStore();
    // An author can see their own photo while it still waits for approval.
    const account = await resolveAccount(request, new CommunityAccountStore(store.driver));
    const viewerHash = account ? accountIdentityHash(account.id) : visitorFromRequest(request).hash;
    const photo = await store.getPhoto(id, viewerHash);
    if (!photo) return jsonError(404, "NOT_FOUND", "Photo not found.", { requestId, rate });
    return new NextResponse(new Uint8Array(photo.bytes), {
      status: 200,
      headers: {
        "content-type": photo.mime,
        "content-length": String(photo.bytes.length),
        // Short cache so a removed post's photo disappears quickly.
        "cache-control": "private, max-age=300",
        "content-security-policy": "default-src 'none'; sandbox",
        "content-disposition": "inline",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    console.error("community_media_error", error);
    return jsonError(500, "INTERNAL_ERROR", "Unable to load the photo.", { requestId, rate });
  }
}

/** Authors can delete one of their own photos. */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await guardWrite(request, { scope: "community-delete", limit: 30 });
  if (!guard.ok) return guard.response;
  const context = guard.context;
  const { requestId, rate } = context;
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) return jsonError(404, "NOT_FOUND", "Photo not found.", { requestId, rate });
  try {
    const result = await context.store.removePhoto(id, context.visitor.hash);
    if (!result.ok) return jsonError(404, "NOT_FOUND", result.message, { requestId, rate });
    return withVisitorCookie(jsonOk(result.data, { ...COMMUNITY_META }, { requestId, rate, cache: "no-store" }), context);
  } catch (error) {
    console.error("community_media_delete_error", error);
    return jsonError(500, "INTERNAL_ERROR", "Unable to remove the photo.", { requestId, rate });
  }
}
