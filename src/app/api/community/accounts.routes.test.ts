// @vitest-environment node

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import sharp from "sharp";
import { loadMigrationBundles } from "../../../../scripts/db/load-migrations";
import { PgliteDriver } from "@/lib/data/postgres/pglite-driver";
import { applyMigrations } from "@/lib/data/postgres/migrations";
import { seedRegistry } from "@/lib/data/postgres/seed";
import { CommunityStore } from "@/lib/data/postgres/community";
import { setCommunityStoreForTests } from "@/lib/community/api";
import { resetMemoryRateLimit } from "@/lib/api/rate-limit";
import * as signup from "@/app/api/community/account/signup/route";
import * as login from "@/app/api/community/account/login/route";
import * as logout from "@/app/api/community/account/logout/route";
import * as password from "@/app/api/community/account/password/route";
import * as account from "@/app/api/community/account/route";
import * as push from "@/app/api/community/push/route";
import * as config from "@/app/api/community/config/route";
import * as reports from "@/app/api/community/reports/route";
import * as comments from "@/app/api/community/reports/[id]/comments/route";
import * as photos from "@/app/api/community/reports/[id]/photos/route";
import * as media from "@/app/api/community/media/[id]/route";

const ORIGIN = "http://localhost";
let ip = 0;

class Jar {
  private cookies = new Map<string, string>();
  absorb(response: Response) {
    for (const header of response.headers.getSetCookie()) {
      const [pair] = header.split(";");
      const [name, ...rest] = (pair ?? "").split("=");
      const value = rest.join("=");
      if (!name) continue;
      if (value === "" || /max-age=0/i.test(header)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return response;
  }
  header() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }
  has(name: string) {
    return this.cookies.has(name);
  }
}

function req(path: string, init: { method?: string; body?: unknown; jar?: Jar; origin?: string | null; ip?: string } = {}) {
  const headers: Record<string, string> = { host: "localhost", "x-forwarded-for": init.ip ?? `10.2.0.${++ip}` };
  if (init.origin !== null) headers.origin = init.origin ?? ORIGIN;
  if (init.jar?.header()) headers.cookie = init.jar.header();
  if (init.body !== undefined) headers["content-type"] = "application/json";
  return new NextRequest(`${ORIGIN}${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const PW = "river-stone-lamp-42";
const REPORT = {
  title: "Account test report headline",
  body: "A report used to test accounts, identity carrying and notices in the API.",
  category: "other",
  stateId: "NG-LA",
};

async function post(handler: { POST: (r: NextRequest, c?: never) => Promise<Response> }, path: string, body: unknown, jar: Jar, extra: { ip?: string } = {}) {
  return jar.absorb(await handler.POST(req(path, { method: "POST", body, jar, ip: extra.ip })));
}

describe.sequential("community accounts, device notifications and screening over the API", () => {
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
    for (const key of ["COMMUNITY_PHOTOS", "COMMUNITY_PUSH_PUBLIC_KEY", "COMMUNITY_PUSH_PRIVATE_KEY", "COMMUNITY_PUSH_SUBJECT"]) delete process.env[key];
  });

  it("signs up, signs in with an httpOnly cookie, and carries earlier anonymous posts onto the account", async () => {
    const jar = new Jar();
    const created = await post(reports, "/api/community/reports", REPORT, jar);
    expect(created.status).toBe(201);
    const reportId = (await created.clone().json()).data.id as string;
    expect(jar.has("nsm_cid")).toBe(true);

    const res = await post(signup, "/api/community/account/signup", { username: "Ngozi_A", password: PW }, jar);
    expect(res.status).toBe(201);
    expect(res.headers.get("set-cookie")).toMatch(/nsm_sid=[^;]+;.*HttpOnly/i);
    expect(JSON.stringify(await res.json())).not.toMatch(/nsm_sid|token|password/i);
    expect(jar.has("nsm_sid")).toBe(true);

    const me = await (await account.GET(req("/api/community/account", { jar }))).json();
    expect(me.data.account).toEqual({ username: "ngozi_a" });

    // The report posted before signing up is now this account's.
    const list = await (await reports.GET(req("/api/community/reports", { jar }))).json();
    expect(list.data.find((r: { id: string }) => r.id === reportId).isMine).toBe(true);
    // A completely fresh browser does not own it.
    const fresh = await (await reports.GET(req("/api/community/reports", { jar: new Jar() }))).json();
    expect(fresh.data.find((r: { id: string }) => r.id === reportId).isMine).toBe(false);
  });

  it("recognises the same person on another device, and defaults the display name to the username", async () => {
    const phone = new Jar();
    const res = await post(login, "/api/community/account/login", { username: "NGOZI_A", password: PW }, phone);
    expect(res.status).toBe(200);
    const list = await (await reports.GET(req("/api/community/reports", { jar: phone }))).json();
    expect(list.data.some((r: { isMine: boolean }) => r.isMine)).toBe(true);

    const second = await post(reports, "/api/community/reports", { ...REPORT, title: "Posted from the phone" }, phone);
    expect((await second.json()).data.authorName).toBe("ngozi_a");
    const named = await post(reports, "/api/community/reports", { ...REPORT, title: "Posted with another name", authorName: "Ada" }, phone);
    expect((await named.json()).data.authorName).toBe("Ada");
  });

  it("rejects bad sign-ups: taken name, weak password, password with username, cross-site", async () => {
    const jar = new Jar();
    expect((await post(signup, "/api/community/account/signup", { username: "ngozi_a", password: "another-long-pass-9" }, jar)).status).toBe(409);
    expect((await post(signup, "/api/community/account/signup", { username: "someone", password: "short" }, jar)).status).toBe(400);
    expect((await post(signup, "/api/community/account/signup", { username: "someone", password: "someone-is-cool-77" }, jar)).status).toBe(400);
    expect((await post(signup, "/api/community/account/signup", { username: "a!", password: PW }, jar)).status).toBe(400);
    const cross = await signup.POST(req("/api/community/account/signup", { method: "POST", body: { username: "xsite", password: PW }, origin: "https://evil.example" }));
    expect(cross.status).toBe(403);
    expect((await signup.POST(req("/api/community/account/signup", { method: "POST", body: { username: "noorigin", password: PW }, origin: null }))).status).toBe(403);
  });

  it("gives the same answer for a wrong password and an unknown user, then locks after repeated failures", async () => {
    const jar = new Jar();
    const wrong = await post(login, "/api/community/account/login", { username: "ngozi_a", password: "not-the-password" }, jar, { ip: "10.9.0.1" });
    const unknown = await post(login, "/api/community/account/login", { username: "no_such_user", password: "not-the-password" }, jar, { ip: "10.9.0.1" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect((await wrong.json()).error.message).toBe((await unknown.json()).error.message);
    for (let n = 0; n < 7; n += 1) await post(login, "/api/community/account/login", { username: "ngozi_a", password: "still-wrong" }, jar, { ip: "10.9.0.1" });
    const locked = await post(login, "/api/community/account/login", { username: "ngozi_a", password: PW }, jar, { ip: "10.9.0.1" });
    expect(locked.status).toBe(429);
    expect((await locked.json()).error.code).toBe("ACCOUNT_LOCKED");
    await driver.query("update community_accounts set locked_until = null, failed_attempts = 0 where username = 'ngozi_a'");
    expect((await post(login, "/api/community/account/login", { username: "ngozi_a", password: PW }, jar, { ip: "10.9.0.1" })).status).toBe(200);
  });

  it("changes the password, signs out other devices, and refuses a wrong current password", async () => {
    const laptop = new Jar();
    const tablet = new Jar();
    await post(login, "/api/community/account/login", { username: "ngozi_a", password: PW }, laptop);
    await post(login, "/api/community/account/login", { username: "ngozi_a", password: PW }, tablet);
    const bad = await post(password, "/api/community/account/password", { current: "nope-nope-nope-1", next: "a-brand-new-pass-55" }, laptop);
    expect(bad.status).toBe(401);
    const ok = await post(password, "/api/community/account/password", { current: PW, next: "a-brand-new-pass-55" }, laptop);
    expect(ok.status).toBe(200);
    expect((await (await account.GET(req("/api/community/account", { jar: laptop }))).json()).data.account).not.toBeNull();
    expect((await (await account.GET(req("/api/community/account", { jar: tablet }))).json()).data.account).toBeNull();
    expect((await post(login, "/api/community/account/login", { username: "ngozi_a", password: PW }, new Jar())).status).toBe(401);
    expect((await post(login, "/api/community/account/login", { username: "ngozi_a", password: "a-brand-new-pass-55" }, new Jar())).status).toBe(200);
    // Not signed in: no password change.
    expect((await post(password, "/api/community/account/password", { current: PW, next: "yet-another-pass-66" }, new Jar())).status).toBe(401);
  });

  it("signs out, and deleting an account needs the password", async () => {
    const jar = new Jar();
    await post(login, "/api/community/account/login", { username: "ngozi_a", password: "a-brand-new-pass-55" }, jar);
    const out = await post(logout, "/api/community/account/logout", {}, jar);
    expect(out.status).toBe(200);
    expect(jar.has("nsm_sid")).toBe(false);
    expect((await (await account.GET(req("/api/community/account", { jar }))).json()).data.account).toBeNull();

    await post(login, "/api/community/account/login", { username: "ngozi_a", password: "a-brand-new-pass-55" }, jar);
    const wrong = jar.absorb(await account.DELETE(req("/api/community/account", { method: "DELETE", body: { password: "wrong-password-1" }, jar })));
    expect(wrong.status).toBe(401);
    const gone = jar.absorb(await account.DELETE(req("/api/community/account", { method: "DELETE", body: { password: "a-brand-new-pass-55" }, jar })));
    expect(gone.status).toBe(200);
    expect(jar.has("nsm_sid")).toBe(false);
    expect((await post(login, "/api/community/account/login", { username: "ngozi_a", password: "a-brand-new-pass-55" }, new Jar())).status).toBe(401);
  });

  it("holds scam-looking reports and comments for review instead of publishing them", async () => {
    const jar = new Jar();
    const held = await post(reports, "/api/community/reports", { ...REPORT, title: "Double your money today", body: "Send me money and I will double your money with guaranteed profit for all." }, jar);
    expect(held.status).toBe(201);
    const heldJson = await held.json();
    expect(heldJson.data.status).toBe("hidden");
    const list = await (await reports.GET(req("/api/community/reports"))).json();
    expect(list.data.some((r: { id: string }) => r.id === heldJson.data.id)).toBe(false);

    const normal = await post(reports, "/api/community/reports", { ...REPORT, title: "A perfectly ordinary report" }, jar);
    const id = (await normal.json()).data.id as string;
    const comment = await comments.POST(
      req(`/api/community/reports/${id}/comments`, { method: "POST", jar, body: { body: "whatsapp me for forex signals now", stance: "info" } }),
      ctx(id),
    );
    expect(comment.status).toBe(201);
    expect((await comment.json()).data.status).toBe("hidden");
    expect((await (await comments.GET(req(`/api/community/reports/${id}/comments`), ctx(id))).json()).data).toHaveLength(0);
  });

  it("filters by local government through the API and rejects unknown ones", async () => {
    const jar = new Jar();
    await post(reports, "/api/community/reports", { ...REPORT, title: "Ikeja LGA report headline", stateId: "NG-LA", lga: "Ikeja" }, jar);
    const ok = await (await reports.GET(req("/api/community/reports?state=NG-LA&lga=ikeja"))).json();
    expect(ok.data.length).toBeGreaterThan(0);
    expect(ok.data.every((r: { lga: string }) => r.lga === "Ikeja")).toBe(true);
    expect((await reports.GET(req("/api/community/reports?state=NG-LA&lga=Nowhere"))).status).toBe(400);
    expect((await reports.GET(req("/api/community/reports?lga=Ikeja"))).status).toBe(400);
  });

  it("keeps device notifications off without keys, and manages devices when they are set", async () => {
    const jar = new Jar();
    const sub = { endpoint: "https://push.example.com/send/route-test", keys: { p256dh: "p".repeat(30), auth: "a".repeat(12) } };
    expect((await post(push, "/api/community/push", sub, jar)).status).toBe(404);
    expect((await (await config.GET(req("/api/community/config"))).json()).data.push).toEqual({ enabled: false, publicKey: null });

    process.env.COMMUNITY_PUSH_PUBLIC_KEY = "B".padEnd(60, "k");
    process.env.COMMUNITY_PUSH_PRIVATE_KEY = "privatekeyprivatekeyprivatekey1";
    process.env.COMMUNITY_PUSH_SUBJECT = "mailto:ops@example.com";
    const cfg = (await (await config.GET(req("/api/community/config"))).json()).data;
    expect(cfg.push.enabled).toBe(true);
    expect(cfg.push.publicKey).toBe("B".padEnd(60, "k"));
    expect(JSON.stringify(cfg)).not.toContain("privatekey");

    expect((await post(push, "/api/community/push", sub, jar)).status).toBe(201);
    expect((await post(push, "/api/community/push", { ...sub, endpoint: "http://insecure.example/x" }, jar)).status).toBe(400);
    expect((await post(push, "/api/community/push", { endpoint: sub.endpoint, keys: { p256dh: "x", auth: "y" } }, jar)).status).toBe(400);
    const stored = await driver.query<{ n: number }>("select count(*)::int as n from community_push_subscriptions where endpoint = $1", [sub.endpoint]);
    expect(stored.rows[0]?.n).toBe(1);
    // Another person cannot switch this device off.
    await push.DELETE(req("/api/community/push", { method: "DELETE", body: { endpoint: sub.endpoint }, jar: new Jar() }));
    expect((await driver.query<{ n: number }>("select count(*)::int as n from community_push_subscriptions")).rows[0]?.n).toBeGreaterThan(0);
    const off = await push.DELETE(req("/api/community/push", { method: "DELETE", body: { endpoint: sub.endpoint }, jar }));
    expect(off.status).toBe(200);
    expect((await driver.query<{ n: number }>("select count(*)::int as n from community_push_subscriptions where endpoint = $1", [sub.endpoint])).rows[0]?.n).toBe(0);
  });

  it("in photo-review mode keeps a new photo private to its author until a reviewer approves it", async () => {
    process.env.COMMUNITY_PHOTOS = "review";
    const cfg = (await (await config.GET(req("/api/community/config"))).json()).data;
    expect(cfg).toMatchObject({ photos: true, photosReview: true });

    const author = new Jar();
    const created = await post(reports, "/api/community/reports", { ...REPORT, title: "Review mode photo report" }, author);
    const id = (await created.json()).data.id as string;
    const bytes = await sharp({ create: { width: 300, height: 200, channels: 3, background: { r: 5, g: 90, b: 160 } } }).jpeg().toBuffer();
    const form = new FormData();
    form.set("photo", new File([new Uint8Array(bytes)], "p.jpg", { type: "image/jpeg" }));
    const upload = await photos.POST(
      new NextRequest(`${ORIGIN}/api/community/reports/${id}/photos`, {
        method: "POST",
        headers: { host: "localhost", origin: ORIGIN, cookie: author.header(), "x-forwarded-for": `10.3.0.${++ip}` },
        body: form,
      }),
      ctx(id),
    );
    expect(upload.status).toBe(201);
    const photo = (await upload.json()).data as { id: string; pending: boolean };
    expect(photo.pending).toBe(true);

    expect((await media.GET(req(`/api/community/media/${photo.id}`), ctx(photo.id))).status).toBe(404);
    expect((await media.GET(req(`/api/community/media/${photo.id}`, { jar: author }), ctx(photo.id))).status).toBe(200);
    const stranger = (await (await (await import("@/app/api/community/reports/[id]/route")).GET(req(`/api/community/reports/${id}`), ctx(id))).json()).data;
    expect(stranger.photos).toEqual([]);
    const own = (await (await (await import("@/app/api/community/reports/[id]/route")).GET(req(`/api/community/reports/${id}`, { jar: author }), ctx(id))).json()).data;
    expect(own.photos).toMatchObject([{ id: photo.id, pending: true }]);

    await new CommunityStore(driver).moderate("photo", photo.id, "restore", "duty.editor", null);
    expect((await media.GET(req(`/api/community/media/${photo.id}`), ctx(photo.id))).status).toBe(200);
  });
});
