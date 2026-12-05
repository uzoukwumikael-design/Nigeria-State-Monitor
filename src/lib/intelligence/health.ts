/** A live site normally syncs every 15 minutes. Past this age the collector is treated as behind. */
export const INGESTION_STALE_AFTER_MS = 90 * 60 * 1000;

export type IngestionState = "connected" | "stale" | "not_connected";
export type OverallStatus = "healthy" | "degraded" | "demo";

export interface HealthInputs {
  mode: "demo" | "production";
  database: string;
  sources: { healthy: number };
  lastSuccessfulSync: string | null;
  aiConfigured: boolean;
  now?: Date;
}

export interface DerivedHealth {
  status: OverallStatus;
  ingestion: IngestionState;
  aiEnrichment: "connected" | "not_connected";
  realtime: "not_connected";
}

/**
 * What the health endpoint reports. It only claims something is running when there is evidence: the collector
 * counts as connected only if a source really synced recently, and AI only if a provider is configured.
 * There is no realtime channel, so that stays "not_connected" and never makes a live site look unhealthy.
 */
export function deriveHealth(input: HealthInputs): DerivedHealth {
  const now = (input.now ?? new Date()).getTime();
  if (input.mode === "demo") {
    return { status: "demo", ingestion: "not_connected", aiEnrichment: "not_connected", realtime: "not_connected" };
  }
  let ingestion: IngestionState = "not_connected";
  if (input.lastSuccessfulSync) {
    const synced = Date.parse(input.lastSuccessfulSync);
    if (!Number.isNaN(synced)) {
      // A timestamp slightly in the future is clock noise; a far-future one is not evidence of anything.
      const age = now - synced;
      ingestion = age <= INGESTION_STALE_AFTER_MS && age >= -60_000 ? "connected" : "stale";
    }
  }
  const healthy = input.database === "connected" && ingestion === "connected" && input.sources.healthy > 0;
  return {
    status: healthy ? "healthy" : "degraded",
    ingestion,
    aiEnrichment: input.aiConfigured ? "connected" : "not_connected",
    realtime: "not_connected",
  };
}

/** AI counts as configured when AI_PROVIDER names a real provider (anything but empty or "disabled"). */
export function aiConfigured(env: Record<string, string | undefined> = process.env): boolean {
  const provider = (env.AI_PROVIDER ?? "disabled").trim().toLowerCase();
  return provider !== "" && provider !== "disabled";
}
