import { describe, expect, it } from "vitest";
import { aiConfigured, deriveHealth, INGESTION_STALE_AFTER_MS } from "@/lib/intelligence/health";

const NOW = new Date("2026-12-02T06:00:00.000Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
const base = { mode: "production" as const, database: "connected", sources: { healthy: 20 }, aiConfigured: false, now: NOW };

describe("deriveHealth", () => {
  it("never claims anything is running for a demo snapshot", () => {
    expect(deriveHealth({ ...base, mode: "demo", lastSuccessfulSync: ago(1000), aiConfigured: true })).toEqual({
      status: "demo",
      ingestion: "not_connected",
      aiEnrichment: "not_connected",
      realtime: "not_connected",
    });
  });

  it("is healthy for a live site whose collector synced recently, even without AI or realtime", () => {
    expect(deriveHealth({ ...base, lastSuccessfulSync: ago(5 * 60 * 1000) })).toEqual({
      status: "healthy",
      ingestion: "connected",
      aiEnrichment: "not_connected",
      realtime: "not_connected",
    });
  });

  it("is degraded, with the reason, when there is no sync, an old sync, a bad date or no healthy source", () => {
    expect(deriveHealth({ ...base, lastSuccessfulSync: null })).toMatchObject({ status: "degraded", ingestion: "not_connected" });
    expect(deriveHealth({ ...base, lastSuccessfulSync: ago(INGESTION_STALE_AFTER_MS + 1000) })).toMatchObject({ status: "degraded", ingestion: "stale" });
    expect(deriveHealth({ ...base, lastSuccessfulSync: "not a date" })).toMatchObject({ status: "degraded", ingestion: "not_connected" });
    expect(deriveHealth({ ...base, lastSuccessfulSync: ago(1000), sources: { healthy: 0 } })).toMatchObject({ status: "degraded", ingestion: "connected" });
    expect(deriveHealth({ ...base, lastSuccessfulSync: ago(1000), database: "not_connected" })).toMatchObject({ status: "degraded" });
  });

  it("treats the 90-minute edge and small clock noise sensibly, but not a far-future sync", () => {
    expect(deriveHealth({ ...base, lastSuccessfulSync: ago(INGESTION_STALE_AFTER_MS) }).ingestion).toBe("connected");
    expect(deriveHealth({ ...base, lastSuccessfulSync: ago(-30_000) }).ingestion).toBe("connected");
    expect(deriveHealth({ ...base, lastSuccessfulSync: ago(-3_600_000) }).ingestion).toBe("stale");
  });

  it("reports AI only when a provider is configured", () => {
    expect(deriveHealth({ ...base, lastSuccessfulSync: ago(1000), aiConfigured: true }).aiEnrichment).toBe("connected");
    expect(aiConfigured({})).toBe(false);
    expect(aiConfigured({ AI_PROVIDER: "disabled" })).toBe(false);
    expect(aiConfigured({ AI_PROVIDER: " Disabled " })).toBe(false);
    expect(aiConfigured({ AI_PROVIDER: "" })).toBe(false);
    expect(aiConfigured({ AI_PROVIDER: "openai" })).toBe(true);
  });
});
