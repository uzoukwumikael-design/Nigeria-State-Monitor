// @vitest-environment node

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { loadMigrationBundles } from "../../../../scripts/db/load-migrations";
import { PgliteDriver } from "@/lib/data/postgres/pglite-driver";
import { applyMigrations } from "@/lib/data/postgres/migrations";
import { seedRegistry } from "@/lib/data/postgres/seed";
import { CommunityStore } from "@/lib/data/postgres/community";
import { setCommunityStoreForTests } from "@/lib/community/api";
import { resetMemoryRateLimit } from "@/lib/api/rate-limit";
import * as reports from "@/app/api/community/reports/route";
import * as reportDetail from "@/app/api/community/reports/[id]/route";
import * as comments from "@/app/api/community/reports/[id]/comments/route";
import * as reportVote from "@/app/api/community/reports/[id]/vote/route";
import * as reportFlag from "@/app/api/community/reports/[id]/flag/route";
import * as lgas from "@/app/api/community/lgas/route";
import * as config from "@/app/api/community/config/route";
import * as notices from "@/app/api/community/notices/route";
import * as mapRoute from "@/app/api/community/map/route";
import * as photos from "@/app/api/community/reports/[id]/photos/route";
import * as media from "@/app/api/community/media/[id]/route";
import * as commentFlag from "@/app/api/community/comments/[id]/flag/route";
import * as problems from "@/app/api/community/problems/route";
import sharp from "sharp";

const ORIGIN = "http://localhost";
let ipCounter = 0;

