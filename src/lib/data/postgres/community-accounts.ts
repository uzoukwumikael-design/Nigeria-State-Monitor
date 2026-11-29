import type { DatabaseDriver, DatabaseRow } from "@/lib/data/postgres/driver";

const MAX_PUSH_DEVICES = 5;

export interface AccountRecord {
  id: string;
  username: string;
  passwordHash: string;
  failedAttempts: number;
  lockedUntil: Date | null;
}

export interface PushSubscriptionRecord {
  endpoint: string;
  p256dh: string;
  auth: string;
}

function toAccount(row: DatabaseRow): AccountRecord {
  return {
    id: String(row.id),
    username: String(row.username),
    passwordHash: String(row.password_hash),
    failedAttempts: Number(row.failed_attempts ?? 0),
    lockedUntil: row.locked_until ? new Date(row.locked_until as string | Date) : null,
  };
}

/** Optional accounts, sessions, identity merging and device (push) subscriptions. */
export class CommunityAccountStore {
  constructor(private readonly driver: DatabaseDriver) {}

  async createAccount(username: string, passwordHash: string): Promise<{ id: string } | null> {
    const result = await this.driver.query<{ id: string }>(
      `insert into community_accounts (username, password_hash) values ($1, $2)
       on conflict (username) do nothing returning id`,
      [username, passwordHash],
    );
    const id = result.rows[0]?.id;
    return id ? { id } : null;
  }

  async findByUsername(username: string): Promise<AccountRecord | null> {
    const result = await this.driver.query(
      "select id, username, password_hash, failed_attempts, locked_until from community_accounts where username = $1",
      [username],
    );
    return result.rows[0] ? toAccount(result.rows[0]) : null;
  }

  async findById(id: string): Promise<AccountRecord | null> {
    const result = await this.driver.query(
      "select id, username, password_hash, failed_attempts, locked_until from community_accounts where id = $1",
      [id],
    );
    return result.rows[0] ? toAccount(result.rows[0]) : null;
  }

  /** Counts a wrong password, and locks the account for a while after too many in a row. */
  async recordFailure(id: string, maxAttempts: number, lockMinutes: number): Promise<void> {
    await this.driver.query(
      `update community_accounts
       set failed_attempts = failed_attempts + 1,
           locked_until = case when failed_attempts + 1 >= $2
                               then now() + make_interval(mins => $3) else locked_until end
       where id = $1`,
      [id, maxAttempts, lockMinutes],
    );
  }

  async recordSuccess(id: string): Promise<void> {
    await this.driver.query(
      "update community_accounts set failed_attempts = 0, locked_until = null, last_login_at = now() where id = $1",
      [id],
    );
  }

  async createSession(accountId: string, tokenHash: string, days: number): Promise<void> {
    await this.driver.query(
      `insert into community_sessions (token_hash, account_id, expires_at)
       values ($1, $2, now() + make_interval(days => $3))`,
      [tokenHash, accountId, days],
    );
    // Housekeeping: expired sessions are useless.
    await this.driver.query("delete from community_sessions where account_id = $1 and expires_at < now()", [accountId]);
  }

  async getSession(tokenHash: string): Promise<{ accountId: string; username: string } | null> {
    const result = await this.driver.query<{ account_id: string; username: string }>(
      `select s.account_id, a.username
       from community_sessions s join community_accounts a on a.id = s.account_id
       where s.token_hash = $1 and s.expires_at > now()`,
      [tokenHash],
    );
    const row = result.rows[0];
    return row ? { accountId: row.account_id, username: row.username } : null;
  }

  async deleteSession(tokenHash: string): Promise<void> {
    await this.driver.query("delete from community_sessions where token_hash = $1", [tokenHash]);
  }

  /** Signs the account out everywhere, optionally keeping one session (the one being used). */
  async deleteOtherSessions(accountId: string, keepTokenHash: string | null): Promise<void> {
    await this.driver.query(
      "delete from community_sessions where account_id = $1 and ($2::text is null or token_hash <> $2)",
      [accountId, keepTokenHash],
    );
  }

  async changePassword(accountId: string, passwordHash: string): Promise<void> {
    await this.driver.query(
      "update community_accounts set password_hash = $2, failed_attempts = 0, locked_until = null where id = $1",
      [accountId, passwordHash],
    );
  }

