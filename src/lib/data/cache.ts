import type { DataRepository, DataRuntime } from "@/lib/data/types";
import type { DashboardSnapshot, IntelligenceEvent } from "@/lib/types";

/**
 * How long a loaded snapshot is reused, in milliseconds. Only on a real deployment (NODE_ENV=production):
 * development and tests always read fresh data. SNAPSHOT_CACHE_SECONDS sets it (0 turns it off, 300 is the most).
 * New reports appear within this long of being published, which is far shorter than the 15-minute collector cycle.
 */
export function snapshotCacheMs(env: Record<string, string | undefined> = process.env): number {
  if (env.NODE_ENV !== "production") return 0;
  const raw = env.SNAPSHOT_CACHE_SECONDS?.trim();
  const seconds = raw === undefined || raw === "" ? 30 : Number.parseInt(raw, 10);
  if (!Number.isFinite(seconds)) return 30_000;
  return Math.min(300, Math.max(0, seconds)) * 1000;
}

/** If a refresh fails, the last good snapshot is served for up to this long rather than showing an error page. */
export const STALE_IF_ERROR_MS = 5 * 60 * 1000;

/**
 * Wraps a repository so that many visitors share one database read.
 *
 * - A snapshot younger than `ttlMs` is returned as it is.
 * - Visitors who arrive while a refresh is running wait for that one refresh instead of starting their own.
 * - If a refresh fails and a recent snapshot exists, that snapshot is served (and the failure is logged), so a short
 *   database hiccup does not take the site down. A failure with nothing recent to fall back on is still an error.
 * - Failures are never cached.
 */
export class CachedRepository implements DataRepository {
  private entry: { value: DashboardSnapshot; at: number } | null = null;
  private inflight: Promise<DashboardSnapshot> | null = null;

  constructor(
    private readonly inner: DataRepository,
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  get kind() {
    return this.inner.kind;
  }

  get mode() {
    return this.inner.mode;
  }

  runtime(): DataRuntime {
    return this.inner.runtime();
  }

  async getSnapshot(): Promise<DashboardSnapshot> {
    const start = this.now();
    if (this.entry && start - this.entry.at < this.ttlMs) return this.entry.value;
    if (this.inflight) return this.inflight;

    const refresh = this.inner
      .getSnapshot()
      .then((value) => {
        this.entry = { value, at: this.now() };
        return value;
      })
      .catch((error: unknown) => {
        if (this.entry && this.now() - this.entry.at < STALE_IF_ERROR_MS) {
          console.error("snapshot_refresh_failed_serving_previous", error instanceof Error ? error.message : "unknown");
          return this.entry.value;
        }
        throw error;
      })
      .finally(() => {
        this.inflight = null;
      });
    this.inflight = refresh;
    return refresh;
  }

  async getEventById(id: string): Promise<IntelligenceEvent | null> {
    const snapshot = await this.getSnapshot();
    return snapshot.events.find((event) => event.id === id) ?? null;
  }
}