function req(path: string, init: { method?: string; body?: unknown; cookie?: string; origin?: string | null; ip?: string } = {}) {
  const headers: Record<string, string> = {
    host: "localhost",
    "x-forwarded-for": init.ip ?? `10.0.0.${++ipCounter}`,
  };
  if (init.origin !== null) headers.origin = init.origin ?? ORIGIN;
  if (init.cookie) headers.cookie = init.cookie;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  return new NextRequest(`${ORIGIN}${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const REPORT = {
  title: "Fuel queues at three stations",
  body: "Long fuel queues at three stations in town since early morning today.",
  category: "economy",
  stateId: "NG-LA",
};

function cookieFrom(response: Response): string {
  const set = response.headers.get("set-cookie") ?? "";
  const match = /nsm_cid=([^;]+)/.exec(set);
  return match ? `nsm_cid=${match[1]}` : "";
}

describe.sequential("community API routes", () => {
  let driver: PgliteDriver;

  beforeAll(async () => {
    driver = await PgliteDriver.create();
    await applyMigrations(driver, loadMigrationBundles());
    await driver.transaction(async (tx) => {
      await seedRegistry(tx);
    });
    setCommunityStoreForTests(new CommunityStore(driver));
  }, 120_000);

  afterAll(async () => {
    setCommunityStoreForTests(null);
    await driver.close();
  });

  beforeEach(() => resetMemoryRateLimit());
  afterEach(() => {
    delete process.env.COMMUNITY_POSTING;
    delete process.env.COMMUNITY_ENABLED;
    delete process.env.COMMUNITY_PHOTOS;
    delete process.env.COMMUNITY_ALERT_WEBHOOK_URL;
    delete process.env.COMMUNITY_AUTOHIDE_FLAGS;
    delete process.env.COMMUNITY_FLAGGER_MIN_AGE_MINUTES;
    vi.unstubAllGlobals();
  });

  it("creates a report, sets a visitor cookie and never leaks identifiers", async () => {
    const response = await reports.POST(req("/api/community/reports", { method: "POST", body: REPORT }));
    expect(response.status).toBe(201);
    const cookie = cookieFrom(response);
    expect(cookie).toMatch(/^nsm_cid=/);
    expect(response.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    const json = await response.json();
    expect(json.data.isMine).toBe(true);
    expect(JSON.stringify(json)).not.toMatch(/author_hash|authorHash/);
    expect(json.meta.verified).toBe(false);

    const list = await reports.GET(req("/api/community/reports?state=ng-la"));
    expect(list.status).toBe(200);
    const listJson = await list.json();
    expect(listJson.data).toHaveLength(1);
    expect(listJson.data[0].isMine).toBe(false); // a visitor without the cookie does not own it
    const own = await (await reports.GET(req("/api/community/reports", { cookie }))).json();
    expect(own.data[0].isMine).toBe(true);
  });

  it("rejects cross-site writes, bad input and honeypot fills", async () => {
    const crossSite = await reports.POST(req("/api/community/reports", { method: "POST", body: REPORT, origin: "https://evil.example" }));
    expect(crossSite.status).toBe(403);
    const noOrigin = await reports.POST(req("/api/community/reports", { method: "POST", body: REPORT, origin: null }));
    expect(noOrigin.status).toBe(403);
    const invalid = await reports.POST(req("/api/community/reports", { method: "POST", body: { ...REPORT, title: "x" } }));
    expect(invalid.status).toBe(400);
    expect((await invalid.json()).error.code).toBe("VALIDATION_ERROR");
    const bot = await reports.POST(req("/api/community/reports", { method: "POST", body: { ...REPORT, title: "A different title", website: "http://spam" } }));
    expect(bot.status).toBe(400);
  });

  it("returns 409 for a duplicate and 400 for malformed JSON", async () => {
    const first = await reports.POST(req("/api/community/reports", { method: "POST", body: { ...REPORT, title: "Duplicate check headline" }, ip: "10.9.9.9" }));
    const cookie = cookieFrom(first);
    const again = await reports.POST(req("/api/community/reports", { method: "POST", body: { ...REPORT, title: "Duplicate check headline" }, cookie, ip: "10.9.9.9" }));
    expect(again.status).toBe(409);
    const broken = new NextRequest(`${ORIGIN}/api/community/reports`, {
      method: "POST",
      headers: { host: "localhost", origin: ORIGIN, "x-forwarded-for": "10.9.9.8" },
      body: "{not json",
    });
    expect((await reports.POST(broken)).status).toBe(400);
  });

  it("votes, comments and flags through the API", async () => {
    const created = await (
      await reports.POST(req("/api/community/reports", { method: "POST", body: { ...REPORT, title: "Interaction test report" } }))
    ).json();
    const id = created.data.id as string;

    const voter = await reportVote.PUT(req(`/api/community/reports/${id}/vote`, { method: "PUT", body: { value: 1 } }), ctx(id));
    expect(voter.status).toBe(200);
    expect((await voter.json()).data).toMatchObject({ upvotes: 1, score: 1, myVote: 1 });
    const badVote = await reportVote.PUT(req(`/api/community/reports/${id}/vote`, { method: "PUT", body: { value: 5 } }), ctx(id));
    expect(badVote.status).toBe(400);

    const posted = await comments.POST(
      req(`/api/community/reports/${id}/comments`, { method: "POST", body: { body: "I saw the same thing.", stance: "support" } }),
      ctx(id),
    );
    expect(posted.status).toBe(201);
    const listed = await (await comments.GET(req(`/api/community/reports/${id}/comments?sort=top`), ctx(id))).json();
    expect(listed.data).toHaveLength(1);
    expect(listed.data[0].stance).toBe("support");

    const detail = await (await reportDetail.GET(req(`/api/community/reports/${id}`), ctx(id))).json();
    expect(detail.data).toMatchObject({ commentCount: 1, supportCount: 1 });

    const flagged = await reportFlag.POST(req(`/api/community/reports/${id}/flag`, { method: "POST", body: { reason: "spam" } }), ctx(id));
    expect(flagged.status).toBe(200);
    const badFlag = await reportFlag.POST(req(`/api/community/reports/${id}/flag`, { method: "POST", body: { reason: "nope" } }), ctx(id));
    expect(badFlag.status).toBe(400);
  });

  it("lets only the author delete a report", async () => {
    const created = await reports.POST(req("/api/community/reports", { method: "POST", body: { ...REPORT, title: "Delete permissions test" } }));
    const cookie = cookieFrom(created);
    const id = (await created.json()).data.id as string;
    const stranger = await reportDetail.DELETE(req(`/api/community/reports/${id}`, { method: "DELETE" }), ctx(id));
    expect(stranger.status).toBe(404);
    const owner = await reportDetail.DELETE(req(`/api/community/reports/${id}`, { method: "DELETE", cookie }), ctx(id));
    expect(owner.status).toBe(200);
    expect((await reportDetail.GET(req(`/api/community/reports/${id}`), ctx(id))).status).toBe(404);
  });

  it("returns 404 for malformed or unknown ids", async () => {
    expect((await reportDetail.GET(req("/api/community/reports/not-a-uuid"), ctx("not-a-uuid"))).status).toBe(404);
    const unknown = "22222222-2222-4222-8222-222222222222";
    expect((await reportDetail.GET(req(`/api/community/reports/${unknown}`), ctx(unknown))).status).toBe(404);
    const vote = await reportVote.PUT(req(`/api/community/reports/${unknown}/vote`, { method: "PUT", body: { value: 1 } }), ctx(unknown));
    expect(vote.status).toBe(404);
  });

  it("pauses new posts when COMMUNITY_POSTING=off but keeps reading and voting", async () => {
    process.env.COMMUNITY_POSTING = "off";
    const blocked = await reports.POST(req("/api/community/reports", { method: "POST", body: { ...REPORT, title: "Posting paused test" } }));
    expect(blocked.status).toBe(503);
    expect((await blocked.json()).error.code).toBe("POSTING_PAUSED");
    expect((await reports.GET(req("/api/community/reports"))).status).toBe(200);
  });

  it("rate limits repeated posting from one address", async () => {
    let last = 201;
    for (let index = 0; index < 32; index += 1) {
      const response = await reports.POST(
        req("/api/community/reports", { method: "POST", body: { ...REPORT, title: `Rate limit headline ${index}` }, ip: "10.7.7.7" }),
      );
      last = response.status;
    }
    expect(last).toBe(429);
  });

  it("threads replies and delivers notices only to the browser they belong to", async () => {
    const author = await reports.POST(req("/api/community/reports", { method: "POST", body: { ...REPORT, title: "Notices and threads report" } }));
    const authorCookie = cookieFrom(author);
    const id = (await author.json()).data.id as string;

    const first = await comments.POST(
      req(`/api/community/reports/${id}/comments`, { method: "POST", body: { body: "First comment here", stance: "support" } }),
      ctx(id),
    );
    const firstCookie = cookieFrom(first);
    const firstId = (await first.json()).data.id as string;
    const reply = await comments.POST(
      req(`/api/community/reports/${id}/comments`, { method: "POST", body: { body: "A reply to the first", stance: "dispute", parentId: firstId } }),
      ctx(id),
    );
    expect(reply.status).toBe(201);
    expect((await reply.json()).data.parentId).toBe(firstId);

    const badParent = await comments.POST(
      req(`/api/community/reports/${id}/comments`, { method: "POST", body: { body: "Reply to nothing", stance: "info", parentId: "44444444-4444-4444-8444-444444444444" } }),
      ctx(id),
    );
    expect(badParent.status).toBe(404);

    const authorNotices = (await (await notices.GET(req("/api/community/notices", { cookie: authorCookie }))).json()).data;
    expect(authorNotices.unread).toBe(2);
    const firstNotices = (await (await notices.GET(req("/api/community/notices", { cookie: firstCookie }))).json()).data;
    expect(firstNotices.items.map((n: { kind: string }) => n.kind)).toEqual(["reply_to_comment"]);
    const nobody = (await (await notices.GET(req("/api/community/notices"))).json()).data;
    expect(nobody).toEqual({ items: [], unread: 0 });

    const marked = await notices.POST(req("/api/community/notices", { method: "POST", body: { all: true }, cookie: authorCookie }));
    expect(marked.status).toBe(200);
    expect((await (await notices.GET(req("/api/community/notices", { cookie: authorCookie }))).json()).data.unread).toBe(0);
    // Someone else's marks do not touch other browsers' notices.
    expect((await (await notices.GET(req("/api/community/notices", { cookie: firstCookie }))).json()).data.unread).toBe(1);
  });

  it("reports what the forum allows", async () => {
    const off = (await (await config.GET(req("/api/community/config"))).json()).data;
    expect(off).toMatchObject({ available: true, posting: true, photos: false, maxPhotos: 3 });
    process.env.COMMUNITY_PHOTOS = "on";
    expect((await (await config.GET(req("/api/community/config"))).json()).data.photos).toBe(true);
  });

  it("serves per-state counts for the map layer without any author data", async () => {
    await reports.POST(
      req("/api/community/reports", {
        method: "POST",
        body: { ...REPORT, title: "Map place report headline", stateId: "NG-RI", lga: "Port Harcourt", category: "infrastructure" },
      }),
    );
    const response = await mapRoute.GET(req("/api/community/map"));
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.meta).toMatchObject({ verified: false, windowDays: 30 });
    expect(json.data.statewide.length + json.data.places.length).toBeGreaterThan(0);
    expect(Object.keys(json.data.statewide[0]).sort()).toEqual(["count", "stateId"]);
    // A report that named a local government is drawn at that LGA's centre point.
    const place = json.data.places.find((entry: { lga: string }) => entry.lga === "Port-Harcourt");
    expect(place).toMatchObject({ stateId: "NG-RI" });
    expect(typeof place.lat).toBe("number");
    expect(JSON.stringify(json)).not.toMatch(/author|hash/i);
  });

  async function jpeg(): Promise<Buffer> {
    return sharp({ create: { width: 600, height: 400, channels: 3, background: { r: 10, g: 120, b: 200 } } })
      .withExif({ IFD0: { Copyright: "private-owner" } })
      .jpeg()
      .toBuffer();
  }

  function upload(id: string, file: Blob | string, cookie: string, ip?: string) {
    const form = new FormData();
    form.set("photo", file instanceof Blob ? new File([file], "p.jpg", { type: "image/jpeg" }) : file);
    return new NextRequest(`${ORIGIN}/api/community/reports/${id}/photos`, {
      method: "POST",
      headers: { host: "localhost", origin: ORIGIN, cookie, "x-forwarded-for": ip ?? `10.1.1.${++ipCounter}` },
      body: form,
    });
  }

  it("keeps photos off by default and accepts them only from the report's author when on", async () => {
    const created = await reports.POST(req("/api/community/reports", { method: "POST", body: { ...REPORT, title: "Photo permission report" } }));
    const cookie = cookieFrom(created);
    const id = (await created.json()).data.id as string;
    const bytes = await jpeg();

    const off = await photos.POST(upload(id, new Blob([new Uint8Array(bytes)]), cookie), ctx(id));
    expect(off.status).toBe(404);
    expect((await off.json()).error.code).toBe("PHOTOS_OFF");

    process.env.COMMUNITY_PHOTOS = "on";
    const stranger = await photos.POST(upload(id, new Blob([new Uint8Array(bytes)]), ""), ctx(id));
    expect(stranger.status).toBe(404);
    const notImage = await photos.POST(upload(id, new Blob(["definitely not a photo"]), cookie), ctx(id));
    expect(notImage.status).toBe(400);
    expect((await notImage.json()).error.code).toBe("INVALID_PHOTO");
    const noFile = await photos.POST(upload(id, "just text", cookie), ctx(id));
    expect(noFile.status).toBe(400);

    const ok = await photos.POST(upload(id, new Blob([new Uint8Array(bytes)]), cookie), ctx(id));
    expect(ok.status).toBe(201);
    const photo = (await ok.json()).data as { id: string; width: number };
    expect(photo.width).toBe(600);

    const served = await media.GET(req(`/api/community/media/${photo.id}`), ctx(photo.id));
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("image/jpeg");
    expect(served.headers.get("content-security-policy")).toContain("sandbox");
    expect(served.headers.get("x-content-type-options")).toBe("nosniff");
    const body = Buffer.from(await served.arrayBuffer());
    expect(body.toString("latin1")).not.toContain("private-owner");

    const detail = (await (await reportDetail.GET(req(`/api/community/reports/${id}`), ctx(id))).json()).data;
    expect(detail.photos).toHaveLength(1);

    const strangerDelete = await media.DELETE(req(`/api/community/media/${photo.id}`, { method: "DELETE" }), ctx(photo.id));
    expect(strangerDelete.status).toBe(404);
    const ownerDelete = await media.DELETE(req(`/api/community/media/${photo.id}`, { method: "DELETE", cookie }), ctx(photo.id));
    expect(ownerDelete.status).toBe(200);
    expect((await media.GET(req(`/api/community/media/${photo.id}`), ctx(photo.id))).status).toBe(404);
  });

  it("stops serving a photo once its report is withdrawn", async () => {
    process.env.COMMUNITY_PHOTOS = "on";
    const created = await reports.POST(req("/api/community/reports", { method: "POST", body: { ...REPORT, title: "Withdrawn photo report" } }));
    const cookie = cookieFrom(created);
    const id = (await created.json()).data.id as string;
    const uploaded = await photos.POST(upload(id, new Blob([new Uint8Array(await jpeg())]), cookie), ctx(id));
    const photoId = (await uploaded.json()).data.id as string;
    expect((await media.GET(req(`/api/community/media/${photoId}`), ctx(photoId))).status).toBe(200);
    await reportDetail.DELETE(req(`/api/community/reports/${id}`, { method: "DELETE", cookie }), ctx(id));
    expect((await media.GET(req(`/api/community/media/${photoId}`), ctx(photoId))).status).toBe(404);
  });

  it("alerts reviewers once when a flag hides a comment, and never blocks the flag", async () => {
    process.env.COMMUNITY_AUTOHIDE_FLAGS = "2";
    process.env.COMMUNITY_FLAGGER_MIN_AGE_MINUTES = "0";
    process.env.COMMUNITY_ALERT_WEBHOOK_URL = "https://hooks.example/alert";
    const alertFetch = vi.fn(async () => new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", alertFetch);
    const created = await reports.POST(req("/api/community/reports", { method: "POST", body: { ...REPORT, title: "Alert on hide report" } }));
    const id = (await created.json()).data.id as string;
    const commented = await comments.POST(
      req(`/api/community/reports/${id}/comments`, { method: "POST", body: { body: "This is an unhelpful remark nobody needs", stance: "info" } }),
      ctx(id),
    );
    const commentId = (await commented.json()).data.id as string;
    const one = await commentFlag.POST(req(`/api/community/comments/${commentId}/flag`, { method: "POST", body: { reason: "spam" } }), ctx(commentId));
    expect(one.status).toBe(200);
    expect(alertFetch).not.toHaveBeenCalled();
    const two = await commentFlag.POST(req(`/api/community/comments/${commentId}/flag`, { method: "POST", body: { reason: "spam" } }), ctx(commentId));
    expect(two.status).toBe(200);
    await vi.waitFor(() => expect(alertFetch).toHaveBeenCalledTimes(1));
    const [url, init] = alertFetch.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe("https://hooks.example/alert");
    expect(String(init.body)).toContain("comment was hidden automatically");
    expect(String(init.body)).toContain("/review");
    const left = (await (await comments.GET(req(`/api/community/reports/${id}/comments`), ctx(id))).json()).data;
    expect(left).toHaveLength(0);
  });

  it("still hides the comment when the alert service is down", async () => {
    process.env.COMMUNITY_AUTOHIDE_FLAGS = "2";
    process.env.COMMUNITY_FLAGGER_MIN_AGE_MINUTES = "0";
    process.env.COMMUNITY_ALERT_WEBHOOK_URL = "https://hooks.example/alert";
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("down");
    }));
    const created = await reports.POST(req("/api/community/reports", { method: "POST", body: { ...REPORT, title: "Alert outage report" } }));
    const id = (await created.json()).data.id as string;
    const commented = await comments.POST(
      req(`/api/community/reports/${id}/comments`, { method: "POST", body: { body: "Another spam comment", stance: "info" } }),
      ctx(id),
    );
    const commentId = (await commented.json()).data.id as string;
    await commentFlag.POST(req(`/api/community/comments/${commentId}/flag`, { method: "POST", body: { reason: "spam" } }), ctx(commentId));
    const two = await commentFlag.POST(req(`/api/community/comments/${commentId}/flag`, { method: "POST", body: { reason: "spam" } }), ctx(commentId));
    expect(two.status).toBe(200);
    const left = (await (await comments.GET(req(`/api/community/reports/${id}/comments`), ctx(id))).json()).data;
    expect(left).toHaveLength(0);
  });

  it("does not let brand-new visitors hide a post, but keeps the post reachable", async () => {
    process.env.COMMUNITY_AUTOHIDE_FLAGS = "2";
    const created = await reports.POST(req("/api/community/reports", { method: "POST", body: { ...REPORT, title: "Fresh flaggers cannot hide this" } }));
    const id = (await created.json()).data.id as string;
    for (let index = 0; index < 4; index += 1) {
      const response = await reportFlag.POST(req(`/api/community/reports/${id}/flag`, { method: "POST", body: { reason: "spam" } }), ctx(id));
      expect(response.status).toBe(200);
    }
    expect((await reportDetail.GET(req(`/api/community/reports/${id}`), ctx(id))).status).toBe(200);
  });

  it("switches the whole forum off with COMMUNITY_ENABLED=off, but still takes problem reports", async () => {
    process.env.COMMUNITY_ENABLED = "off";
    expect((await reports.GET(req("/api/community/reports"))).status).toBe(503);
    expect((await reports.POST(req("/api/community/reports", { method: "POST", body: { ...REPORT, title: "Posted while switched off" } }))).status).toBe(503);
    expect((await mapRoute.GET(req("/api/community/map"))).status).toBe(503);
    expect((await notices.GET(req("/api/community/notices"))).status).toBe(503);
    const cfg = (await (await config.GET(req("/api/community/config"))).json()).data;
    expect(cfg).toMatchObject({ available: false, photos: false });
    const problem = await problems.POST(req("/api/community/problems", { method: "POST", body: { kind: "illegal_content", message: "Please take down the post about my family." } }));
    expect(problem.status).toBe(201);
    delete process.env.COMMUNITY_ENABLED;
    expect((await reports.GET(req("/api/community/reports"))).status).toBe(200);
  });

  it("accepts problem reports even while posting is paused, and validates them", async () => {
    process.env.COMMUNITY_POSTING = "off";
    const ok = await problems.POST(req("/api/community/problems", { method: "POST", body: { kind: "about_me", message: "A post about me says something false.", postUrl: "https://nsm.example/community/abc", contact: "help@example.com" } }));
    expect(ok.status).toBe(201);
    const json = await ok.json();
    expect(json.data).toEqual({ received: true });
    expect(JSON.stringify(json)).not.toMatch(/help@example.com|hash/);
    const stored = await driver.query<{ kind: string; contact: string; reporter_hash: string }>("select kind, contact, reporter_hash from community_problem_reports order by created_at desc limit 1");
    expect(stored.rows[0]).toMatchObject({ kind: "about_me", contact: "help@example.com" });
    expect(stored.rows[0]?.reporter_hash).toMatch(/^[0-9a-f]{64}$/);

    const cases: [string, Record<string, unknown>][] = [
      ["a message that is too short", { kind: "bug", message: "short" }],
      ["an unknown kind", { kind: "spam", message: "Something is wrong with the page layout." }],
      ["a javascript link", { kind: "bug", message: "Something is wrong with the page layout.", postUrl: "javascript:alert(1)" }],
      ["an http link", { kind: "bug", message: "Something is wrong with the page layout.", postUrl: "http://insecure.example/x" }],
      ["a filled bot trap", { kind: "bug", message: "Something is wrong with the page layout.", website: "http://spam" }],
    ];
    for (const [label, body] of cases) {
      const res = await problems.POST(req("/api/community/problems", { method: "POST", body }));
      expect(res.status, label).toBe(400);
    }
    expect((await problems.POST(req("/api/community/problems", { method: "POST", origin: "https://evil.example", body: { kind: "bug", message: "Something is wrong with the page layout." } }))).status).toBe(403);
    const repeat = await problems.POST(req("/api/community/problems", { method: "POST", body: { kind: "about_me", message: "A post about me says something false.", postUrl: "https://nsm.example/community/abc", contact: "help@example.com" } }));
    expect(repeat.status).toBe(201); // a different browser, so not a duplicate
  });

  it("tells reviewers about a problem report without sending the message or contact details", async () => {
    process.env.COMMUNITY_ALERT_WEBHOOK_URL = "https://hooks.example/alert";
    const alertFetch = vi.fn(async () => new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", alertFetch);
    const res = await problems.POST(req("/api/community/problems", { method: "POST", body: { kind: "illegal_content", message: "Private photo of my child is posted here.", contact: "0803 123 4567" } }));
    expect(res.status).toBe(201);
    await vi.waitFor(() => expect(alertFetch).toHaveBeenCalledTimes(1));
    const body = String((alertFetch.mock.calls[0] as unknown as [URL, RequestInit])[1].body);
    expect(body).toContain("problem report");
    expect(body).toContain("Illegal or dangerous content");
    expect(body).not.toContain("0803");
    expect(body).not.toContain("Private photo");
  });

  it("serves local governments for a state and validates the state", async () => {
    const ok = await (await lgas.GET(req("/api/community/lgas?state=NG-RI"))).json();
    expect(ok.data).toContain("Port-Harcourt");
    expect((await lgas.GET(req("/api/community/lgas?state=NG-ZZ"))).status).toBe(400);
    expect((await lgas.GET(req("/api/community/lgas"))).status).toBe(400);
  });

  it("reports unavailable when no database is configured", async () => {
    setCommunityStoreForTests(null);
    const saved = { repo: process.env.NSM_REPOSITORY, url: process.env.DATABASE_URL };
    delete process.env.NSM_REPOSITORY;
    delete process.env.DATABASE_URL;
    try {
      const response = await reports.GET(req("/api/community/reports"));
      expect(response.status).toBe(503);
      expect((await response.json()).error.code).toBe("COMMUNITY_UNAVAILABLE");
    } finally {
      if (saved.repo !== undefined) process.env.NSM_REPOSITORY = saved.repo;
      if (saved.url !== undefined) process.env.DATABASE_URL = saved.url;
      setCommunityStoreForTests(new CommunityStore(driver));
    }
  });
});
