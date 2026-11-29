// @vitest-environment node

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { loadMigrationBundles } from "../../../../../scripts/db/load-migrations";
import { PgliteDriver } from "@/lib/data/postgres/pglite-driver";
import { applyMigrations } from "@/lib/data/postgres/migrations";
import { seedRegistry } from "@/lib/data/postgres/seed";
import { CommunityStore } from "@/lib/data/postgres/community";
import { resetMemoryRateLimit } from "@/lib/api/rate-limit";
import { MIN_SESSION_SECRET_LENGTH, REVIEWER_COOKIE, signReviewerSession } from "@/lib/auth/reviewer";
import { createProblemSchema, createReportSchema } from "@/lib/community/rules";
import { hashVisitor } from "@/lib/community/identity";

const holder: { driver: PgliteDriver | null } = { driver: null };
vi.mock("@/lib/data/postgres/review-database", () => ({
  requireReviewDatabase: () => holder.driver,
  reviewDatabaseAvailable: () => true,
}));

const queueRoute = await import("@/app/api/review/community/route");
const decisionRoute = await import("@/app/api/review/community/decision/route");
const problemsRoute = await import("@/app/api/review/community/problems/route");
const problemDecisionRoute = await import("@/app/api/review/community/problems/decision/route");
const mediaRoute = await import("@/app/api/review/community/media/[id]/route");

const ORIGIN = "http://localhost:3000";
const SESSION_SECRET = "s".repeat(MIN_SESSION_SECRET_LENGTH);
const CREDENTIALS = `duty.editor:${"r".repeat(24)}`;
let ip = 0;

function cookie(): string {
  return `${REVIEWER_COOKIE}=${signReviewerSession("duty.editor", SESSION_SECRET).value}`;
}

