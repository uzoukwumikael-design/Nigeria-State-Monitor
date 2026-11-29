import { createHash } from "node:crypto";
import type { DatabaseDriver, DatabaseRow, QueryExecutor } from "@/lib/data/postgres/driver";
import { canonicalLgaName } from "@/lib/geo/lga";
import { STATE_BY_ID } from "@/lib/geo/states";
import type { CreateCommentInput, CreateProblemInput, CreateReportInput, ReportListQuery } from "@/lib/community/rules";
import { screenText } from "@/lib/community/screen";
import type {
  CommunityComment,
  CommunityCategory,
  CommunityNotice,
  CommunityPhoto,
  CommunityProblemItem,
  ProblemKind,
  CommunityFlagReason,
  CommunityModerationItem,
  CommunityReport,
  CommunityStance,
  CommunityStatus,
  NoticeDelivery,
  NoticeSink,
  VoteValue,
} from "@/lib/community/types";

export type CommunityResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: string; message: string };

export type CommunityTarget = "report" | "comment";
export type ModerationTarget = CommunityTarget | "photo";

const STANCE_VERB: Record<CommunityStance, string> = {
  support: "supports it",
  dispute: "disagrees",
  info: "added information",
};

const AUTHOR_NOTICE_KINDS = "('post_held','post_hidden','post_removed','post_restored','photo_rejected')";

function noticeDelivery(
  recipientHash: string,
  kind: CommunityNotice["kind"],
  actor: string,
  stance: CommunityStance | null,
  reportId: string,
  reportTitle: string,
): NoticeDelivery {
  const open = `/community/${reportId}`;
  switch (kind) {
    case "comment_on_report":
      return { recipientHash, title: "New comment on your report", body: `${actor} ${stance ? STANCE_VERB[stance] : "commented"}: ${reportTitle}`, url: open };
    case "reply_to_comment":
      return { recipientHash, title: "Someone replied to your comment", body: `${actor} ${stance ? STANCE_VERB[stance] : "replied"}: ${reportTitle}`, url: open };
    case "post_held":
      return { recipientHash, title: "Your post is being checked", body: "A reviewer will look at it soon. It is not public yet.", url: "/community" };
    case "post_hidden":
      return { recipientHash, title: "Your post was hidden for review", body: "Several people flagged it. A reviewer will decide.", url: "/community" };
    case "post_removed":
      return { recipientHash, title: "Your post was removed", body: "A reviewer took it down.", url: "/community" };
    case "post_restored":
      return { recipientHash, title: "Your post is back up", body: "A reviewer approved it.", url: open };
    case "photo_rejected":
      return { recipientHash, title: "A photo was not approved", body: `It was not added to: ${reportTitle}`, url: open };
  }
}

const MAX_REPORTS_PER_DAY = 10;
const MAX_COMMENTS_PER_DAY = 60;
const MAX_REPORTS_PER_HOUR = 4;
const MAX_COMMENTS_PER_HOUR = 25;
const MAX_PHOTOS = 3;

function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return new Date(String(value)).toISOString();
}

function isoOrNull(value: unknown): string | null {
  return value === null || value === undefined ? null : iso(value);
}

function num(value: unknown): number {
  return typeof value === "number" ? value : Number.parseInt(String(value ?? "0"), 10) || 0;
}

function contentHash(...parts: string[]): string {
  return createHash("sha256").update(parts.join("\u0000").toLowerCase(), "utf8").digest("hex");
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function voteValue(value: unknown): VoteValue {
  const n = num(value);
  return n === 1 ? 1 : n === -1 ? -1 : 0;
}

const REPORT_SELECT = `
  select
    r.id, r.title, r.body, r.category, r.state_id, r.lga, r.place, r.occurred_at,
    r.evidence_url, r.author_name, r.created_at, r.status,
    (r.author_hash = $1) as is_mine,
    coalesce(vs.up, 0) as upvotes,
    coalesce(vs.down, 0) as downvotes,
    coalesce(cs.total, 0) as comment_count,
    coalesce(cs.support, 0) as support_count,
    coalesce(cs.dispute, 0) as dispute_count,
    coalesce(cs.info, 0) as info_count,
    coalesce((select v.value from community_votes v
              where v.report_id = r.id and v.voter_hash = $1), 0) as my_vote,
    coalesce((select json_agg(json_build_object('id', m.id, 'width', m.width, 'height', m.height,
                                                'pending', not m.approved)
                              order by m.position)
              from community_media m
              where m.report_id = r.id and (m.approved or r.author_hash = $1)), '[]'::json) as photos
  from community_reports r
  left join lateral (
    select count(*) filter (where value = 1)::int as up,
           count(*) filter (where value = -1)::int as down
    from community_votes v where v.report_id = r.id
  ) vs on true
  left join lateral (
    select count(*)::int as total,
           count(*) filter (where stance = 'support')::int as support,
           count(*) filter (where stance = 'dispute')::int as dispute,
           count(*) filter (where stance = 'info')::int as info
    from community_comments c where c.report_id = r.id and c.status = 'published'
  ) cs on true
`;

const COMMENT_SELECT = `
  select
    c.id, c.report_id, c.parent_id, c.body, c.stance, c.author_name, c.created_at, c.status,
    (c.author_hash = $1) as is_mine,
    coalesce(vs.up, 0) as upvotes,
    coalesce(vs.down, 0) as downvotes,
    coalesce((select v.value from community_votes v
              where v.comment_id = c.id and v.voter_hash = $1), 0) as my_vote
  from community_comments c
  left join lateral (
    select count(*) filter (where value = 1)::int as up,
           count(*) filter (where value = -1)::int as down
    from community_votes v where v.comment_id = c.id
  ) vs on true
`;

function parsePhotos(value: unknown): CommunityPhoto[] {
  const raw = typeof value === "string" ? (JSON.parse(value) as unknown) : value;
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => ({
    id: String((item as { id: unknown }).id),
    width: num((item as { width: unknown }).width),
    height: num((item as { height: unknown }).height),
    pending: (item as { pending: unknown }).pending === true,
  }));
}