  /**
   * Deletes the account, its sessions, notices and device subscriptions. Posts stay, but are shown as
   * Anonymous and nothing links them to a person any more.
   */
  async deleteAccount(accountId: string, identityHash: string): Promise<void> {
    await this.driver.transaction(async (tx) => {
      await tx.query("delete from community_push_subscriptions where recipient_hash = $1", [identityHash]);
      await tx.query("delete from community_notices where recipient_hash = $1", [identityHash]);
      // The username is personal data: once the account is gone, past posts show "Anonymous".
      await tx.query("update community_reports set author_name = 'Anonymous' where author_hash = $1", [identityHash]);
      await tx.query("update community_comments set author_name = 'Anonymous' where author_hash = $1", [identityHash]);
      await tx.query("delete from community_accounts where id = $1", [accountId]);
    });
  }

  /**
   * Moves everything a browser did as an anonymous visitor (posts, comments, photos, votes, flags,
   * notices, device subscriptions) onto an account, so signing in keeps it. Where both identities voted
   * or flagged the same thing, the account's own choice wins.
   */
  async adoptIdentity(fromHash: string, toHash: string): Promise<void> {
    if (fromHash === toHash) return;
    await this.driver.transaction(async (tx) => {
      await tx.query(
        `delete from community_votes v using community_votes w
         where v.voter_hash = $1 and w.voter_hash = $2
           and ((v.report_id is not null and v.report_id = w.report_id)
             or (v.comment_id is not null and v.comment_id = w.comment_id))`,
        [fromHash, toHash],
      );
      await tx.query(
        `delete from community_flags f using community_flags g
         where f.flagger_hash = $1 and g.flagger_hash = $2
           and ((f.report_id is not null and f.report_id = g.report_id)
             or (f.comment_id is not null and f.comment_id = g.comment_id))`,
        [fromHash, toHash],
      );
      await tx.query("update community_votes set voter_hash = $2 where voter_hash = $1", [fromHash, toHash]);
      await tx.query("update community_flags set flagger_hash = $2 where flagger_hash = $1", [fromHash, toHash]);
      await tx.query("update community_reports set author_hash = $2 where author_hash = $1", [fromHash, toHash]);
      await tx.query("update community_comments set author_hash = $2 where author_hash = $1", [fromHash, toHash]);
      await tx.query("update community_media set author_hash = $2 where author_hash = $1", [fromHash, toHash]);
      await tx.query("update community_notices set recipient_hash = $2 where recipient_hash = $1", [fromHash, toHash]);
      await tx.query("update community_push_subscriptions set recipient_hash = $2 where recipient_hash = $1", [fromHash, toHash]);
    });
  }

  // ---- Device notifications -----------------------------------------------------------------

  async addPushSubscription(recipientHash: string, subscription: PushSubscriptionRecord): Promise<void> {
    await this.driver.transaction(async (tx) => {
      await tx.query(
        `insert into community_push_subscriptions (recipient_hash, endpoint, p256dh, auth)
         values ($1, $2, $3, $4)
         on conflict (endpoint) do update
           set recipient_hash = excluded.recipient_hash, p256dh = excluded.p256dh,
               auth = excluded.auth, failed_at = null`,
        [recipientHash, subscription.endpoint, subscription.p256dh, subscription.auth],
      );
      // Keep only the newest few devices per person.
      await tx.query(
        `delete from community_push_subscriptions
         where recipient_hash = $1 and id not in (
           select id from community_push_subscriptions
           where recipient_hash = $1 order by created_at desc, id limit $2
         )`,
        [recipientHash, MAX_PUSH_DEVICES],
      );
    });
  }

  /** A person turning notifications off on one device. */
  async removeOwnPushSubscription(recipientHash: string, endpoint: string): Promise<boolean> {
    const result = await this.driver.query(
      "delete from community_push_subscriptions where recipient_hash = $1 and endpoint = $2 returning id",
      [recipientHash, endpoint],
    );
    return result.rows.length > 0;
  }

  async listPushSubscriptions(recipientHash: string): Promise<PushSubscriptionRecord[]> {
    const result = await this.driver.query(
      "select endpoint, p256dh, auth from community_push_subscriptions where recipient_hash = $1",
      [recipientHash],
    );
    return result.rows.map((row) => ({
      endpoint: String(row.endpoint),
      p256dh: String(row.p256dh),
      auth: String(row.auth),
    }));
  }

  /** The push service says this device is gone for good. */
  async removePushSubscription(endpoint: string): Promise<void> {
    await this.driver.query("delete from community_push_subscriptions where endpoint = $1", [endpoint]);
  }

  async markPushFailed(endpoint: string): Promise<void> {
    await this.driver.query("update community_push_subscriptions set failed_at = now() where endpoint = $1", [endpoint]);
  }
}
