// @vitest-environment node

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadMigrationBundles } from "../../../../scripts/db/load-migrations";
import { PgliteDriver } from "@/lib/data/postgres/pglite-driver";
import { applyMigrations } from "@/lib/data/postgres/migrations";
import { seedRegistry } from "@/lib/data/postgres/seed";
import { CommunityStore } from "@/lib/data/postgres/community";
import { CommunityAccountStore } from "@/lib/data/postgres/community-accounts";
import { createCommentSchema, createReportSchema } from "@/lib/community/rules";
import { hashVisitor } from "@/lib/community/identity";
import { accountIdentityHash, hashSessionToken, newSessionToken } from "@/lib/community/password";

const browser = hashVisitor("00000000-0000-4000-8000-0000000000c1");
const stranger = hashVisitor("00000000-0000-4000-8000-0000000000c2");
const mkReport = (title: string, body: string) =>
  createReportSchema.parse({ title, body, category: "other", stateId: "NG-LA" });

describe.sequential("community accounts store", () => {
  let driver: PgliteDriver;
  let store: CommunityStore;
  let accounts: CommunityAccountStore;

  beforeAll(async () => {
    driver = await PgliteDriver.create();
    await applyMigrations(driver, loadMigrationBundles());
    await driver.transaction(async (tx) => {
      await seedRegistry(tx);
    });
    store = new CommunityStore(driver);
    accounts = new CommunityAccountStore(driver);
  }, 120_000);
  afterAll(async () => driver.close());

  it("creates accounts with unique usernames", async () => {
    const first = await accounts.createAccount("ada_99", "scrypt$16384$8$1$aa$" + "b".repeat(40));
    expect(first).not.toBeNull();
    expect(await accounts.createAccount("ada_99", "scrypt$16384$8$1$aa$" + "b".repeat(40))).toBeNull();
    expect((await accounts.findByUsername("ada_99"))?.id).toBe(first?.id);
    expect(await accounts.findByUsername("nobody")).toBeNull();
    await expect(accounts.createAccount("Bad Name", "x".repeat(50))).rejects.toThrow();
  });

  it("tracks sessions by hashed token, expires them, and signs out other devices", async () => {
    const account = (await accounts.findByUsername("ada_99"))!;
    const one = newSessionToken();
    const two = newSessionToken();
    await accounts.createSession(account.id, one.tokenHash, 30);
    await accounts.createSession(account.id, two.tokenHash, 30);
    expect(await accounts.getSession(one.tokenHash)).toEqual({ accountId: account.id, username: "ada_99" });
    expect(await accounts.getSession(hashSessionToken("not-a-real-token"))).toBeNull();
    const stored = await driver.query<{ token_hash: string }>("select token_hash from community_sessions");
    expect(stored.rows.every((row) => row.token_hash !== one.token)).toBe(true);

    await accounts.deleteOtherSessions(account.id, one.tokenHash);
    expect(await accounts.getSession(one.tokenHash)).not.toBeNull();
    expect(await accounts.getSession(two.tokenHash)).toBeNull();

    await driver.query("update community_sessions set expires_at = now() - interval '1 minute' where token_hash = $1", [one.tokenHash]);
    expect(await accounts.getSession(one.tokenHash)).toBeNull();
    await accounts.deleteSession(one.tokenHash);
  });

  it("locks an account after repeated failures and unlocks on success", async () => {
    const account = (await accounts.findByUsername("ada_99"))!;
    for (let n = 0; n < 3; n += 1) await accounts.recordFailure(account.id, 3, 15);
    const locked = (await accounts.findByUsername("ada_99"))!;
    expect(locked.failedAttempts).toBe(3);
    expect(locked.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
    await accounts.recordSuccess(account.id);
    const open = (await accounts.findByUsername("ada_99"))!;
    expect(open).toMatchObject({ failedAttempts: 0, lockedUntil: null });
  });

  it("moves a browser's posts, votes, notices and devices onto the account, keeping the account's own votes", async () => {
    const account = (await accounts.findByUsername("ada_99"))!;
    const identity = accountIdentityHash(account.id);

    const mine = await store.createReport(mkReport("Browser report title", "A report written while still browsing anonymously on this device."), browser);
    const theirs = await store.createReport(mkReport("Someone else report", "A report written by somebody else, voted on by both identities."), stranger);
    if (!mine.ok || !theirs.ok) throw new Error("setup failed");
    await store.vote("report", theirs.data.id, -1, browser);
    await store.vote("report", theirs.data.id, 1, identity); // the account already liked it
    const other = await store.vote("report", mine.data.id, 1, stranger);
    expect(other.ok).toBe(true);
    await store.createComment(mine.data.id, createCommentSchema.parse({ body: "A comment from a stranger", stance: "support" }), stranger);
    await accounts.addPushSubscription(browser, { endpoint: "https://push.example.com/send/adopt", p256dh: "p".repeat(30), auth: "a".repeat(12) });
    expect((await store.listNotices(browser)).items.length).toBeGreaterThan(0);

    await accounts.adoptIdentity(browser, identity);

    expect((await store.getReport(mine.data.id, identity))?.isMine).toBe(true);
    expect((await store.getReport(mine.data.id, browser))?.isMine).toBe(false);
    expect((await store.listNotices(identity)).items.length).toBeGreaterThan(0);
    expect((await store.listNotices(browser)).items).toHaveLength(0);
    expect(await accounts.listPushSubscriptions(identity)).toHaveLength(1);
    const kept = await store.getReport(theirs.data.id, identity);
    expect(kept?.myVote).toBe(1);
    expect(kept).toMatchObject({ upvotes: 1, downvotes: 0 });
    // Adopting again, or onto itself, changes nothing.
    await accounts.adoptIdentity(browser, identity);
    await accounts.adoptIdentity(identity, identity);
  });

  it("changes the password and deletes the account with its notices, devices and sessions", async () => {
    const account = (await accounts.findByUsername("ada_99"))!;
    const identity = accountIdentityHash(account.id);
    await accounts.changePassword(account.id, "scrypt$16384$8$1$cc$" + "d".repeat(40));
    expect((await accounts.findById(account.id))?.passwordHash).toContain("$cc$");
    const session = newSessionToken();
    await accounts.createSession(account.id, session.tokenHash, 30);

    await accounts.deleteAccount(account.id, identity);
    expect(await accounts.findById(account.id)).toBeNull();
    expect(await accounts.getSession(session.tokenHash)).toBeNull();
    expect(await accounts.listPushSubscriptions(identity)).toHaveLength(0);
    expect((await store.listNotices(identity)).items).toHaveLength(0);
    // Posts stay, but nothing links them to a person any more, and the username is no longer shown.
    const posts = await driver.query<{ n: number; names: string[] }>(
      "select count(*)::int as n, array_agg(distinct author_name) as names from community_reports where author_hash = $1",
      [identity],
    );
    expect(posts.rows[0]?.n).toBeGreaterThan(0);
    expect(posts.rows[0]?.names).toEqual(["Anonymous"]);
  });
});