function mapReport(row: DatabaseRow): CommunityReport {
  const stateId = String(row.state_id);
  const upvotes = num(row.upvotes);
  const downvotes = num(row.downvotes);
  return {
    id: String(row.id),
    title: String(row.title),
    body: String(row.body),
    category: row.category as CommunityCategory,
    stateId,
    stateName: STATE_BY_ID.get(stateId)?.name ?? stateId,
    lga: (row.lga as string | null) ?? null,
    place: (row.place as string | null) ?? null,
    occurredAt: isoOrNull(row.occurred_at),
    evidenceUrl: (row.evidence_url as string | null) ?? null,
    authorName: String(row.author_name),
    createdAt: iso(row.created_at),
    upvotes,
    downvotes,
    score: upvotes - downvotes,
    commentCount: num(row.comment_count),
    supportCount: num(row.support_count),
    disputeCount: num(row.dispute_count),
    infoCount: num(row.info_count),
    myVote: voteValue(row.my_vote),
    isMine: row.is_mine === true,
    photos: parsePhotos(row.photos),
    status: row.status as CommunityReport["status"],
  };
}

function mapComment(row: DatabaseRow): CommunityComment {
  const upvotes = num(row.upvotes);
  const downvotes = num(row.downvotes);
  return {
    id: String(row.id),
    reportId: String(row.report_id),
    parentId: (row.parent_id as string | null) ?? null,
    body: String(row.body),
    stance: row.stance as CommunityStance,
    authorName: String(row.author_name),
    createdAt: iso(row.created_at),
    upvotes,
    downvotes,
    score: upvotes - downvotes,
    myVote: voteValue(row.my_vote),
    isMine: row.is_mine === true,
    status: row.status as CommunityComment["status"],
  };
}

export class CommunityStore {
  constructor(readonly driver: DatabaseDriver) {}

  async listReports(
    query: ReportListQuery,
    viewerHash: string | null,
  ): Promise<{ items: CommunityReport[]; total: number }> {
    const where: string[] = ["r.status = 'published'"];
    const params: unknown[] = [viewerHash ?? ""];
    if (query.state) {
      params.push(query.state);
      where.push(`r.state_id = $${params.length}`);
    }
    if (query.category) {
      params.push(query.category);
      where.push(`r.category = $${params.length}`);
    }
    if (query.lga) {
      params.push(query.lga);
      where.push(`r.lga = $${params.length}`);
    }
    if (query.q) {
      params.push(`%${escapeLike(query.q)}%`);
      const p = `$${params.length}`;
      where.push(
        `(r.title ilike ${p} or r.body ilike ${p} or coalesce(r.place, '') ilike ${p} or coalesce(r.lga, '') ilike ${p})`,
      );
    }
    const whereSql = where.join(" and ");

    // The count query does not use $1, so renumber its parameters.
    const countParams = params.slice(1);
    const countWhere = where
      .map((clause) => clause.replace(/\$(\d+)/g, (_, n: string) => `$${Number(n) - 1}`))
      .join(" and ");
    const total = await this.driver.query<{ total: unknown }>(
      `select count(*)::int as total from community_reports r where ${countWhere}`,
      countParams,
    );

    const order =
      query.sort === "top"
        ? "(t.upvotes - t.downvotes) desc, t.created_at desc, t.id"
        : query.sort === "discussed"
          ? "t.comment_count desc, t.created_at desc, t.id"
          : "t.created_at desc, t.id";
    params.push(query.limit, query.offset);
    const rows = await this.driver.query(
      `select * from (${REPORT_SELECT} where ${whereSql}) t
       order by ${order}
       limit $${params.length - 1} offset $${params.length}`,
      params,
    );
    return { items: rows.rows.map(mapReport), total: num(total.rows[0]?.total) };
  }

  async getReport(id: string, viewerHash: string | null): Promise<CommunityReport | null> {
    const result = await this.driver.query(
      `${REPORT_SELECT} where r.id = $2 and r.status = 'published'`,
      [viewerHash ?? "", id],
    );
    return result.rows[0] ? mapReport(result.rows[0]) : null;
  }

