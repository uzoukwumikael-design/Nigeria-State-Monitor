import type { NextRequest } from "next/server";
import { jsonError, jsonOk, newRequestId, enforceRateLimit } from "@/lib/api/response";
import { lgasForState } from "@/lib/geo/lga";
import { lgaQuerySchema } from "@/lib/community/rules";
import { flattenZodError, parseSearchParams } from "@/lib/validation/query";

export const dynamic = "force-dynamic";

/** Local government names for one state, for the report form. Static data; no database needed. */
export async function GET(request: NextRequest) {
  const requestId = newRequestId();
  const rate = await enforceRateLimit(request, "community-lgas", 120);
  if (!rate.allowed) return jsonError(429, "RATE_LIMITED", "Too many requests. Try again shortly.", { requestId, rate });
  const parsed = parseSearchParams(lgaQuerySchema, request.nextUrl.searchParams);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Choose a valid state.", { requestId, rate, details: flattenZodError(parsed.error) });
  }
  const names = lgasForState(parsed.data.state).map((entry) => entry.name);
  return jsonOk(names, { count: names.length }, { requestId, rate, cache: "public, max-age=86400" });
}
