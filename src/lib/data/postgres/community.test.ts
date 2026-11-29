// @vitest-environment node

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadMigrationBundles } from "../../../../scripts/db/load-migrations";
import { PgliteDriver } from "@/lib/data/postgres/pglite-driver";
import { applyMigrations, rollbackMigrations } from "@/lib/data/postgres/migrations";
import { seedRegistry } from "@/lib/data/postgres/seed";
import { CommunityStore } from "@/lib/data/postgres/community";
import { createCommentSchema, createProblemSchema, createReportSchema, type CreateReportInput } from "@/lib/community/rules";
import { hashVisitor } from "@/lib/community/identity";
import { canonicalLgaName } from "@/lib/geo/lga";

const alice = hashVisitor("00000000-0000-4000-8000-000000000001");
const bob = hashVisitor("00000000-0000-4000-8000-000000000002");
const carol = hashVisitor("00000000-0000-4000-8000-000000000003");
const dana = hashVisitor("00000000-0000-4000-8000-0000000000d1");
const ezra = hashVisitor("00000000-0000-4000-8000-0000000000e2");

function report(overrides: Record<string, unknown> = {}): CreateReportInput {
  return createReportSchema.parse({
    title: "Flooded road near the market",
    body: "The main road beside the market has been under water since the morning rain.",
    category: "infrastructure",
    stateId: "NG-RI",
    lga: "Port Harcourt",
    place: "Mile 3",
    ...overrides,
  });
}

