-- 0012: community reports forum (user-submitted reports, votes, comments, flags).
-- Community content is NOT part of the verified event pipeline: it never writes
-- to events, articles or candidates, and no event statistic reads these tables.
-- All tables are server-only; the API exposes explicit columns and never the
-- hashed visitor identifiers.

set search_path = public, extensions;

create table community_reports (
  id                uuid primary key default gen_random_uuid(),
  title             text not null check (char_length(title) between 5 and 140),
  body              text not null check (char_length(body) between 20 and 2000),
  category          text not null check (category in (
                      'security', 'politics', 'economy',
                      'infrastructure', 'environment', 'health', 'other'
                    )),
  state_id          text not null references states(id),
  lga               text check (lga is null or char_length(lga) <= 80),
  place             text check (place is null or char_length(place) <= 80),
  occurred_at       timestamptz,
  evidence_url      text check (evidence_url is null or (
                      char_length(evidence_url) <= 300 and evidence_url ~ '^https://'
                    )),
  author_hash       text not null check (author_hash ~ '^[0-9a-f]{64}$'),
  author_name       text not null default 'Anonymous' check (char_length(author_name) between 1 and 30),
  content_hash      text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  status            text not null default 'published' check (status in ('published', 'hidden', 'removed')),
  moderator_cleared boolean not null default false,
  moderated_by      text check (moderated_by is null or moderated_by ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
  moderated_at      timestamptz,
  moderation_note   text check (moderation_note is null or char_length(moderation_note) <= 500),
  created_at        timestamptz not null default now()
);

create index community_reports_feed_idx on community_reports (status, created_at desc);
create index community_reports_state_idx on community_reports (state_id, status, created_at desc);
create index community_reports_author_idx on community_reports (author_hash, created_at desc);

create table community_comments (
  id                uuid primary key default gen_random_uuid(),
  report_id         uuid not null references community_reports(id) on delete cascade,
  body              text not null check (char_length(body) between 2 and 1000),
  stance            text not null check (stance in ('support', 'dispute', 'info')),
  author_hash       text not null check (author_hash ~ '^[0-9a-f]{64}$'),
  author_name       text not null default 'Anonymous' check (char_length(author_name) between 1 and 30),
  status            text not null default 'published' check (status in ('published', 'hidden', 'removed')),
  moderator_cleared boolean not null default false,
  moderated_by      text check (moderated_by is null or moderated_by ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
  moderated_at      timestamptz,
  moderation_note   text check (moderation_note is null or char_length(moderation_note) <= 500),
  created_at        timestamptz not null default now()
);

create index community_comments_report_idx on community_comments (report_id, status, created_at);

-- One vote per visitor per target. Exactly one of report_id / comment_id is set.
create table community_votes (
  id          uuid primary key default gen_random_uuid(),
  report_id   uuid references community_reports(id) on delete cascade,
  comment_id  uuid references community_comments(id) on delete cascade,
  voter_hash  text not null check (voter_hash ~ '^[0-9a-f]{64}$'),
  value       smallint not null check (value in (1, -1)),
  created_at  timestamptz not null default now(),
  constraint community_votes_one_target check ((report_id is null) <> (comment_id is null))
);

create unique index community_votes_report_unique
  on community_votes (report_id, voter_hash) where report_id is not null;
create unique index community_votes_comment_unique
  on community_votes (comment_id, voter_hash) where comment_id is not null;

-- One flag per visitor per target; enough distinct flags auto-hides the item
-- until a reviewer decides.
create table community_flags (
  id           uuid primary key default gen_random_uuid(),
  report_id    uuid references community_reports(id) on delete cascade,
  comment_id   uuid references community_comments(id) on delete cascade,
  flagger_hash text not null check (flagger_hash ~ '^[0-9a-f]{64}$'),
  reason       text not null check (reason in ('spam', 'false_info', 'abusive', 'dangerous', 'other')),
  created_at   timestamptz not null default now(),
  constraint community_flags_one_target check ((report_id is null) <> (comment_id is null))
);

create unique index community_flags_report_unique
  on community_flags (report_id, flagger_hash) where report_id is not null;
create unique index community_flags_comment_unique
  on community_flags (comment_id, flagger_hash) where comment_id is not null;

alter table community_reports enable row level security;
alter table community_comments enable row level security;
alter table community_votes enable row level security;
alter table community_flags enable row level security;

revoke all on table community_reports from anon, authenticated;
revoke all on table community_comments from anon, authenticated;
revoke all on table community_votes from anon, authenticated;
revoke all on table community_flags from anon, authenticated;

grant select, insert, update, delete on table community_reports to service_role;
grant select, insert, update, delete on table community_comments to service_role;
grant select, insert, update, delete on table community_votes to service_role;
grant select, insert, update, delete on table community_flags to service_role;

comment on table community_reports is
  'User-submitted, unverified reports. Never merged into events or counted in event statistics.';
comment on table community_votes is
  'Up/down votes on reports and comments. Votes show opinion, not verification.';
