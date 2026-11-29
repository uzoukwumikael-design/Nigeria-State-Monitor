import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api/response";
import { COMMUNITY_META, guardRead } from "@/lib/community/api";
import { MAP_WINDOW_DAYS } from "@/lib/community/rules";
import type { CommunityMapData } from "@/lib/community/types";
import { findLga } from "@/lib/geo/lga";

export const dynamic = "force-dynamic";

/**
 * Published community reports in the last 30 days for the optional map layer. Reports that named a local
 * government are drawn at that LGA's centre point; the rest are counted once for their state. These are
 * representative points, not incident locations.
 */
export async function GET(request: NextRequest) {
  const guard = await guardRead(request, "community-map", 120);
  if (!guard.ok) return guard.response;
  const { requestId, rate, store } = guard.context;
  try {
    const rows = await store.mapCounts(MAP_WINDOW_DAYS);
    const data: CommunityMapData = { statewide: [], places: [] };
    for (const row of rows) {
      const entry = row.lga ? findLga(row.stateId, row.lga) : null;
      if (row.lga && entry) {
        data.places.push({ stateId: row.stateId, lga: entry.name, count: row.count, lat: entry.lat, lng: entry.lng });
      } else {
        const existing = data.statewide.find((item) => item.stateId === row.stateId);
        if (existing) existing.count += row.count;
        else data.statewide.push({ stateId: row.stateId, count: row.count });
      }
    }
    return jsonOk(
      data,
      {
        ...COMMUNITY_META,
        windowDays: MAP_WINDOW_DAYS,
        note: "Unverified community reports at a state or local-government centre point. Not incident locations and not part of event statistics.",
      },
      { requestId, rate, cache: "no-store" },
    );
  } catch (error) {
    console.error("community_map_error", error);
    return jsonError(500, "INTERNAL_ERROR", "Unable to load community map data.", { requestId, rate });
  }
}
