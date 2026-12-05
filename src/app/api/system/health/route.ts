import type { NextRequest } from "next/server";
import { getDataRuntime, getSnapshot } from "@/lib/data";
import { enforceRateLimit, jsonError, jsonOk, newRequestId } from "@/lib/api/response";
import { aiConfigured, deriveHealth } from "@/lib/intelligence/health";
import { summariseSourceHealth } from "@/lib/intelligence/source-health";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestId = newRequestId();
  const rate = await enforceRateLimit(request, "health", 300);
  if (!rate.allowed) {
    return jsonError(429, "RATE_LIMITED", "Too many requests. Try again shortly.", { requestId, rate });
  }
  try {
    const [snapshot, runtime] = await Promise.all([getSnapshot(), getDataRuntime()]);
    const sourceHealth = summariseSourceHealth(snapshot.sources);
    const derived = deriveHealth({
      mode: snapshot.mode,
      database: runtime.database,
      sources: sourceHealth,
      lastSuccessfulSync: sourceHealth.lastSuccessfulSync,
      aiConfigured: aiConfigured(),
    });
    return jsonOk(
      {
        status: derived.status,
        mode: snapshot.mode,
        repository: runtime.repository,
        database: runtime.database,
        ingestion: derived.ingestion,
        aiEnrichment: derived.aiEnrichment,
        realtime: derived.realtime,
        lastSuccessfulSync: sourceHealth.lastSuccessfulSync,
        datasetVersion: snapshot.datasetVersion,
        datasetGeneratedAt: snapshot.generatedAt,
        referenceTime: snapshot.referenceTime,
        coverage: snapshot.coverage,
        sources: {
          total: sourceHealth.total,
          live: sourceHealth.live,
          demo: sourceHealth.demo,
          healthy: sourceHealth.healthy,
        },
        counts: {
          events: snapshot.events.length,
          states: snapshot.states.length,
        },
        limitations: snapshot.limitations,
        disclaimer: snapshot.disclaimer,
      },
      {
        mode: snapshot.mode,
        repository: runtime.repository,
        datasetVersion: snapshot.datasetVersion,
        checkedAt: new Date().toISOString(),
        note:
          snapshot.mode === "demo"
            ? "This endpoint reports the active demo dataset. Capture is CLI-only and not connected to this dashboard; AI enrichment and realtime are not connected."
            : "This endpoint reports the active production dataset. Ingestion counts as connected only when a source has synced within the last 90 minutes; AI only when a provider is configured; there is no realtime channel. Status is healthy only when the database is connected, ingestion is connected and at least one source is healthy.",
      },
      { requestId, rate, cache: "no-store" },
    );
  } catch (error) {
    console.error("health_api_error", error);
    return jsonError(503, "SERVICE_UNAVAILABLE", "Intelligence data is unavailable.", { requestId, rate });
  }
}