  async createReport(
    input: CreateReportInput,
    authorHash: string,
    notify?: NoticeSink,
  ): Promise<CommunityResult<CommunityReport>> {
    const hash = contentHash(input.title, input.body);
    const lga = input.lga ? canonicalLgaName(input.stateId, input.lga) : null;
    const screened = screenText(`${input.title}\n${input.body}`);
    const deliveries: NoticeDelivery[] = [];
    const result = await this.driver.transaction(async (tx) => {
      const recent = await tx.query<{ same: unknown; total: unknown; hour: unknown }>(
        `select count(*) filter (where content_hash = $2)::int as same, count(*)::int as total,
                count(*) filter (where created_at > now() - interval '1 hour')::int as hour
         from community_reports
         where author_hash = $1 and created_at > now() - interval '24 hours'`,
        [authorHash, hash],
      );
      if (num(recent.rows[0]?.hour) >= MAX_REPORTS_PER_HOUR) {
        return {
          ok: false as const,
          code: "hourly_limit",
          message: "You are posting reports very quickly. Please wait a while before the next one.",
        };
      }
      if (num(recent.rows[0]?.same) > 0) {
        return { ok: false as const, code: "duplicate", message: "You already posted this report." };
      }
      if (num(recent.rows[0]?.total) >= MAX_REPORTS_PER_DAY) {
        return {
          ok: false as const,
          code: "daily_limit",
          message: "You have reached today's limit for new reports. Please try again tomorrow.",
        };
      }
      const inserted = await tx.query<{ id: string }>(
        `insert into community_reports
           (title, body, category, state_id, lga, place, occurred_at, evidence_url,
            author_hash, author_name, content_hash, status, screen_reason)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         returning id`,
        [
          input.title,
          input.body,
          input.category,
          input.stateId,
          lga,
          input.place || null,
          input.occurredAt ? new Date(input.occurredAt).toISOString() : null,
          input.evidenceUrl || null,
          authorHash,
          input.authorName || "Anonymous",
          hash,
          screened.hold ? "hidden" : "published",
          screened.reason,
        ],
      );
      const id = inserted.rows[0]?.id;
      if (!id) throw new Error("Report insert returned no id.");
      if (screened.hold) {
        await this.insertNotice(tx, {
          recipientHash: authorHash,
          reportId: id,
          kind: "post_held",
          actorName: "Automatic check",
          targetType: "report",
        });
        deliveries.push(noticeDelivery(authorHash, "post_held", "Automatic check", null, id, input.title));
      }
      const row = (await tx.query(`${REPORT_SELECT} where r.id = $2`, [authorHash, id])).rows[0];
      if (!row) throw new Error("Report was not readable after insert.");
      return { ok: true as const, data: mapReport(row) };
    });
    if (result.ok && deliveries.length > 0) notify?.(deliveries);
    return result;
  }

  async listComments(
    reportId: string,
    viewerHash: string | null,
    sort: "oldest" | "top" | "new" = "oldest",
  ): Promise<CommunityComment[] | null> {
    const exists = await this.driver.query(
      "select 1 from community_reports where id = $1 and status = 'published'",
      [reportId],
    );
    if (exists.rows.length === 0) return null;
    const order =
      sort === "top"
        ? "(t.upvotes - t.downvotes) desc, t.created_at asc"
        : sort === "new"
          ? "t.created_at desc"
          : "t.created_at asc";
    const result = await this.driver.query(
      `select * from (${COMMENT_SELECT} where c.report_id = $2 and c.status = 'published') t order by ${order}, t.id limit 300`,
      [viewerHash ?? "", reportId],
    );
    return result.rows.map(mapComment);
  }