function req(path: string, init: { method?: string; body?: unknown; authed?: boolean; origin?: string } = {}) {
  const headers: Record<string, string> = {
    host: "localhost:3000",
    origin: init.origin ?? ORIGIN,
    "x-forwarded-for": `10.4.0.${++ip}`,
  };
  if (init.authed !== false) headers.cookie = cookie();
  if (init.body !== undefined) headers["content-type"] = "application/json";
  return new NextRequest(`${ORIGIN}${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

describe.sequential("reviewer community routes", () => {
  let driver: PgliteDriver;
  let store: CommunityStore;

  beforeAll(async () => {
    driver = await PgliteDriver.create();
    holder.driver = driver;
    await applyMigrations(driver, loadMigrationBundles());
    await driver.transaction(async (tx) => {
      await seedRegistry(tx);
    });
    store = new CommunityStore(driver);
  }, 120_000);
  afterAll(async () => driver.close());
  beforeEach(() => {
    process.env.REVIEWER_CREDENTIALS = CREDENTIALS;
    process.env.REVIEWER_SESSION_SECRET = SESSION_SECRET;
    resetMemoryRateLimit();
  });
  afterEach(() => {
    delete process.env.REVIEWER_CREDENTIALS;
    delete process.env.REVIEWER_SESSION_SECRET;
  });

  it("refuses everyone who is not a signed-in reviewer", async () => {
    expect((await queueRoute.GET(req("/api/review/community", { authed: false }))).status).toBe(401);
    expect((await problemsRoute.GET(req("/api/review/community/problems", { authed: false }))).status).toBe(401);
    const id = "66666666-6666-4666-8666-666666666666";
    expect(
      (await decisionRoute.POST(req("/api/review/community/decision", { method: "POST", authed: false, body: { targetType: "report", id, action: "remove" } }))).status,
    ).toBe(401);
    expect(
      (await problemDecisionRoute.POST(req("/api/review/community/problems/decision", { method: "POST", authed: false, body: { id } }))).status,
    ).toBe(401);
    expect((await mediaRoute.GET(req(`/api/review/community/media/${id}`, { authed: false }), ctx(id))).status).toBe(401);
  });

  it("lists open problem reports with takedown requests first, and marks them handled once", async () => {
    const reporter = hashVisitor("00000000-0000-4000-8000-0000000000d1");
    await store.createProblem(createProblemSchema.parse({ kind: "bug", message: "The map button does nothing on my phone." }), reporter);
    await store.createProblem(
      createProblemSchema.parse({ kind: "illegal_content", message: "This post shows private photos of a child.", postUrl: "https://nsm.example/community/abc", contact: "help@example.com" }),
      reporter,
    );
    const listed = (await (await problemsRoute.GET(req("/api/review/community/problems"))).json()).data.items;
    expect(listed.map((item: { kind: string }) => item.kind)).toEqual(["illegal_content", "bug"]);
    expect(listed[0]).toMatchObject({ contact: "help@example.com", postUrl: "https://nsm.example/community/abc" });
    expect(JSON.stringify(listed)).not.toMatch(/reporter|hash/i);

    const id = listed[0].id as string;
    const crossSite = await problemDecisionRoute.POST(req("/api/review/community/problems/decision", { method: "POST", body: { id }, origin: "https://evil.example" }));
    expect(crossSite.status).toBe(403);
    const done = await problemDecisionRoute.POST(req("/api/review/community/problems/decision", { method: "POST", body: { id, note: "Removed the post and replied." } }));
    expect(done.status).toBe(200);
    const again = await problemDecisionRoute.POST(req("/api/review/community/problems/decision", { method: "POST", body: { id } }));
    expect(again.status).toBeGreaterThanOrEqual(400);
    const after = (await (await problemsRoute.GET(req("/api/review/community/problems"))).json()).data.items;
    expect(after.map((item: { kind: string }) => item.kind)).toEqual(["bug"]);
    const row = await driver.query<{ handled_by: string; handling_note: string }>("select handled_by, handling_note from community_problem_reports where id = $1", [id]);
    expect(row.rows[0]).toEqual({ handled_by: "duty.editor", handling_note: "Removed the post and replied." });
  });

  it("shows held posts, lets a reviewer approve one, and tells its author", async () => {
    const author = hashVisitor("00000000-0000-4000-8000-0000000000d2");
    const held = await store.createReport(
      createReportSchema.parse({
        title: "Double your money now",
        body: "Send me money today and I will double your money, guaranteed profit for everyone.",
        category: "economy",
        stateId: "NG-LA",
      }),
      author,
    );
    if (!held.ok) throw new Error("setup failed");
    const queue = (await (await queueRoute.GET(req("/api/review/community"))).json()).data.items;
    const item = queue.find((entry: { id: string }) => entry.id === held.data.id);
    expect(item).toMatchObject({ targetType: "report", status: "hidden", screenReason: "looks like spam or a scam" });

    const bad = await decisionRoute.POST(req("/api/review/community/decision", { method: "POST", body: { targetType: "report", id: "nope", action: "restore" } }));
    expect(bad.status).toBe(400);
    const ok = await decisionRoute.POST(req("/api/review/community/decision", { method: "POST", body: { targetType: "report", id: held.data.id, action: "restore", notes: "Looks genuine" } }));
    expect(ok.status).toBe(200);
    expect(await store.getReport(held.data.id, null)).not.toBeNull();
    expect((await store.listNotices(author)).items.map((n) => n.kind)).toContain("post_restored");
  });

  it("serves a pending photo to reviewers only, and lets one approve it", async () => {
    const author = hashVisitor("00000000-0000-4000-8000-0000000000d3");
    const created = await store.createReport(
      createReportSchema.parse({ title: "Photo for review", body: "A report with a photo that waits for approval by a reviewer.", category: "other", stateId: "NG-LA" }),
      author,
    );
    if (!created.ok) throw new Error("setup failed");
    const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    const photo = await store.addPhoto(created.data.id, author, { bytes, width: 4, height: 4 }, false);
    if (!photo.ok) throw new Error("setup failed");
    const served = await mediaRoute.GET(req(`/api/review/community/media/${photo.data.id}`), ctx(photo.data.id));
    expect(served.status).toBe(200);
    expect(served.headers.get("cache-control")).toContain("no-store");
    expect(served.headers.get("content-security-policy")).toContain("sandbox");
    const approve = await decisionRoute.POST(req("/api/review/community/decision", { method: "POST", body: { targetType: "photo", id: photo.data.id, action: "restore" } }));
    expect(approve.status).toBe(200);
    expect(await store.getPhoto(photo.data.id, null)).not.toBeNull();
  });
});
