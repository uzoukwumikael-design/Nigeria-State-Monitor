import { describe, expect, it, vi } from "vitest";
import { CachedRepository, snapshotCacheMs, STALE_IF_ERROR_MS } from "@/lib/data/cache";
import type { DataRepository } from "@/lib/data/types";
import type { DashboardSnapshot } from "@/lib/types";

function snapshot(version: string): DashboardSnapshot {
  return { datasetVersion: version, events: [{ id: "evt-1" }, { id: "evt-2" }] } as unknown as DashboardSnapshot;
}

function fakeInner(results: Array<DashboardSnapshot | Error>) {
  let calls = 0;
  const inner: DataRepository = {
    kind: "postgres",
    mode: "production",
    runtime: () => ({ mode: "production", repository: "postgres", database: "connected" }),
    getSnapshot: vi.fn(async () => {
      const next = results[Math.min(calls, results.length - 1)]!;
      calls += 1;
      if (next instanceof Error) throw next;
      return next;
    }),
    getEventById: vi.fn(async () => null),
  };
  return { inner, calls: () => calls };
}

describe("CachedRepository", () => {
  it("reuses a snapshot younger than the cache time and reads again once it is older", async () => {
    let clock = 1_000_000;
    const { inner, calls } = fakeInner([snapshot("a"), snapshot("b")]);
    const repo = new CachedRepository(inner, 30_000, () => clock);
    expect((await repo.getSnapshot()).datasetVersion).toBe("a");
    clock += 29_000;
    expect((await repo.getSnapshot()).datasetVersion).toBe("a");
    expect(calls()).toBe(1);
    clock += 2_000;
    expect((await repo.getSnapshot()).datasetVersion).toBe("b");
    expect(calls()).toBe(2);
  });

  it("makes a crowd of simultaneous visitors share one database read", async () => {
    const { inner, calls } = fakeInner([snapshot("a")]);
    const repo = new CachedRepository(inner, 30_000, () => 1);
    const results = await Promise.all(Array.from({ length: 200 }, () => repo.getSnapshot()));
    expect(calls()).toBe(1);
    expect(new Set(results.map((r) => r.datasetVersion))).toEqual(new Set(["a"]));
  });

  it("keeps serving the last good snapshot when a refresh fails, but only for a few minutes", async () => {
    let clock = 0;
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { inner } = fakeInner([snapshot("good"), new Error("database is down")]);
    const repo = new CachedRepository(inner, 30_000, () => clock);
    await repo.getSnapshot();
    clock += 60_000; // older than the cache time, within the fallback period
    expect((await repo.getSnapshot()).datasetVersion).toBe("good");
    expect(console.error).toHaveBeenCalledWith("snapshot_refresh_failed_serving_previous", "database is down");
    clock += STALE_IF_ERROR_MS; // now too old to be trusted
    await expect(repo.getSnapshot()).rejects.toThrow("database is down");
    vi.restoreAllMocks();
  });

  it("never caches a failure: the next visitor tries again and succeeds", async () => {
    const { inner, calls } = fakeInner([new Error("first read failed"), snapshot("recovered")]);
    const repo = new CachedRepository(inner, 30_000, () => 1);
    await expect(repo.getSnapshot()).rejects.toThrow("first read failed");
    expect((await repo.getSnapshot()).datasetVersion).toBe("recovered");
    expect(calls()).toBe(2);
  });

  it("finds one event from the shared snapshot instead of reading the database again", async () => {
    const { inner, calls } = fakeInner([snapshot("a")]);
    const repo = new CachedRepository(inner, 30_000, () => 1);
    await repo.getSnapshot();
    expect(await repo.getEventById("evt-2")).toMatchObject({ id: "evt-2" });
    expect(await repo.getEventById("missing")).toBeNull();
    expect(calls()).toBe(1);
    expect(inner.getEventById).not.toHaveBeenCalled();
  });

  it("passes through what it is wrapping", () => {
    const { inner } = fakeInner([snapshot("a")]);
    const repo = new CachedRepository(inner, 1000);
    expect(repo.kind).toBe("postgres");
    expect(repo.mode).toBe("production");
    expect(repo.runtime()).toMatchObject({ database: "connected" });
  });
});

describe("snapshotCacheMs", () => {
  it("is off in development and tests, and 30 seconds on a live deployment by default", () => {
    expect(snapshotCacheMs({ NODE_ENV: "test" })).toBe(0);
    expect(snapshotCacheMs({ NODE_ENV: "development", SNAPSHOT_CACHE_SECONDS: "60" })).toBe(0);
    expect(snapshotCacheMs({ NODE_ENV: "production" })).toBe(30_000);
    expect(snapshotCacheMs({ NODE_ENV: "production", SNAPSHOT_CACHE_SECONDS: "" })).toBe(30_000);
  });

  it("can be changed or turned off, and stays within sensible limits", () => {
    expect(snapshotCacheMs({ NODE_ENV: "production", SNAPSHOT_CACHE_SECONDS: "10" })).toBe(10_000);
    expect(snapshotCacheMs({ NODE_ENV: "production", SNAPSHOT_CACHE_SECONDS: "0" })).toBe(0);
    expect(snapshotCacheMs({ NODE_ENV: "production", SNAPSHOT_CACHE_SECONDS: "9999" })).toBe(300_000);
    expect(snapshotCacheMs({ NODE_ENV: "production", SNAPSHOT_CACHE_SECONDS: "-5" })).toBe(0);
    expect(snapshotCacheMs({ NODE_ENV: "production", SNAPSHOT_CACHE_SECONDS: "abc" })).toBe(30_000);
  });
});