describe.sequential("Community reports store (PGlite/PostGIS)", () => {
  let driver: PgliteDriver;
  let store: CommunityStore;
  const bundles = loadMigrationBundles();

  beforeAll(async () => {
    driver = await PgliteDriver.create();
    await applyMigrations(driver, bundles);
    await driver.transaction(async (tx) => {
      await seedRegistry(tx);
    });
    store = new CommunityStore(driver);
  }, 120_000);

  afterAll(async () => {
    await driver.close();
  });

  it("creates a report with canonical location and no author identifiers", async () => {
    const created = await store.createReport(report(), alice);
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.data.stateName).toBe("Rivers");
    expect(created.data.lga).toBe("Port-Harcourt"); // gazetteer spelling, accepted from "Port Harcourt"
    expect(created.data.isMine).toBe(true);
    expect(created.data.score).toBe(0);
    expect(JSON.stringify(created.data)).not.toContain(alice);
  });

  it("rejects an exact duplicate from the same visitor", async () => {
    const again = await store.createReport(report(), alice);
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.code).toBe("duplicate");
  });

  it("lists, filters by state and category, and searches text", async () => {
    await store.createReport(
      report({ title: "Fuel queues stretch for hours", body: "Long fuel queues at three stations in town today.", category: "economy", stateId: "NG-LA", lga: "Ikeja", place: "Ikeja" }),
      bob,
    );
    const all = await store.listReports({ sort: "new", limit: 20, offset: 0 }, bob);
    expect(all.total).toBe(2);
    expect(all.items[0]?.title).toContain("Fuel");
    const rivers = await store.listReports({ sort: "new", limit: 20, offset: 0, state: "NG-RI" }, null);
    expect(rivers.items.map((item) => item.stateId)).toEqual(["NG-RI"]);
    const economy = await store.listReports({ sort: "new", limit: 20, offset: 0, category: "economy" }, null);
    expect(economy.total).toBe(1);
    const found = await store.listReports({ sort: "new", limit: 20, offset: 0, q: "market" }, null);
    expect(found.total).toBe(1);
    const percent = await store.listReports({ sort: "new", limit: 20, offset: 0, q: "%" }, null);
    expect(percent.total).toBe(0);
    const paged = await store.listReports({ sort: "new", limit: 1, offset: 1 }, null);
    expect(paged.items).toHaveLength(1);
    expect(paged.total).toBe(2);
  });

  it("supports up/down/switch/clear voting with one vote per visitor", async () => {
    const list = await store.listReports({ sort: "new", limit: 20, offset: 0, state: "NG-RI" }, null);
    const id = list.items[0]!.id;
    const up = await store.vote("report", id, 1, bob);
    expect(up).toMatchObject({ ok: true, data: { upvotes: 1, downvotes: 0, score: 1, myVote: 1 } });
    await store.vote("report", id, 1, bob);
    const second = await store.vote("report", id, -1, carol);
    expect(second.ok && second.data.score).toBe(0);
    const switched = await store.vote("report", id, -1, bob);
    expect(switched.ok && switched.data).toMatchObject({ upvotes: 0, downvotes: 2, score: -2 });
    const cleared = await store.vote("report", id, 0, bob);
    expect(cleared.ok && cleared.data).toMatchObject({ upvotes: 0, downvotes: 1, myVote: 0 });
    const mine = await store.getReport(id, carol);
    expect(mine?.myVote).toBe(-1);
    const other = await store.getReport(id, bob);
    expect(other?.myVote).toBe(0);
  });

  it("sorts by top score and by most discussed", async () => {
    const list = await store.listReports({ sort: "new", limit: 20, offset: 0 }, null);
    const fuel = list.items.find((item) => item.category === "economy")!;
    await store.vote("report", fuel.id, 1, alice);
    await store.vote("report", fuel.id, 1, carol);
    const top = await store.listReports({ sort: "top", limit: 20, offset: 0 }, null);
    expect(top.items[0]?.id).toBe(fuel.id);
    const comment = await store.createComment(
      list.items.find((item) => item.category === "infrastructure")!.id,
      createCommentSchema.parse({ body: "I passed there too, it is bad.", stance: "support" }),
      carol,
    );
    expect(comment.ok).toBe(true);
    const discussed = await store.listReports({ sort: "discussed", limit: 20, offset: 0 }, null);
    expect(discussed.items[0]?.commentCount).toBe(1);
    expect(discussed.items[0]?.supportCount).toBe(1);
  });

  it("adds comments with stances, counts them, and votes on comments", async () => {
    const target = (await store.listReports({ sort: "new", limit: 20, offset: 0, state: "NG-RI" }, null)).items[0]!;
    await store.createComment(target.id, createCommentSchema.parse({ body: "This is not true, the road is dry.", stance: "dispute" }), bob);
    await store.createComment(target.id, createCommentSchema.parse({ body: "Water level is up to knee height.", stance: "info" }), alice);
    const detail = await store.getReport(target.id, alice);
    expect(detail).toMatchObject({ commentCount: 3, supportCount: 1, disputeCount: 1, infoCount: 1 });
    const comments = await store.listComments(target.id, alice, "oldest");
    expect(comments).toHaveLength(3);
    const first = comments![0]!;
    const voted = await store.vote("comment", first.id, 1, alice);
    expect(voted.ok && voted.data.score).toBe(1);
    const top = await store.listComments(target.id, alice, "top");
    expect(top![0]?.id).toBe(first.id);
    expect(top![0]?.myVote).toBe(1);
    const dup = await store.createComment(target.id, createCommentSchema.parse({ body: "This is not true, the road is dry.", stance: "dispute" }), bob);
    expect(dup.ok).toBe(false);
  });

  it("returns not_found for votes, flags and comments on missing items", async () => {
    const missing = "11111111-1111-4111-8111-111111111111";
    const vote = await store.vote("report", missing, 1, alice);
    expect(vote.ok).toBe(false);
    const flag = await store.flag("comment", missing, "spam", alice, 3);
    expect(flag.ok).toBe(false);
    expect(await store.listComments(missing, null)).toBeNull();
    const comment = await store.createComment(missing, createCommentSchema.parse({ body: "hello there", stance: "info" }), alice);
    expect(comment.ok).toBe(false);
  });

  it("auto-hides after enough distinct flags and queues it for review", async () => {
    const created = await store.createReport(
      report({ title: "Suspicious advertisement post", body: "A very doubtful post about something dull and unverified today." }),
      carol,
    );
    if (!created.ok) throw new Error("setup failed");
    const id = created.data.id;
    const a = await store.flag("report", id, "spam", alice, 3);
    await store.flag("report", id, "spam", alice, 3);
    const b = await store.flag("report", id, "false_info", bob, 3);
    expect(a.ok && a.data.hidden).toBe(false);
    expect(b.ok && b.data.hidden).toBe(false);
    const third = await store.flag("report", id, "spam", hashVisitor("00000000-0000-4000-8000-000000000004"), 3);
    expect(third.ok && third.data.hidden).toBe(true);
    expect(await store.getReport(id, null)).toBeNull();
    const queue = await store.moderationQueue();
    const item = queue.find((entry) => entry.id === id);
    expect(item).toMatchObject({ targetType: "report", status: "hidden", flagCount: 3 });
    expect(item?.flagReasons.sort()).toEqual(["false_info", "spam"]);
  });

  it("lets a reviewer restore an item without it re-hiding, or remove it", async () => {
    const queue = await store.moderationQueue();
    const hidden = queue.find((entry) => entry.status === "hidden")!;
    const restored = await store.moderate("report", hidden.id, "restore", "duty.editor", "Looks fine");
    expect(restored).toMatchObject({ ok: true, data: { status: "published" } });
    const more = await store.flag("report", hidden.id, "spam", hashVisitor("00000000-0000-4000-8000-000000000005"), 2);
    expect(more.ok && more.data.hidden).toBe(false);
    expect(await store.getReport(hidden.id, null)).not.toBeNull();
    const removed = await store.moderate("report", hidden.id, "remove", "duty.editor", "Spam");
    expect(removed).toMatchObject({ ok: true, data: { status: "removed" } });
    expect(await store.getReport(hidden.id, null)).toBeNull();
    const missing = await store.moderate("comment", "11111111-1111-4111-8111-111111111111", "remove", "duty.editor", null);
    expect(missing.ok).toBe(false);
  });

  it("lets authors withdraw only their own content", async () => {
    const created = await store.createReport(
      report({ title: "Power outage in our street", body: "No electricity for three days in our street now, transformer issue." }),
      alice,
    );
    if (!created.ok) throw new Error("setup failed");
    const notMine = await store.removeOwn("report", created.data.id, bob);
    expect(notMine.ok).toBe(false);
    const mine = await store.removeOwn("report", created.data.id, alice);
    expect(mine.ok).toBe(true);
    expect(await store.getReport(created.data.id, alice)).toBeNull();
  });

  it("never writes to the verified event pipeline", async () => {
    const events = await driver.query<{ n: number }>("select count(*)::int as n from events");
    expect(events.rows[0]?.n).toBe(0);
  });

  it("threads replies one level deep and notifies the right browsers", async () => {
    const created = await store.createReport(
      report({ title: "Thread test report", body: "A report used to test reply threads and notices here." }),
      alice,
    );
    if (!created.ok) throw new Error("setup failed");
    const reportId = created.data.id;
    const top = await store.createComment(reportId, createCommentSchema.parse({ body: "Top comment here", stance: "support" }), bob);
    if (!top.ok) throw new Error("setup failed");
    // Alice (author) is told about Bob's comment.
    expect((await store.listNotices(alice)).items.map((n) => n.kind)).toContain("comment_on_report");
    const reply = await store.createComment(
      reportId,
      createCommentSchema.parse({ body: "Replying to you", stance: "dispute", parentId: top.data.id }),
      carol,
    );
    expect(reply).toMatchObject({ ok: true, data: { parentId: top.data.id } });
    // Bob hears about the reply, Alice about a comment on her report, Carol about nothing.
    const bobNotices = await store.listNotices(bob);
    expect(bobNotices.items[0]).toMatchObject({ kind: "reply_to_comment", actorName: "Anonymous", read: false });
    expect(bobNotices.unread).toBe(1);
    const carolReplies = (await store.listNotices(carol)).items.filter((n) => n.kind === "reply_to_comment" || n.kind === "comment_on_report");
    expect(carolReplies).toHaveLength(0);
    // Answering a reply attaches to the same top-level comment.
    const nested = await store.createComment(
      reportId,
      createCommentSchema.parse({ body: "Answering the reply", stance: "info", parentId: reply.ok ? reply.data.id : "" }),
      bob,
    );
    expect(nested).toMatchObject({ ok: true, data: { parentId: top.data.id } });
    const carolNotices = await store.listNotices(carol);
    expect(carolNotices.items[0]?.kind).toBe("reply_to_comment");
    // Nobody is notified about their own activity.
    const selfReply = await store.createComment(
      reportId,
      createCommentSchema.parse({ body: "Replying to myself", stance: "info", parentId: top.data.id }),
      bob,
    );
    expect(selfReply.ok).toBe(true);
    const marked = await store.markNoticesRead(bob, null);
    expect(marked).toBeGreaterThan(0);
    expect((await store.listNotices(bob)).unread).toBe(0);
    const comments = await store.listComments(reportId, null);
    expect(comments?.filter((c) => c.parentId === top.data.id)).toHaveLength(3);
  });

  it("refuses replies to missing, foreign or hidden comments", async () => {
    const one = await store.createReport(report({ title: "Reply guard one", body: "First report for reply guard checks in tests." }), dana);
    const two = await store.createReport(report({ title: "Reply guard two", body: "Second report for reply guard checks in tests." }), dana);
    if (!one.ok || !two.ok) throw new Error("setup failed");
    const comment = await store.createComment(one.data.id, createCommentSchema.parse({ body: "On report one", stance: "info" }), bob);
    if (!comment.ok) throw new Error("setup failed");
    const crossReport = await store.createComment(
      two.data.id,
      createCommentSchema.parse({ body: "Wrong report", stance: "info", parentId: comment.data.id }),
      carol,
    );
    expect(crossReport.ok).toBe(false);
    const missing = await store.createComment(
      one.data.id,
      createCommentSchema.parse({ body: "No such parent", stance: "info", parentId: "33333333-3333-4333-8333-333333333333" }),
      carol,
    );
    expect(missing.ok).toBe(false);
    await store.moderate("comment", comment.data.id, "remove", "duty.editor", null);
    const toRemoved = await store.createComment(
      one.data.id,
      createCommentSchema.parse({ body: "To a removed comment", stance: "info", parentId: comment.data.id }),
      carol,
    );
    expect(toRemoved.ok).toBe(false);
  });

  it("enforces hourly posting caps per visitor", async () => {
    const spammer = hashVisitor("00000000-0000-4000-8000-0000000000aa");
    let last = "";
    for (let index = 0; index < 6; index += 1) {
      const result = await store.createReport(
        report({ title: `Hourly cap headline ${index}`, body: `Distinct body text number ${index} for the hourly cap test.` }),
        spammer,
      );
      last = result.ok ? "ok" : result.code;
    }
    expect(last).toBe("hourly_limit");
  });

  it("stores photos for the author only, up to three, and serves them only while published", async () => {
    const created = await store.createReport(
      report({ title: "Photo test report", body: "A report used to test photo storage and visibility here." }),
      ezra,
    );
    if (!created.ok) throw new Error("setup failed");
    const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    const stranger = await store.addPhoto(created.data.id, bob, { bytes, width: 10, height: 10 });
    expect(stranger.ok).toBe(false);
    const ids: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      const added = await store.addPhoto(created.data.id, ezra, { bytes, width: 10 + index, height: 10 });
      if (!added.ok) throw new Error("photo failed");
      ids.push(added.data.id);
    }
    const fourth = await store.addPhoto(created.data.id, ezra, { bytes, width: 10, height: 10 });
    expect(fourth).toMatchObject({ ok: false, code: "photo_limit" });
    const detail = await store.getReport(created.data.id, null);
    expect(detail?.photos.map((p) => p.id)).toEqual(ids);
    expect((await store.getPhoto(ids[0]!))?.bytes.equals(bytes)).toBe(true);
    // Removing a photo frees its slot.
    expect((await store.removePhoto(ids[1]!, bob)).ok).toBe(false);
    expect((await store.removePhoto(ids[1]!, ezra)).ok).toBe(true);
    expect((await store.addPhoto(created.data.id, ezra, { bytes, width: 10, height: 10 })).ok).toBe(true);
    // A hidden report's photos are not public, but reviewers can still see them.
    await store.moderate("report", created.data.id, "remove", "duty.editor", null);
    expect(await store.getPhoto(ids[0]!)).toBeNull();
    expect(await store.getPhotoForReview(ids[0]!)).not.toBeNull();
  });

  it("counts published reports per state over a recent window", async () => {
    const counts = await store.mapCounts(30);
    expect(counts.find((entry) => entry.stateId === "NG-LA")?.count).toBeGreaterThan(0);
    expect(counts.some((entry) => entry.lga === "Port-Harcourt")).toBe(true);
    expect(counts.every((entry) => entry.count > 0)).toBe(true);
    const none = await store.mapCounts(0);
    expect(none).toEqual([]);
  });

  it("only lets established visitors trigger the automatic hide, while every flag is still queued", async () => {
    const created = await store.createReport(
      report({ title: "Established flagger rule", body: "A report used to test who can trigger the automatic hide." }),
      hashVisitor("00000000-0000-4000-8000-0000000000f0"),
    );
    if (!created.ok) throw new Error("setup failed");
    const id = created.data.id;
    const fresh = [1, 2, 3].map((n) => hashVisitor(`00000000-0000-4000-8000-0000000001${n}0`));
    for (const visitor of fresh) {
      const result = await store.flag("report", id, "spam", visitor, 3, 60);
      expect(result.ok && result.data.hidden).toBe(false);
    }
    // Three fresh visitors flagged it: it stays up, but reviewers see it.
    expect(await store.getReport(id, null)).not.toBeNull();
    expect((await store.moderationQueue()).find((entry) => entry.id === id)?.flagCount).toBe(3);
    // Give those visitors an hour of history and the same flags now count.
    for (const visitor of fresh) {
      await store.vote("report", id, 1, visitor);
    }
    await driver.query("update community_votes set created_at = now() - interval '2 hours' where voter_hash = any($1)", [fresh]);
    const late = await store.flag("report", id, "spam", hashVisitor("00000000-0000-4000-8000-0000000001f0"), 3, 60);
    expect(late.ok && late.data.hidden).toBe(true);
  });

  it("erases an author's own text when they delete it, unless it was flagged", async () => {
    const plain = await store.createReport(
      report({ title: "Delete me and scrub", body: "This text should disappear completely when the author deletes it.", place: "Mile 9", evidenceUrl: "https://example.com/a" }),
      hashVisitor("00000000-0000-4000-8000-0000000000f1"),
    );
    if (!plain.ok) throw new Error("setup failed");
    await store.addPhoto(plain.data.id, hashVisitor("00000000-0000-4000-8000-0000000000f1"), { bytes: Buffer.from([0xff, 0xd8, 0xff, 0xd9]), width: 5, height: 5 });
    expect((await store.removeOwn("report", plain.data.id, hashVisitor("00000000-0000-4000-8000-0000000000f1"))).ok).toBe(true);
    const scrubbed = await driver.query<{ title: string; body: string; place: string | null; evidence_url: string | null; media: number }>(
      "select title, body, place, evidence_url, (select count(*)::int from community_media where report_id = $1) as media from community_reports where id = $1",
      [plain.data.id],
    );
    expect(scrubbed.rows[0]).toMatchObject({ title: "[removed]", body: "[removed by the author]", place: null, evidence_url: null, media: 0 });

    const flaggedAuthor = hashVisitor("00000000-0000-4000-8000-0000000000f2");
    const flagged = await store.createReport(
      report({ title: "Flagged then deleted", body: "Reviewers must still be able to read this flagged text later." }),
      flaggedAuthor,
    );
    if (!flagged.ok) throw new Error("setup failed");
    await store.flag("report", flagged.data.id, "abusive", alice, 5);
    await store.removeOwn("report", flagged.data.id, flaggedAuthor);
    const kept = await driver.query<{ title: string; status: string }>("select title, status from community_reports where id = $1", [flagged.data.id]);
    expect(kept.rows[0]).toEqual({ title: "Flagged then deleted", status: "removed" });
  });

  it("holds a scam-looking report for review, tells its author, and publishes it once approved", async () => {
    const author = hashVisitor("00000000-0000-4000-8000-0000000000b1");
    const sink: string[] = [];
    const created = await store.createReport(
      report({ title: "Double your money fast", body: "Send me money today and I will double your money, guaranteed profit for everyone." }),
      author,
      (deliveries) => sink.push(...deliveries.map((d) => d.title)),
    );
    if (!created.ok) throw new Error("setup failed");
    expect(created.data.status).toBe("hidden");
    expect(await store.getReport(created.data.id, null)).toBeNull();
    expect((await store.listReports({ sort: "new", limit: 50, offset: 0 }, null)).items.some((r) => r.id === created.data.id)).toBe(false);
    expect(sink).toEqual(["Your post is being checked"]);

    const held = (await store.listNotices(author)).items.find((n) => n.kind === "post_held");
    expect(held).toMatchObject({ linkable: false, targetType: "report", actorName: "Automatic check" });
    const queued = (await store.moderationQueue()).find((entry) => entry.id === created.data.id);
    expect(queued).toMatchObject({ status: "hidden", screenReason: "looks like spam or a scam" });

    expect((await store.vote("report", created.data.id, 1, bob)).ok).toBe(false);
    const approved = await store.moderate("report", created.data.id, "restore", "duty.editor", "Fine", (d) => sink.push(...d.map((x) => x.title)));
    expect(approved).toMatchObject({ ok: true, data: { status: "published" } });
    expect(await store.getReport(created.data.id, null)).not.toBeNull();
    expect(sink).toContain("Your post is back up");
    expect((await store.listNotices(author)).items.some((n) => n.kind === "post_restored" && n.linkable)).toBe(true);
  });

  it("holds a scam-looking comment and only tells the report's author once it is approved", async () => {
    const owner = hashVisitor("00000000-0000-4000-8000-0000000000b2");
    const commenter = hashVisitor("00000000-0000-4000-8000-0000000000b3");
    const created = await store.createReport(report({ title: "Comment hold test", body: "A report used to test held comments and who hears about them." }), owner);
    if (!created.ok) throw new Error("setup failed");
    const comment = await store.createComment(
      created.data.id,
      createCommentSchema.parse({ body: "Please whatsapp me for guaranteed profit signals", stance: "info" }),
      commenter,
    );
    if (!comment.ok) throw new Error("setup failed");
    expect(comment.data.status).toBe("hidden");
    expect(await store.listComments(created.data.id, null)).toHaveLength(0);
    expect((await store.getReport(created.data.id, null))?.commentCount).toBe(0);
    expect((await store.listNotices(owner)).items.some((n) => n.kind === "comment_on_report")).toBe(false);
    expect((await store.listNotices(commenter)).items.some((n) => n.kind === "post_held")).toBe(true);

    await store.moderate("comment", comment.data.id, "restore", "duty.editor", null);
    expect(await store.listComments(created.data.id, null)).toHaveLength(1);
    expect((await store.listNotices(owner)).items.some((n) => n.kind === "comment_on_report")).toBe(true);
  });

  it("tells authors when their post is auto-hidden or removed by a reviewer", async () => {
    const author = hashVisitor("00000000-0000-4000-8000-0000000000b4");
    const created = await store.createReport(report({ title: "Author notice test", body: "A report used to test what authors are told about moderation." }), author);
    if (!created.ok) throw new Error("setup failed");
    const sink: string[] = [];
    await store.flag("report", created.data.id, "abusive", alice, 2, 0, (d) => sink.push(...d.map((x) => x.title)));
    const hidden = await store.flag("report", created.data.id, "abusive", bob, 2, 0, (d) => sink.push(...d.map((x) => x.title)));
    expect(hidden.ok && hidden.data.hidden).toBe(true);
    expect(sink).toEqual(["Your post was hidden for review"]);
    expect((await store.listNotices(author)).items.map((n) => n.kind)).toContain("post_hidden");
    await store.moderate("report", created.data.id, "remove", "duty.editor", "Abusive", (d) => sink.push(...d.map((x) => x.title)));
    expect(sink).toContain("Your post was removed");
    const kinds = (await store.listNotices(author)).items.map((n) => n.kind);
    expect(kinds).toContain("post_removed");
    // Keeping up an already-published, flagged post is not news to its author.
    const kept = await store.createReport(report({ title: "Keep up quietly", body: "A report that is flagged once but kept up by a reviewer later." }), author);
    if (!kept.ok) throw new Error("setup failed");
    await store.flag("report", kept.data.id, "other", alice, 5);
    const before = (await store.listNotices(author)).items.length;
    await store.moderate("report", kept.data.id, "restore", "duty.editor", null);
    expect((await store.listNotices(author)).items.length).toBe(before);
  });

  it("filters reports by local government", async () => {
    await store.createReport(
      report({ title: "Different LGA report", body: "A report from another local government in the same state for the filter test.", lga: "Obio-Akpor" }),
      hashVisitor("00000000-0000-4000-8000-0000000000b5"),
    );
    // The API turns whatever the person typed into the gazetteer spelling before it reaches the store.
    const name = canonicalLgaName("NG-RI", "Obio Akpor")!;
    expect(name).toBeTruthy();
    const one = await store.listReports({ sort: "new", limit: 50, offset: 0, state: "NG-RI", lga: name }, null);
    expect(one.total).toBe(1);
    expect(one.items[0]?.lga).toBe(name);
    const none = await store.listReports({ sort: "new", limit: 50, offset: 0, state: "NG-RI", lga: "Nowhere" }, null);
    expect(none.total).toBe(0);
  });

  it("keeps new photos private until approved when review is required, and tells the author if one is rejected", async () => {
    const author = hashVisitor("00000000-0000-4000-8000-0000000000b6");
    const created = await store.createReport(report({ title: "Photo approval test", body: "A report used to test photos that wait for reviewer approval." }), author);
    if (!created.ok) throw new Error("setup failed");
    const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    const pending = await store.addPhoto(created.data.id, author, { bytes, width: 8, height: 8 }, false);
    const kept = await store.addPhoto(created.data.id, author, { bytes, width: 9, height: 9 }, false);
    if (!pending.ok || !kept.ok) throw new Error("setup failed");
    expect(pending.data.pending).toBe(true);

    expect((await store.getReport(created.data.id, bob))?.photos).toEqual([]);
    expect((await store.getReport(created.data.id, author))?.photos.map((p) => p.pending)).toEqual([true, true]);
    expect(await store.getPhoto(pending.data.id, bob)).toBeNull();
    expect(await store.getPhoto(pending.data.id, null)).toBeNull();
    expect(await store.getPhoto(pending.data.id, author)).not.toBeNull();

    const queue = (await store.moderationQueue()).filter((entry) => entry.targetType === "photo" && entry.reportId === created.data.id);
    expect(queue).toHaveLength(2);
    expect(queue[0]).toMatchObject({ status: "hidden", screenReason: "photo awaiting approval" });

    expect(await store.moderate("photo", pending.data.id, "restore", "duty.editor", null)).toMatchObject({ ok: true, data: { status: "published" } });
    expect((await store.getReport(created.data.id, bob))?.photos).toHaveLength(1);
    expect(await store.getPhoto(pending.data.id, null)).not.toBeNull();

    const rejected = await store.moderate("photo", kept.data.id, "remove", "duty.editor", null);
    expect(rejected).toMatchObject({ ok: true, data: { status: "removed" } });
    expect(await store.getPhotoForReview(kept.data.id)).toBeNull();
    expect((await store.listNotices(author)).items.map((n) => n.kind)).toContain("photo_rejected");
    expect((await store.moderationQueue()).some((entry) => entry.targetType === "photo" && entry.reportId === created.data.id)).toBe(false);
    expect((await store.moderate("photo", "55555555-5555-4555-8555-555555555555", "remove", "duty.editor", null)).ok).toBe(false);
  });

  it("stores problem reports privately, refuses duplicates and floods, and lists takedowns first", async () => {
    const reporter = hashVisitor("00000000-0000-4000-8000-0000000000e1");
    const input = (kind: "bug" | "illegal_content" | "about_me" | "other", message: string, extra: Record<string, unknown> = {}) =>
      createProblemSchema.parse({ kind, message, ...extra });
    expect((await store.createProblem(input("bug", "The sort menu does not work on my phone"), reporter)).ok).toBe(true);
    const dup = await store.createProblem(input("bug", "The sort menu does not work on my phone"), reporter);
    expect(dup).toMatchObject({ ok: false, code: "duplicate" });
    expect((await store.createProblem(input("about_me", "A post says something false about me", { postUrl: "/community/abc" }), reporter)).ok).toBe(true);
    expect((await store.createProblem(input("illegal_content", "This post shares a private photo of a child", { contact: "0803 000 0000" }), reporter)).ok).toBe(true);
    expect((await store.createProblem(input("other", "A general question about the site here"), reporter)).ok).toBe(true);
    expect((await store.createProblem(input("other", "Another general question about the site"), reporter)).ok).toBe(true);
    const flood = await store.createProblem(input("other", "One more general question about the site"), reporter);
    expect(flood).toMatchObject({ ok: false, code: "daily_limit" });

    const open = await store.listOpenProblems();
    expect(open.map((item) => item.kind).slice(0, 2)).toEqual(["illegal_content", "about_me"]);
    expect(open[0]).toMatchObject({ contact: "0803 000 0000", status: "open" });
    expect(JSON.stringify(open)).not.toMatch(/reporter|hash/i);

    const handled = await store.handleProblem(open[0]!.id, "duty.editor", "Removed and replied");
    expect(handled).toMatchObject({ ok: true });
    expect((await store.handleProblem(open[0]!.id, "duty.editor", null)).ok).toBe(false);
    expect((await store.listOpenProblems()).some((item) => item.id === open[0]!.id)).toBe(false);
  });

  it("purges only what nobody needs any more", async () => {
    const author = hashVisitor("00000000-0000-4000-8000-0000000000e2");
    const make = async (title: string) => {
      const created = await store.createReport(report({ title, body: `Body text for the purge test report called ${title}.` }), author);
      if (!created.ok) throw new Error("setup failed");
      return created.data.id;
    };
    const oldRemoved = await make("Purge old removed");
    const recentRemoved = await make("Purge recent removed");
    const stillLive = await make("Purge still live");
    await store.moderate("report", oldRemoved, "remove", "duty.editor", null);
    await store.moderate("report", recentRemoved, "remove", "duty.editor", null);
    await driver.query("update community_reports set moderated_at = now() - interval '91 days' where id = $1", [oldRemoved]);
    await driver.query("update community_reports set moderated_at = now() - interval '89 days' where id = $1", [recentRemoved]);

    const oldProblem = await store.createProblem(createProblemSchema.parse({ kind: "bug", message: "An old handled problem report here" }), hashVisitor("00000000-0000-4000-8000-0000000000e3"));
    if (!oldProblem.ok) throw new Error("setup failed");
    await store.handleProblem(oldProblem.data.id, "duty.editor", null);
    await driver.query("update community_problem_reports set handled_at = now() - interval '181 days' where id = $1", [oldProblem.data.id]);
    const openProblem = await store.createProblem(createProblemSchema.parse({ kind: "bug", message: "A recent open problem report here" }), hashVisitor("00000000-0000-4000-8000-0000000000e4"));
    if (!openProblem.ok) throw new Error("setup failed");
    await driver.query("update community_problem_reports set created_at = now() - interval '400 days' where id = $1", [openProblem.data.id]);

    const counts = await store.purgeExpired();
    expect(counts.removedReports).toBe(1);
    expect(counts.handledProblems).toBe(1);
    const left = await driver.query<{ id: string }>("select id from community_reports where id = any($1)", [[oldRemoved, recentRemoved, stillLive]]);
    expect(left.rows.map((row) => row.id).sort()).toEqual([recentRemoved, stillLive].sort());
    // An open problem report is never purged, however old.
    expect((await store.listOpenProblems()).some((item) => item.id === openProblem.data.id)).toBe(true);
    // Running it again finds nothing more.
    expect((await store.purgeExpired()).removedReports).toBe(0);
  });

  it("rolls the migrations back cleanly", async () => {
    await rollbackMigrations(driver, bundles, { steps: 1 });
    const problems = await driver.query<{ present: boolean }>("select to_regclass('public.community_problem_reports') is not null as present");
    expect(problems.rows[0]?.present).toBe(false);
    await rollbackMigrations(driver, bundles, { steps: 1 });
    const accounts = await driver.query<{ present: boolean }>("select to_regclass('public.community_accounts') is not null as present");
    expect(accounts.rows[0]?.present).toBe(false);
    await rollbackMigrations(driver, bundles, { steps: 1 });
    const columns = await driver.query<{ present: boolean }>(
      "select exists (select 1 from information_schema.columns where table_name = 'community_comments' and column_name = 'parent_id') as present",
    );
    expect(columns.rows[0]?.present).toBe(false);
    await rollbackMigrations(driver, bundles, { steps: 1 });
    const gone = await driver.query<{ present: boolean }>("select to_regclass('public.community_reports') is not null as present");
    expect(gone.rows[0]?.present).toBe(false);
    await applyMigrations(driver, bundles);
  });
});
