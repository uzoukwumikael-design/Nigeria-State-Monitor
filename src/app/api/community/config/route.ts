import type { NextRequest } from "next/server";
import { enforceRateLimit, jsonError, jsonOk, newRequestId } from "@/lib/api/response";
import { communityAvailable } from "@/lib/community/api";
import { legalConfig } from "@/lib/legal/config";
import { pushConfig } from "@/lib/community/push";
import { MAX_PHOTOS_PER_REPORT, photosEnabled, photosNeedReview, postingEnabled } from "@/lib/community/rules";

export const dynamic = "force-dynamic";

/** What the forum currently allows, so the screens only offer what works. */
export async function GET(request: NextRequest) {
  const requestId = newRequestId();
  const rate = await enforceRateLimit(request, "community-config", 240);
  if (!rate.allowed) return jsonError(429, "RATE_LIMITED", "Too many requests.", { requestId, rate });
  return jsonOk(
    {
      available: communityAvailable(),
      posting: postingEnabled(),
      photos: photosEnabled() && communityAvailable(),
      photosReview: photosNeedReview(),
      maxPhotos: MAX_PHOTOS_PER_REPORT,
      minAge: legalConfig().minAge,
      push: { enabled: pushConfig() !== null && communityAvailable(), publicKey: pushConfig()?.publicKey ?? null },
    },
    {},
    { requestId, rate, cache: "no-store" },
  );
}
