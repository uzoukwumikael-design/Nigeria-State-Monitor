"use client";

import { useQuery } from "@tanstack/react-query";
import { Database, RadioTower, TriangleAlert } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

interface HealthData {
  status: string;
  mode: string;
  database: string;
  ingestion: string;
  aiEnrichment: string;
  realtime: string;
  lastSuccessfulSync: string | null;
  datasetVersion: string;
  datasetGeneratedAt: string;
  referenceTime: string;
  coverage: { from: string | null; to: string | null; label: string };
  sources: { total: number; live: number; demo: number; healthy: number };
  counts: { events: number; states: number };
  limitations: string[];
  disclaimer: string | null;
}

interface HealthResponse {
  data: HealthData;
}

async function fetchHealth(): Promise<HealthData> {
  const response = await fetch("/api/system/health", {
    headers: { accept: "application/json" },
  });
  if (!response.ok) throw new Error(`Health check failed (${response.status})`);
  const payload = (await response.json()) as HealthResponse;
  return payload.data;
}

/** What the collector is doing, said from the evidence the health check holds. */
export function ingestionText(data: Pick<HealthData, "mode" | "ingestion" | "lastSuccessfulSync">): string {
  if (data.mode === "demo") return "not used (fictional snapshot)";
  if (data.ingestion === "connected") return "running (synced in the last 90 minutes)";
  if (data.ingestion === "stale") return "behind: last sync was over 90 minutes ago";
  return "waiting for its first run";
}

export function statusSentence(data: Pick<HealthData, "mode" | "status" | "database" | "ingestion">): string {
  if (data.mode === "demo") {
    return "Demo snapshot served from the active repository. No live dashboard feed, AI enrichment or realtime channel is connected.";
  }
  if (data.status === "healthy") {
    return "Live data from the production database. The collector is running and its sources are up to date.";
  }
  if (data.database !== "connected") return "Live site, but the database is not responding.";
  if (data.ingestion === "stale") return "Live data, but the collector is behind. Newer reports may be missing.";
  return "Live site. The collector has not completed a run yet, so there may be no reports to show.";
}

export function HealthPill({ liteMode }: { liteMode: boolean }) {
  const { data, isError } = useQuery({
    queryKey: ["system-health"],
    queryFn: fetchHealth,
    refetchInterval: liteMode ? false : 60_000,
    staleTime: 30_000,
    retry: 1,
  });

  // Until the first check answers we do not know which kind of site this is, so say so. Never assume demo:
  // a live site must not flash "Demo" while it loads.
  const isLoading = !isError && !data;
  const status = isError ? "unavailable" : (data?.status ?? "loading");
  const isDemo = status === "demo";
  const isHealthy = status === "healthy";
  const label = isError
    ? "Status unavailable"
    : isLoading
      ? "Checking data…"
      : isDemo
        ? "Demo · static"
        : isHealthy
          ? "Data connected"
          : "Degraded";

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded border px-2 font-mono text-[9px] uppercase tracking-[0.08em] transition-colors focus-visible:outline-2 focus-visible:outline-info",
            isError
              ? "border-critical/35 bg-critical/10 text-critical"
              : isLoading
                ? "border-line bg-panel-2 text-faint"
                : isDemo || !isHealthy
                ? "border-warning/35 bg-warning/10 text-warning hover:bg-warning/15"
                : "border-positive/35 bg-positive/10 text-positive",
          )}
          aria-label={`Data status: ${label}. Open details.`}
        >
          <span
            className={cn(
              "size-1.5 rounded-full",
              isError
                ? "bg-critical"
                : isLoading
                  ? "bg-faint"
                  : isHealthy
                    ? "bg-positive"
                    : "bg-warning",
            )}
            aria-hidden
          />
          <span className="hidden sm:inline">{label}</span>
          <span className="sm:hidden">
            {isLoading ? "…" : isDemo ? "DEMO" : isError ? "ERR" : isHealthy ? "LIVE" : "DEG"}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(320px,calc(100vw-1.5rem))]" align="end">
        <div className="mb-2 flex items-center justify-between">
          <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-faint">
            Data status
          </p>
          <span
            className={cn(
              "rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider",
              isHealthy
                ? "border-positive/30 bg-positive/10 text-positive"
                : "border-warning/30 bg-warning/10 text-warning",
            )}
          >
            {status}
          </span>
        </div>
        <div className="space-y-2 text-[11px] leading-relaxed text-muted">
          {data ? (
            <>
              <p className="text-ink">{statusSentence(data)}</p>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
                <dt className="text-faint">Database</dt>
                <dd className="flex items-center gap-1.5 text-muted">
                  <Database className="size-3" aria-hidden />
                  {data.database === "connected"
                    ? "connected"
                    : "not connected"}
                </dd>
                <dt className="text-faint">Collector</dt>
                <dd className="flex items-center gap-1.5 text-muted">
                  <RadioTower className="size-3" aria-hidden />
                  {ingestionText(data)}
                </dd>
                <dt className="text-faint">AI sorting</dt>
                <dd>
                  {data.aiEnrichment === "connected"
                    ? "on"
                    : "off (built-in rules only)"}
                </dd>
                <dt className="text-faint">Sources</dt>
                <dd>
                  {data.sources.total} sources · {data.sources.demo} demo ·{" "}
                  {data.sources.live} live
                </dd>
                <dt className="text-faint">Last sync</dt>
                <dd>
                  {data.lastSuccessfulSync
                    ? formatDateTime(data.lastSuccessfulSync)
                    : data.mode === "demo"
                      ? "Never — static snapshot"
                      : "Not yet"}
                </dd>
                <dt className="text-faint">Dataset</dt>
                <dd className="break-all font-mono text-[10px]">{data.datasetVersion}</dd>
                <dt className="text-faint">Generated</dt>
                <dd>{formatDateTime(data.datasetGeneratedAt)}</dd>
              </dl>
              {data.mode === "demo" ? (
                <p className="flex gap-1.5 rounded border border-warning/20 bg-warning/5 p-2 text-[10px] text-warning/90">
                  <TriangleAlert className="mt-0.5 size-3 shrink-0" aria-hidden />
                  {data.disclaimer ?? "DEMO DATA — NOT A REAL INCIDENT"}
                </p>
              ) : data.coverage.label ? (
                <p className="rounded border border-line bg-panel-2/60 p-2 text-[10px] text-muted">
                  Coverage: {data.coverage.label}. Reports are drawn from public sources and are not a complete record of incidents.
                </p>
              ) : null}
            </>
          ) : isError ? (
            <p>
              The status endpoint is unavailable. The dashboard may still show
              the initial snapshot, but no live health information can be
              confirmed.
            </p>
          ) : (
            <p>Checking data status…</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
