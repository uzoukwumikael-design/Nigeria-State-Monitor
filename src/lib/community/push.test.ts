// @vitest-environment node

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { loadMigrationBundles } from "../../../scripts/db/load-migrations";
import { PgliteDriver } from "@/lib/data/postgres/pglite-driver";
import { applyMigrations } from "@/lib/data/postgres/migrations";
import { CommunityStore } from "@/lib/data/postgres/community";
import { CommunityAccountStore } from "@/lib/data/postgres/community-accounts";
import { deliverPush, pushConfig } from "@/lib/community/push";
import { hashVisitor } from "@/lib/community/identity";
import { createECDH, randomBytes } from "node:crypto";

const env = {
  COMMUNITY_PUSH_PUBLIC_KEY: "BPublicKeyPublicKeyPublicKeyPublicKeyPublicKeyPublicKeyPublicKeyPublicKeyPublicKeyPublicKey1",
  COMMUNITY_PUSH_PRIVATE_KEY: "privatekeyprivatekeyprivatekeyprivate1",
  COMMUNITY_PUSH_SUBJECT: "mailto:ops@example.com",
};
const person = hashVisitor("00000000-0000-4000-8000-0000000000a1");
const other = hashVisitor("00000000-0000-4000-8000-0000000000a2");
const sub = (n: number) => ({
  endpoint: `https://push.example.com/send/${n}`,
  p256dh: "p256dh-key-p256dh-key-p256dh-key-0000",
  auth: "auth-secret-1234",
});

describe("device notifications", () => {
  let driver: PgliteDriver;
  let store: CommunityStore;
  let accounts: CommunityAccountStore;

  beforeAll(async () => {
    driver = await PgliteDriver.create();
    await applyMigrations(driver, loadMigrationBundles());
    store = new CommunityStore(driver);
    accounts = new CommunityAccountStore(driver);
  }, 120_000);
  afterAll(async () => driver.close());

  it("is off unless all three keys are set and the subject is valid", () => {
    expect(pushConfig({})).toBeNull();
    expect(pushConfig({ ...env, COMMUNITY_PUSH_PRIVATE_KEY: "" })).toBeNull();
    expect(pushConfig({ ...env, COMMUNITY_PUSH_SUBJECT: "ops@example.com" })).toBeNull();
    expect(pushConfig(env)).toMatchObject({ subject: "mailto:ops@example.com" });
  });

  it("sends to every device of the recipient only, with a short payload", async () => {
    await accounts.addPushSubscription(person, sub(1));
    await accounts.addPushSubscription(person, sub(2));
    await accounts.addPushSubscription(other, sub(3));
    const sender = vi.fn(async () => ({ statusCode: 201 }) as never);
    const sent = await deliverPush(
      store,
      [{ recipientHash: person, title: "New comment on your report", body: "Ada supports it: Flooded road", url: "/community/abc" }],
      { env, sender: sender as never },
    );
    expect(sent).toBe(2);
    const endpoints = sender.mock.calls.map((call) => (call as unknown as [{ endpoint: string }])[0].endpoint).sort();
    expect(endpoints).toEqual([sub(1).endpoint, sub(2).endpoint]);
    const payload = JSON.parse(String((sender.mock.calls[0] as unknown as [unknown, string])[1]));
    expect(payload).toEqual({ title: "New comment on your report", body: "Ada supports it: Flooded road", url: "/community/abc" });
  });

  it("does nothing without keys, and removes devices the push service says are gone", async () => {
    const sender = vi.fn(async () => ({ statusCode: 201 }) as never);
    expect(await deliverPush(store, [{ recipientHash: person, title: "t", body: "b", url: "/" }], { env: {}, sender: sender as never })).toBe(0);
    expect(sender).not.toHaveBeenCalled();

    const gone = vi.fn(async () => {
      throw Object.assign(new Error("gone"), { statusCode: 410 });
    });
    await deliverPush(store, [{ recipientHash: person, title: "t", body: "b", url: "/" }], { env, sender: gone as never });
    expect(await accounts.listPushSubscriptions(person)).toHaveLength(0);
    expect(await accounts.listPushSubscriptions(other)).toHaveLength(1);
  });

  it("keeps a device after a temporary failure, and never throws", async () => {
    const flaky = vi.fn(async () => {
      throw Object.assign(new Error("timeout"), { statusCode: 503 });
    });
    const sent = await deliverPush(store, [{ recipientHash: other, title: "t", body: "b", url: "/" }], { env, sender: flaky as never });
    expect(sent).toBe(0);
    expect(await accounts.listPushSubscriptions(other)).toHaveLength(1);
    const row = await driver.query<{ failed_at: unknown }>("select failed_at from community_push_subscriptions where endpoint = $1", [sub(3).endpoint]);
    expect(row.rows[0]?.failed_at).not.toBeNull();
  });

  it("keeps only the newest five devices per person and lets people switch one off", async () => {
    const heavy = hashVisitor("00000000-0000-4000-8000-0000000000a3");
    for (let n = 10; n < 17; n += 1) {
      await accounts.addPushSubscription(heavy, sub(n));
      await driver.query("update community_push_subscriptions set created_at = now() + make_interval(secs => $2) where endpoint = $1", [sub(n).endpoint, n]);
    }
    const kept = (await accounts.listPushSubscriptions(heavy)).map((item) => item.endpoint);
    expect(kept).toHaveLength(5);
    expect(await accounts.removeOwnPushSubscription(other, sub(16).endpoint)).toBe(false);
    expect(await accounts.removeOwnPushSubscription(heavy, kept[0]!)).toBe(true);
  });

  it("works with the real web-push library: named export, VAPID keys it generates, and a failing device is survived", async () => {
    const webpush = await import("web-push");
    expect(typeof webpush.sendNotification).toBe("function");
    const keys = webpush.generateVAPIDKeys();
    const realEnv = {
      COMMUNITY_PUSH_PUBLIC_KEY: keys.publicKey,
      COMMUNITY_PUSH_PRIVATE_KEY: keys.privateKey,
      COMMUNITY_PUSH_SUBJECT: "mailto:ops@example.com",
    };
    expect(pushConfig(realEnv)).not.toBeNull();

    const device = hashVisitor("00000000-0000-4000-8000-0000000000a9");
    const ecdh = createECDH("prime256v1");
    ecdh.generateKeys();
    await accounts.addPushSubscription(device, {
      endpoint: "https://127.0.0.1:9/unreachable-push-service",
      p256dh: ecdh.getPublicKey().toString("base64url"),
      auth: randomBytes(16).toString("base64url"),
    });
    // No stand-in sender: this goes through the real library, which cannot reach the address.
    const sent = await deliverPush(store, [{ recipientHash: device, title: "t", body: "b", url: "/community" }], { env: realEnv });
    expect(sent).toBe(0);
    const row = await driver.query<{ failed_at: unknown }>("select failed_at from community_push_subscriptions where recipient_hash = $1", [device]);
    expect(row.rows[0]?.failed_at).not.toBeNull();
  });
});
