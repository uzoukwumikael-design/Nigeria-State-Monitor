// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const afterMock = vi.hoisted(() => vi.fn());
const query = vi.hoisted(() => vi.fn(async () => {
  throw new Error("database is down");
}));

// Control Next's after(): in a real request it runs the work once the reply has been sent.
vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/server")>()), after: afterMock }));
// A database that is down, so no real connection is made. The tests are about when the reply is sent.
vi.mock("@/lib/data/postgres/client", () => ({
  getPostgresDriver: () => ({ query, transaction: async () => undefined, close: async () => undefined }),
}));

const SECRET = "s".repeat(40);

function req(path = "/api/cron/ingest", init: { auth?: string | null } = {}) {
  const headers: Record<string, string> = { host: "localhost" };
  if (init.auth !== null) headers.authorization = init.auth ?? `Bearer ${SECRET}`;
  return new NextRequest(`http://localhost${path}`, { headers });
}

describe("the collector route", () => {
  let route: typeof import("@/app/api/cron/ingest/route");
  beforeEach(async () => {
    process.env.CRON_SECRET = SECRET;
    process.env.NSM_REPOSITORY = "postgres";
    process.env.DATABASE_URL = "postgres://u:p@127.0.0.1:1/db";
    afterMock.mockReset();
    query.mockClear();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    route = await import("@/app/api/cron/ingest/route");
  });
  afterEach(() => {
    delete process.env.CRON_SECRET;
    delete process.env.NSM_REPOSITORY;
    delete process.env.DATABASE_URL;
    vi.restoreAllMocks();
  });

  it("refuses a missing or wrong secret and an unconfigured site, with or without background mode", async () => {
    for (const path of ["/api/cron/ingest", "/api/cron/ingest?background=1"]) {
      expect((await route.GET(req(path, { auth: null }))).status).toBe(401);
      expect((await route.GET(req(path, { auth: "Bearer wrong-wrong-wrong-wrong" }))).status).toBe(401);
    }
    expect(afterMock).not.toHaveBeenCalled();
    delete process.env.CRON_SECRET;
    expect((await route.GET(req("/api/cron/ingest?background=1"))).status).toBe(503);
    process.env.CRON_SECRET = SECRET;
    process.env.NSM_REPOSITORY = "memory";
    expect((await route.GET(req("/api/cron/ingest?background=1"))).status).toBe(503);
    expect(afterMock).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
  });

  it("with ?background=1 replies at once and does the work after the reply", async () => {
    let work: (() => Promise<void>) | undefined;
    afterMock.mockImplementation((callback: () => Promise<void>) => {
      work = callback;
    });
    const response = await route.GET(req("/api/cron/ingest?background=1"));
    expect(response.status).toBe(202);
    const body = await response.json();
    expect(body).toMatchObject({ status: "accepted" });
    expect(body.requestId).toMatch(/^cron_/);
    // Nothing has been collected yet: the work is waiting to run after the reply.
    expect(query).not.toHaveBeenCalled();
    expect(work).toBeTypeOf("function");

    // When it does run, a failure is logged, never thrown into the platform.
    await expect(work!()).resolves.toBeUndefined();
    expect(query).toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith("cron_ingest_error", expect.any(Error));
    expect(console.info).toHaveBeenCalledWith("cron_ingest_background_done", { requestId: body.requestId, httpStatus: 500 });
  });

  it("does the work before replying when it is not called in the background (the normal way)", async () => {
    const response = await route.GET(req("/api/cron/ingest"));
    expect(afterMock).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalled();
    expect(response.status).toBe(500);
    expect((await response.json()).error.code).toBe("INGESTION_FAILED");
  });

  it("falls back to doing the work first when it cannot run after the reply", async () => {
    afterMock.mockImplementation(() => {
      throw new Error("after() was called outside a request scope");
    });
    const response = await route.GET(req("/api/cron/ingest?background=1"));
    expect(query).toHaveBeenCalled();
    expect(response.status).toBe(500);
    expect((await response.json()).error.code).toBe("INGESTION_FAILED");
  });

  it("works for POST in the same way", async () => {
    afterMock.mockImplementation(() => undefined);
    const response = await route.POST(req("/api/cron/ingest?background=1"));
    expect(response.status).toBe(202);
  });
});
