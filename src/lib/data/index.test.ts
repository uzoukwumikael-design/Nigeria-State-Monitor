// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const inner = vi.hoisted(() => ({
  getSnapshot: vi.fn(async () => ({ datasetVersion: "live", events: [] })),
}));

vi.mock("@/lib/data/postgres/client", () => ({ getPostgresDriver: () => ({}) }));
vi.mock("@/lib/data/postgres/repository", () => ({
  snapshotEventLimit: () => 2000,
  PostgresRepository: class {
    readonly kind = "postgres" as const;
    readonly mode = "production" as const;
    runtime() {
      return { mode: "production", repository: "postgres", database: "connected" };
    }
    getSnapshot = inner.getSnapshot;
    async getEventById() {
      return null;
    }
  },
}));

async function loadData(env: Record<string, string>) {
  vi.resetModules();
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  return import("@/lib/data");
}

const LIVE = { NSM_MODE: "production", NSM_REPOSITORY: "postgres", DATABASE_URL: "postgres://u:p@localhost/db" };

beforeEach(() => inner.getSnapshot.mockClear());
afterEach(() => vi.unstubAllEnvs());

describe("how the live site reads its data", () => {
  it("on a real deployment many visitors share one database read", async () => {
    const data = await loadData({ ...LIVE, NODE_ENV: "production" });
    await Promise.all(Array.from({ length: 50 }, () => data.getSnapshot()));
    await data.getSnapshot();
    expect(inner.getSnapshot).toHaveBeenCalledTimes(1);
  });

  it("can be switched off, and is off in development and tests, so changes show straight away", async () => {
    const off = await loadData({ ...LIVE, NODE_ENV: "production", SNAPSHOT_CACHE_SECONDS: "0" });
    await off.getSnapshot();
    await off.getSnapshot();
    expect(inner.getSnapshot).toHaveBeenCalledTimes(2);

    inner.getSnapshot.mockClear();
    const dev = await loadData({ ...LIVE, NODE_ENV: "development" });
    await dev.getSnapshot();
    await dev.getSnapshot();
    expect(inner.getSnapshot).toHaveBeenCalledTimes(2);
  });

  it("never serves demo data as a live site, whatever else is set", async () => {
    const data = await loadData({ NSM_MODE: "production", NSM_REPOSITORY: "memory", NODE_ENV: "production" });
    await expect(data.getSnapshot()).rejects.toThrow(/requires NSM_REPOSITORY=postgres/);
  });
});
