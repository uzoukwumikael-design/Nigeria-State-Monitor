-- 0014: community screening and approvals, author notices, optional accounts, device notifications.
-- Still server-only and still separate from the verified event pipeline.

set search_path = public, extensions;

-- Automatic text screening holds a post for review instead of publishing it.
alter table community_reports
  add column screen_reason text check (screen_reason is null or char_length(screen_reason) <= 80);
alter table community_comments
  add column screen_reason text check (screen_reason is null or char_length(screen_reason) <= 80);

-- Photo pre-moderation: when approval is required, a new photo is public only once approved.
alter table community_media add column approved boolean not null default true;
create index community_media_pending_idx on community_media (created_at) where approved = false;

-- Authors are told what happened to their posts.
alter table community_notices drop constraint community_notices_kind_check;
alter table community_notices add constraint community_notices_kind_check check (kind in (
  'comment_on_report', 'reply_to_comment',
  'post_held', 'post_hidden', 'post_removed', 'post_restored', 'photo_rejected'
));
alter table community_notices
  add column target_type text check (target_type is null or target_type in ('report', 'comment', 'photo'));

-- Optional accounts: username and password, no email. Signing in carries a person's votes,
-- posts and notices between devices. Passwords are stored only as salted scrypt hashes.
create table community_accounts (
  id              uuid primary key default gen_random_uuid(),
  username        text not null check (username ~ '^[a-z0-9_]{3,20}$'),
  password_hash   text not null check (char_length(password_hash) between 40 and 400),
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  locked_until    timestamptz,
  created_at      timestamptz not null default now(),
  last_login_at   timestamptz
);
create unique index community_accounts_username_idx on community_accounts (username);

create table community_sessions (
  token_hash  text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  account_id  uuid not null references community_accounts(id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index community_sessions_account_idx on community_sessions (account_id);
create index community_sessions_expiry_idx on community_sessions (expires_at);

-- Web push subscriptions, keyed by the same hashed identity that owns notices.
create table community_push_subscriptions (
  id              uuid primary key default gen_random_uuid(),
  recipient_hash  text not null check (recipient_hash ~ '^[0-9a-f]{64}$'),
  endpoint        text not null check (endpoint ~ '^https://' and char_length(endpoint) <= 600),
  p256dh          text not null check (char_length(p256dh) between 20 and 200),
  auth            text not null check (char_length(auth) between 8 and 100),
  created_at      timestamptz not null default now(),
  failed_at       timestamptz
);
create unique index community_push_endpoint_idx on community_push_subscriptions (endpoint);
create index community_push_recipient_idx on community_push_subscriptions (recipient_hash);

alter table community_accounts enable row level security;
alter table community_sessions enable row level security;
alter table community_push_subscriptions enable row level security;

revoke all on table community_accounts from anon, authenticated;
revoke all on table community_sessions from anon, authenticated;
revoke all on table community_push_subscriptions from anon, authenticated;

grant select, insert, update, delete on table community_accounts to service_role;
grant select, insert, update, delete on table community_sessions to service_role;
grant select, insert, update, delete on table community_push_subscriptions to service_role;

comment on table community_accounts is
  'Optional community accounts (username and scrypt password hash, no email). No password recovery.';
comment on table community_sessions is
  'Signed-in sessions. Only a SHA-256 hash of the cookie token is stored.';
comment on table community_push_subscriptions is
  'Browser push endpoints for reply notices. Endpoints are removed when the push service reports them gone.';