  private async insertNotice(
    tx: QueryExecutor,
    input: {
      recipientHash: string;
      reportId: string;
      commentId?: string | null;
      kind: CommunityNotice["kind"];
      actorName: string;
      stance?: CommunityStance | null;
      targetType?: "report" | "comment" | "photo" | null;
    },
  ): Promise<void> {
    await tx.query(
      `insert into community_notices
         (recipient_hash, report_id, comment_id, kind, actor_name, stance, target_type)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [
        input.recipientHash,
        input.reportId,
        input.commentId ?? null,
        input.kind,
        input.actorName,
        input.stance ?? null,
        input.targetType ?? null,
      ],
    );
  }

  /**
   * Tells the person answered, and the report's author, about a published comment. Never yourself and
   * never twice. Used when a comment is posted, and when a held comment is later approved.
   */
  private async commentNotices(
    tx: QueryExecutor,
    commentId: string,
    deliveries: NoticeDelivery[],
    repliedToHash?: string | null,
  ): Promise<void> {
    const found = await tx.query<{
      report_id: string;
      stance: CommunityStance;
      author_name: string;
      author_hash: string;
      title: string;
      report_author: string;
      parent_author: string | null;
    }>(
      `select c.report_id, c.stance, c.author_name, c.author_hash, r.title,
              r.author_hash as report_author, p.author_hash as parent_author
       from community_comments c
       join community_reports r on r.id = c.report_id
       left join community_comments p on p.id = c.parent_id
       where c.id = $1`,
      [commentId],
    );
    const row = found.rows[0];
    if (!row) return;
    const notified = new Set<string>([row.author_hash]);
    const answered = repliedToHash === undefined ? row.parent_author : repliedToHash;
    if (answered && !notified.has(answered)) {
      notified.add(answered);
      await this.insertNotice(tx, {
        recipientHash: answered,
        reportId: row.report_id,
        commentId,
        kind: "reply_to_comment",
        actorName: row.author_name,
        stance: row.stance,
        targetType: "comment",
      });
      deliveries.push(noticeDelivery(answered, "reply_to_comment", row.author_name, row.stance, row.report_id, row.title));
    }
    if (!notified.has(row.report_author)) {
      await this.insertNotice(tx, {
        recipientHash: row.report_author,
        reportId: row.report_id,
        commentId,
        kind: "comment_on_report",
        actorName: row.author_name,
        stance: row.stance,
        targetType: "comment",
      });
      deliveries.push(noticeDelivery(row.report_author, "comment_on_report", row.author_name, row.stance, row.report_id, row.title));
    }
  }

  async createComment(
    reportId: string,
    input: CreateCommentInput,
    authorHash: string,
    notify?: NoticeSink,
  ): Promise<CommunityResult<CommunityComment>> {
    const screened = screenText(input.body);
    const deliveries: NoticeDelivery[] = [];
    const result = await this.driver.transaction(async (tx) => {
      const report = await tx.query<{ title: string }>(
        "select title from community_reports where id = $1 and status = 'published'",
        [reportId],
      );
      const reportRow = report.rows[0];
      if (!reportRow) {
        return { ok: false as const, code: "not_found", message: "Report not found." };
      }

      // Replies go one level deep: answering a reply attaches to the same top-level comment.
      let parentId: string | null = null;
      let repliedToHash: string | null = null;
      if (input.parentId) {
        const parent = await tx.query<{ id: string; parent_id: string | null; author_hash: string }>(
          `select id, parent_id, author_hash from community_comments
           where id = $1 and report_id = $2 and status = 'published'`,
          [input.parentId, reportId],
        );
        const parentRow = parent.rows[0];
        if (!parentRow) {
          return { ok: false as const, code: "not_found", message: "The comment you are replying to is gone." };
        }
        parentId = parentRow.parent_id ?? parentRow.id;
        repliedToHash = parentRow.author_hash;
      }

      const recent = await tx.query<{ same: unknown; total: unknown; hour: unknown }>(
        `select count(*) filter (where report_id = $2 and lower(body) = lower($3))::int as same,
                count(*)::int as total,
                count(*) filter (where created_at > now() - interval '1 hour')::int as hour
         from community_comments
         where author_hash = $1 and created_at > now() - interval '24 hours'`,
        [authorHash, reportId, input.body],
      );
      if (num(recent.rows[0]?.same) > 0) {
        return { ok: false as const, code: "duplicate", message: "You already posted this comment." };
      }
      if (num(recent.rows[0]?.hour) >= MAX_COMMENTS_PER_HOUR) {
        return {
          ok: false as const,
          code: "hourly_limit",
          message: "You are commenting very quickly. Please wait a little before the next one.",
        };
      }
      if (num(recent.rows[0]?.total) >= MAX_COMMENTS_PER_DAY) {
        return {
          ok: false as const,
          code: "daily_limit",
          message: "You have reached today's comment limit. Please try again tomorrow.",
        };
      }
      const actorName = input.authorName || "Anonymous";
      const inserted = await tx.query<{ id: string }>(
        `insert into community_comments
           (report_id, parent_id, body, stance, author_hash, author_name, status, screen_reason)
         values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
        [
          reportId,
          parentId,
          input.body,
          input.stance,
          authorHash,
          actorName,
          screened.hold ? "hidden" : "published",
          screened.reason,
        ],
      );
      const commentId = inserted.rows[0]?.id;
      if (!commentId) throw new Error("Comment insert returned no id.");

      if (screened.hold) {
        // Nobody else hears about a held comment until a reviewer approves it.
        await this.insertNotice(tx, {
          recipientHash: authorHash,
          reportId,
          commentId,
          kind: "post_held",
          actorName: "Automatic check",
          targetType: "comment",
        });
        deliveries.push(noticeDelivery(authorHash, "post_held", "Automatic check", null, reportId, reportRow.title));
      } else {
        await this.commentNotices(tx, commentId, deliveries, repliedToHash);
      }

      const row = (await tx.query(`${COMMENT_SELECT} where c.id = $2`, [authorHash, commentId])).rows[0];
      if (!row) throw new Error("Comment was not readable after insert.");
      return { ok: true as const, data: mapComment(row) };
    });
    if (result.ok && deliveries.length > 0) notify?.(deliveries);
    return result;
  }

  private async publishedTargetExists(tx: QueryExecutor, target: CommunityTarget, id: string): Promise<boolean> {
    const table = target === "report" ? "community_reports" : "community_comments";
    const found = await tx.query(`select 1 from ${table} where id = $1 and status = 'published'`, [id]);
    return found.rows.length > 0;
  }

  async vote(
    target: CommunityTarget,
    id: string,
    value: VoteValue,
    voterHash: string,
  ): Promise<CommunityResult<{ upvotes: number; downvotes: number; score: number; myVote: VoteValue }>> {
    const column = target === "report" ? "report_id" : "comment_id";
    return this.driver.transaction(async (tx) => {
      if (!(await this.publishedTargetExists(tx, target, id))) {
        return { ok: false as const, code: "not_found", message: "Not found." };
      }
      if (value === 0) {
        await tx.query(`delete from community_votes where ${column} = $1 and voter_hash = $2`, [id, voterHash]);
      } else {
        await tx.query(
          `insert into community_votes (${column}, voter_hash, value) values ($1, $2, $3)
           on conflict (${column}, voter_hash) where ${column} is not null
           do update set value = excluded.value`,
          [id, voterHash, value],
        );
      }
      const counts = await tx.query(
        `select count(*) filter (where value = 1)::int as up,
                count(*) filter (where value = -1)::int as down
         from community_votes where ${column} = $1`,
        [id],
      );
      const upvotes = num(counts.rows[0]?.up);
      const downvotes = num(counts.rows[0]?.down);
      return {
        ok: true as const,
        data: { upvotes, downvotes, score: upvotes - downvotes, myVote: value },
      };
    });
  }

  async flag(
    target: CommunityTarget,
    id: string,
    reason: CommunityFlagReason,
    flaggerHash: string,
    threshold: number,
    minFlaggerAgeMinutes = 0,
    notify?: NoticeSink,
  ): Promise<CommunityResult<{ flagged: true; hidden: boolean }>> {
    const column = target === "report" ? "report_id" : "comment_id";
    const deliveries: NoticeDelivery[] = [];
    const result = await this.driver.transaction(async (tx) => {
      if (!(await this.publishedTargetExists(tx, target, id))) {
        return { ok: false as const, code: "not_found", message: "Not found." };
      }
      await tx.query(
        `insert into community_flags (${column}, flagger_hash, reason) values ($1, $2, $3)
         on conflict (${column}, flagger_hash) where ${column} is not null do nothing`,
        [id, flaggerHash, reason],
      );
      // Every flag reaches the reviewer queue. Only flags from established visitors (ones with earlier
      // activity) count toward the automatic hide, so a fresh cookie cannot hide a post alone.
      const count = await tx.query(
        `select count(*)::int as n
         from community_flags f
         where f.${column} = $1
           and ($2::int <= 0 or exists (
             select 1 from (
               select author_hash as h, created_at from community_reports
               union all select author_hash, created_at from community_comments
               union all select voter_hash, created_at from community_votes
             ) activity
             where activity.h = f.flagger_hash
               and activity.created_at <= now() - make_interval(mins => $2::int)
           ))`,
        [id, minFlaggerAgeMinutes],
      );
      let hidden = false;
      if (num(count.rows[0]?.n) >= threshold) {
        const updated = await tx.query<{ author_hash: string; report_id: string; title: string | null }>(
          target === "report"
            ? `update community_reports set status = 'hidden'
               where id = $1 and status = 'published' and moderator_cleared = false
               returning author_hash, id as report_id, title`
            : `update community_comments c set status = 'hidden'
               from community_reports r
               where c.id = $1 and c.status = 'published' and c.moderator_cleared = false and r.id = c.report_id
               returning c.author_hash, c.report_id, r.title`,
          [id],
        );
        const hiddenRow = updated.rows[0];
        hidden = Boolean(hiddenRow);
        if (hiddenRow) {
          await this.insertNotice(tx, {
            recipientHash: hiddenRow.author_hash,
            reportId: hiddenRow.report_id,
            commentId: target === "comment" ? id : null,
            kind: "post_hidden",
            actorName: "Community flags",
            targetType: target,
          });
          deliveries.push(
            noticeDelivery(hiddenRow.author_hash, "post_hidden", "Community flags", null, hiddenRow.report_id, hiddenRow.title ?? ""),
          );
        }
      }
      return { ok: true as const, data: { flagged: true as const, hidden } };
    });
    if (result.ok && deliveries.length > 0) notify?.(deliveries);
    return result;
  }

  /**
   * Lets an author withdraw their own report or comment. The text is erased too, unless the item has
   * been flagged: then it is kept so reviewers can still judge it.
   */
  async removeOwn(target: CommunityTarget, id: string, authorHash: string): Promise<CommunityResult<{ removed: true }>> {
    return this.driver.transaction(async (tx) => {
      const table = target === "report" ? "community_reports" : "community_comments";
      const column = target === "report" ? "report_id" : "comment_id";
      const flagged = await tx.query(`select 1 from community_flags where ${column} = $1 limit 1`, [id]);
      const keepEvidence = flagged.rows.length > 0;
      const scrub =
        target === "report"
          ? "title = '[removed]', body = '[removed by the author]', evidence_url = null, place = null,"
          : "body = '[removed]',";
      const result = await tx.query(
        `update ${table} set ${keepEvidence ? "" : scrub} status = 'removed'
         where id = $1 and author_hash = $2 and status <> 'removed' returning id`,
        [id, authorHash],
      );
      if (result.rows.length === 0) {
        return { ok: false as const, code: "not_found", message: "Nothing to remove, or it is not yours." };
      }
      if (target === "report" && !keepEvidence) {
        await tx.query("delete from community_media where report_id = $1", [id]);
      }
      return { ok: true as const, data: { removed: true as const } };
    });
  }

  /** Hidden items, flagged items and photos awaiting approval, for reviewers. */
  async moderationQueue(limit = 100): Promise<CommunityModerationItem[]> {
    const result = await this.driver.query(
      `select * from (
         select 'report'::text as target_type, r.id, r.id as report_id, r.body as text, r.title,
                r.author_name, r.status, r.created_at, r.moderated_by,
                (select count(*)::int from community_flags f where f.report_id = r.id) as flag_count,
                (select coalesce(array_agg(distinct f.reason), '{}') from community_flags f where f.report_id = r.id) as reasons,
                r.moderator_cleared,
                (select coalesce(array_agg(m.id::text order by m.position), '{}'::text[]) from community_media m where m.report_id = r.id) as photo_ids,
                r.screen_reason
         from community_reports r
         union all
         select 'comment'::text, c.id, c.report_id, c.body, null::text,
                c.author_name, c.status, c.created_at, c.moderated_by,
                (select count(*)::int from community_flags f where f.comment_id = c.id),
                (select coalesce(array_agg(distinct f.reason), '{}') from community_flags f where f.comment_id = c.id),
                c.moderator_cleared,
                '{}'::text[],
                c.screen_reason
         from community_comments c
         union all
         select 'photo'::text, m.id, m.report_id, r.body, r.title,
                r.author_name, 'hidden'::text, m.created_at, null::text,
                0, '{}', false, array[m.id::text], 'photo awaiting approval'::text
         from community_media m
         join community_reports r on r.id = m.report_id and r.status in ('published', 'hidden')
         where m.approved = false
       ) q
       where q.status = 'hidden' or (q.status = 'published' and q.flag_count > 0 and q.moderator_cleared = false)
       order by (q.status = 'hidden') desc, q.flag_count desc, q.created_at desc
       limit $1`,
      [limit],
    );
    return result.rows.map((row) => ({
      targetType: row.target_type as "report" | "comment" | "photo",
      id: String(row.id),
      reportId: String(row.report_id),
      text: String(row.text),
      title: (row.title as string | null) ?? null,
      authorName: String(row.author_name),
      status: row.status as CommunityStatus,
      flagCount: num(row.flag_count),
      flagReasons: (Array.isArray(row.reasons) ? row.reasons : []) as CommunityFlagReason[],
      createdAt: iso(row.created_at),
      moderatedBy: (row.moderated_by as string | null) ?? null,
      photoIds: (Array.isArray(row.photo_ids) ? row.photo_ids : []).map(String),
      screenReason: (row.screen_reason as string | null) ?? null,
    }));
  }

  /**
   * A reviewer's decision. For reports and comments, "restore" publishes (and stops auto-hiding) and
   * "remove" takes it down. For photos, "restore" approves and "remove" rejects. The author is told.
   */
  async moderate(
    target: ModerationTarget,
    id: string,
    action: "restore" | "remove",
    reviewerId: string,
    notes: string | null,
    notify?: NoticeSink,
  ): Promise<CommunityResult<{ status: CommunityStatus }>> {
    const deliveries: NoticeDelivery[] = [];
    const result = await this.driver.transaction(async (tx) => {
      if (target === "photo") {
        const photo = await tx.query<{ author_hash: string; report_id: string; title: string }>(
          `select m.author_hash, m.report_id, r.title
           from community_media m join community_reports r on r.id = m.report_id
           where m.id = $1`,
          [id],
        );
        const row = photo.rows[0];
        if (!row) return { ok: false as const, code: "not_found", message: "Photo not found." };
        if (action === "restore") {
          await tx.query("update community_media set approved = true where id = $1", [id]);
          return { ok: true as const, data: { status: "published" as CommunityStatus } };
        }
        await tx.query("delete from community_media where id = $1", [id]);
        await this.insertNotice(tx, {
          recipientHash: row.author_hash,
          reportId: row.report_id,
          kind: "photo_rejected",
          actorName: "Reviewers",
          targetType: "photo",
        });
        deliveries.push(noticeDelivery(row.author_hash, "photo_rejected", "Reviewers", null, row.report_id, row.title));
        return { ok: true as const, data: { status: "removed" as CommunityStatus } };
      }

      const table = target === "report" ? "community_reports" : "community_comments";
      const before = await tx.query<{
        status: CommunityStatus;
        author_hash: string;
        screen_reason: string | null;
        report_id: string;
        title: string;
      }>(
        target === "report"
          ? "select status, author_hash, screen_reason, id as report_id, title from community_reports where id = $1"
          : `select c.status, c.author_hash, c.screen_reason, c.report_id, r.title
             from community_comments c join community_reports r on r.id = c.report_id where c.id = $1`,
        [id],
      );
      const prior = before.rows[0];
      if (!prior) return { ok: false as const, code: "not_found", message: "Item not found." };

      const status = action === "restore" ? "published" : "removed";
      await tx.query(
        `update ${table}
         set status = $2, moderator_cleared = (moderator_cleared or $2 = 'published'),
             moderated_by = $3, moderated_at = now(), moderation_note = $4
         where id = $1`,
        [id, status, reviewerId, notes],
      );

      const kind: CommunityNotice["kind"] | null =
        action === "remove" && prior.status !== "removed"
          ? "post_removed"
          : action === "restore" && prior.status !== "published"
            ? "post_restored"
            : null;
      if (kind) {
        await this.insertNotice(tx, {
          recipientHash: prior.author_hash,
          reportId: prior.report_id,
          commentId: target === "comment" ? id : null,
          kind,
          actorName: "Reviewers",
          targetType: target,
        });
        deliveries.push(noticeDelivery(prior.author_hash, kind, "Reviewers", null, prior.report_id, prior.title));
      }
      // A comment that was held for review reaches the people it was aimed at once it is approved.
      if (target === "comment" && action === "restore" && prior.status === "hidden" && prior.screen_reason) {
        await this.commentNotices(tx, id, deliveries);
      }
      return { ok: true as const, data: { status: status as CommunityStatus } };
    });
    if (result.ok && deliveries.length > 0) notify?.(deliveries);
    return result;
  }

  /** Notices for one browser, newest first, with how many are unread. */
  async listNotices(viewerHash: string, limit = 30): Promise<{ items: CommunityNotice[]; unread: number }> {
    const visible = `n.recipient_hash = $1
      and (r.status = 'published' or n.kind in ${AUTHOR_NOTICE_KINDS})`;
    const rows = await this.driver.query(
      `select n.id, n.kind, n.report_id, r.title as report_title, n.actor_name, n.stance, n.target_type,
              n.read_at, n.created_at, (r.status = 'published') as linkable
       from community_notices n
       join community_reports r on r.id = n.report_id
       where ${visible}
       order by n.created_at desc
       limit $2`,
      [viewerHash, limit],
    );
    const unread = await this.driver.query<{ n: unknown }>(
      `select count(*)::int as n
       from community_notices n
       join community_reports r on r.id = n.report_id
       where ${visible} and n.read_at is null`,
      [viewerHash],
    );
    return {
      items: rows.rows.map((row) => ({
        id: String(row.id),
        kind: row.kind as CommunityNotice["kind"],
        reportId: String(row.report_id),
        reportTitle: String(row.report_title),
        actorName: String(row.actor_name),
        stance: (row.stance as CommunityStance | null) ?? null,
        targetType: (row.target_type as "report" | "comment" | "photo" | null) ?? null,
        linkable: row.linkable === true,
        read: row.read_at !== null,
        createdAt: iso(row.created_at),
      })),
      unread: num(unread.rows[0]?.n),
    };
  }

  async markNoticesRead(viewerHash: string, ids: string[] | null): Promise<number> {
    const result = ids
      ? await this.driver.query(
          `update community_notices set read_at = now()
           where recipient_hash = $1 and read_at is null and id = any($2::uuid[]) returning id`,
          [viewerHash, ids],
        )
      : await this.driver.query(
          `update community_notices set read_at = now()
           where recipient_hash = $1 and read_at is null returning id`,
          [viewerHash],
        );
    // Housekeeping: notices older than 60 days are not useful to anyone.
    await this.driver.query(
      "delete from community_notices where recipient_hash = $1 and created_at < now() - interval '60 days'",
      [viewerHash],
    );
    return result.rows.length;
  }

  /** Adds one already-processed photo to the author's own published report. */
  async addPhoto(
    reportId: string,
    authorHash: string,
    photo: { bytes: Buffer; width: number; height: number },
    approved = true,
  ): Promise<CommunityResult<CommunityPhoto>> {
    return this.driver.transaction(async (tx) => {
      const report = await tx.query(
        "select 1 from community_reports where id = $1 and author_hash = $2 and status = 'published'",
        [reportId, authorHash],
      );
      if (report.rows.length === 0) {
        return { ok: false as const, code: "not_found", message: "Report not found, or it is not yours." };
      }
      const existing = await tx.query<{ position: number }>(
        "select position from community_media where report_id = $1 order by position",
        [reportId],
      );
      const used = new Set(existing.rows.map((row) => num(row.position)));
      let position = -1;
      for (let candidate = 0; candidate < MAX_PHOTOS; candidate += 1) {
        if (!used.has(candidate)) {
          position = candidate;
          break;
        }
      }
      if (position < 0) {
        return { ok: false as const, code: "photo_limit", message: `A report can have up to ${MAX_PHOTOS} photos.` };
      }
      const inserted = await tx.query<{ id: string }>(
        `insert into community_media (report_id, position, mime, width, height, bytes, author_hash, approved)
         values ($1, $2, 'image/jpeg', $3, $4, $5, $6, $7) returning id`,
        [reportId, position, photo.width, photo.height, photo.bytes, authorHash, approved],
      );
      const id = inserted.rows[0]?.id;
      if (!id) throw new Error("Photo insert returned no id.");
      return { ok: true as const, data: { id, width: photo.width, height: photo.height, pending: !approved } };
    });
  }

  async removePhoto(photoId: string, authorHash: string): Promise<CommunityResult<{ removed: true }>> {
    const result = await this.driver.query(
      "delete from community_media where id = $1 and author_hash = $2 returning id",
      [photoId, authorHash],
    );
    if (result.rows.length === 0) return { ok: false, code: "not_found", message: "Photo not found." };
    return { ok: true, data: { removed: true } };
  }

  /** Public photo bytes: only while the report is published, and approved (or yours). */
  async getPhoto(photoId: string, viewerHash: string | null = null): Promise<{ mime: string; bytes: Buffer } | null> {
    const result = await this.driver.query(
      `select m.mime, m.bytes from community_media m
       join community_reports r on r.id = m.report_id and r.status = 'published'
       where m.id = $1 and (m.approved or m.author_hash = $2)`,
      [photoId, viewerHash ?? ""],
    );
    return this.mediaRow(result.rows[0]);
  }

  /** Reviewer photo bytes: regardless of report status, so hidden posts can be judged. */
  async getPhotoForReview(photoId: string): Promise<{ mime: string; bytes: Buffer } | null> {
    const result = await this.driver.query("select mime, bytes from community_media where id = $1", [photoId]);
    return this.mediaRow(result.rows[0]);
  }

  private mediaRow(row: DatabaseRow | undefined): { mime: string; bytes: Buffer } | null {
    if (!row) return null;
    const raw = row.bytes as unknown;
    const bytes = Buffer.isBuffer(raw) ? raw : raw instanceof Uint8Array ? Buffer.from(raw) : null;
    if (!bytes) return null;
    return { mime: String(row.mime), bytes };
  }

  /**
   * Published community reports over the recent window, grouped by state and local government (null when
   * the report named none), for the map layer.
   */
  async mapCounts(days: number): Promise<{ stateId: string; lga: string | null; count: number }[]> {
    const result = await this.driver.query(
      `select state_id, lga, count(*)::int as n
       from community_reports
       where status = 'published' and created_at > now() - make_interval(days => $1)
       group by state_id, lga
       order by n desc`,
      [days],
    );
    return result.rows.map((row) => ({
      stateId: String(row.state_id),
      lga: (row.lga as string | null) ?? null,
      count: num(row.n),
    }));
  }

  /** Short description of a flagged item, for reviewer alerts. */
  async describeTarget(target: CommunityTarget, id: string): Promise<string | null> {
    const result =
      target === "report"
        ? await this.driver.query("select title as text from community_reports where id = $1", [id])
        : await this.driver.query("select body as text from community_comments where id = $1", [id]);
    const text = result.rows[0]?.text;
    return typeof text === "string" ? text.slice(0, 120) : null;
  }
  // ---- Problem reports ----------------------------------------------------------------------

  async createProblem(input: CreateProblemInput, reporterHash: string): Promise<CommunityResult<{ id: string }>> {
    return this.driver.transaction(async (tx) => {
      const recent = await tx.query<{ day: unknown; same: unknown }>(
        `select count(*)::int as day,
                count(*) filter (where message = $2 and kind = $3)::int as same
         from community_problem_reports
         where reporter_hash = $1 and created_at > now() - interval '24 hours'`,
        [reporterHash, input.message, input.kind],
      );
      if (num(recent.rows[0]?.same) > 0) {
        return { ok: false as const, code: "duplicate", message: "You already sent this. We have it." };
      }
      if (num(recent.rows[0]?.day) >= 5) {
        return { ok: false as const, code: "daily_limit", message: "You have sent several reports today. Please wait before sending more." };
      }
      const inserted = await tx.query<{ id: string }>(
        `insert into community_problem_reports (kind, message, post_url, contact, reporter_hash)
         values ($1, $2, $3, $4, $5) returning id`,
        [input.kind, input.message, input.postUrl || null, input.contact || null, reporterHash],
      );
      const id = inserted.rows[0]?.id;
      if (!id) throw new Error("Problem insert returned no id.");
      return { ok: true as const, data: { id } };
    });
  }

  /** Open problem reports for reviewers, takedown requests first. */
  async listOpenProblems(limit = 100): Promise<CommunityProblemItem[]> {
    const result = await this.driver.query(
      `select id, kind, message, post_url, contact, status, created_at
       from community_problem_reports
       where status = 'open'
       order by (kind = 'illegal_content') desc, (kind = 'about_me') desc, created_at asc
       limit $1`,
      [limit],
    );
    return result.rows.map((row) => ({
      id: String(row.id),
      kind: row.kind as ProblemKind,
      message: String(row.message),
      postUrl: (row.post_url as string | null) ?? null,
      contact: (row.contact as string | null) ?? null,
      status: row.status as "open" | "handled",
      createdAt: iso(row.created_at),
    }));
  }

  async handleProblem(id: string, reviewerId: string, note: string | null): Promise<CommunityResult<{ handled: true }>> {
    const result = await this.driver.query(
      `update community_problem_reports
       set status = 'handled', handled_by = $2, handled_at = now(), handling_note = $3
       where id = $1 and status = 'open' returning id`,
      [id, reviewerId, note],
    );
    if (result.rows.length === 0) return { ok: false, code: "not_found", message: "Report not found, or already handled." };
    return { ok: true, data: { handled: true } };
  }

  /**
   * Deletes data nobody needs any more: removed posts after 90 days, handled problem reports after 180,
   * notification devices that failed for 30 days, expired sessions, and notices after 60 days. Safe to run
   * at any time and as often as you like; the app calls it now and then as people use it.
   */
  async purgeExpired(): Promise<Record<string, number>> {
    const run = async (sql: string): Promise<number> => (await this.driver.query(`${sql} returning 1`)).rows.length;
    return {
      removedReports: await run(
        "delete from community_reports where status = 'removed' and coalesce(moderated_at, created_at) < now() - interval '90 days'",
      ),
      removedComments: await run(
        "delete from community_comments where status = 'removed' and coalesce(moderated_at, created_at) < now() - interval '90 days'",
      ),
      handledProblems: await run(
        "delete from community_problem_reports where status = 'handled' and handled_at < now() - interval '180 days'",
      ),
      deadDevices: await run(
        "delete from community_push_subscriptions where failed_at is not null and failed_at < now() - interval '30 days'",
      ),
      expiredSessions: await run("delete from community_sessions where expires_at < now()"),
      oldNotices: await run("delete from community_notices where created_at < now() - interval '60 days'"),
    };
  }
}
