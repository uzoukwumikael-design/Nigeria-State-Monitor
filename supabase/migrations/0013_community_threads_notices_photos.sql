-- 0013: community reply threads, "someone replied" notices, optional report photos,
-- and a per-visitor hourly write log used by abuse limits.
-- Still server-only and still separate from the verified event pipeline.

set search_path = public, extensions;

-- One level of replies: a reply points at a top-level comment on the same report.
alter table community_comments
  add column parent_id uuid references community_comments(id) on delete cascade;

create index community_comments_parent_idx on community_comments (parent_id) where parent_id is not null;

-- A reply must belong to the same report as its parent and the parent must be top-level.
create function community_check_reply() returns trigger
language plpgsql as $$
declare
  parent_report uuid;
  parent_parent uuid;
begin
  if new.parent_id is null then
    return new;
  end if;
  select report_id, parent_id into parent_report, parent_parent
    from community_comments where id = new.parent_id;
  if parent_report is null then
    raise exception 'reply parent not found';
  end if;
  if parent_report <> new.report_id then
    raise exception 'reply must be on the same report as its parent';
  end if;
  if parent_parent is not null then
    raise exception 'replies cannot be nested more than one level';
  end if;
  return new;
end;
$$;

create trigger community_comments_check_reply
  before insert on community_comments
  for each row execute function community_check_reply();

-- In-app notices for the browser that wrote the report or comment being answered.
create table community_notices (
  id             uuid primary key default gen_random_uuid(),
  recipient_hash text not null check (recipient_hash ~ '^[0-9a-f]{64}$'),
  report_id      uuid not null references community_reports(id) on delete cascade,
  comment_id     uuid references community_comments(id) on delete cascade,
  kind           text not null check (kind in ('comment_on_report', 'reply_to_comment')),
  actor_name     text not null check (char_length(actor_name) between 1 and 30),
  stance         text check (stance is null or stance in ('support', 'dispute', 'info')),
  read_at        timestamptz,
  created_at     timestamptz not null default now()
);

create index community_notices_recipient_idx
  on community_notices (recipient_hash, created_at desc);
create index community_notices_unread_idx
  on community_notices (recipient_hash) where read_at is null;

-- Optional photos. Re-encoded by the server (metadata such as GPS stripped) and
-- stored as bytes. Served only through the API, only while the report is published.
create table community_media (
  id           uuid primary key default gen_random_uuid(),
  report_id    uuid not null references community_reports(id) on delete cascade,
  position     smallint not null check (position between 0 and 2),
  mime         text not null check (mime = 'image/jpeg'),
  width        integer not null check (width between 1 and 4096),
  height       integer not null check (height between 1 and 4096),
  bytes        bytea not null check (octet_length(bytes) between 1 and 600000),
  author_hash  text not null check (author_hash ~ '^[0-9a-f]{64}$'),
  created_at   timestamptz not null default now(),
  unique (report_id, position)
);

alter table community_notices enable row level security;
alter table community_media enable row level security;

revoke all on table community_notices from anon, authenticated;
revoke all on table community_media from anon, authenticated;

grant select, insert, update, delete on table community_notices to service_role;
grant select, insert, update, delete on table community_media to service_role;

comment on table community_notices is
  'In-app notices keyed by hashed visitor id. Never shown to anyone but the matching browser.';
comment on table community_media is
  'User photos, re-encoded and metadata-stripped by the server. Off unless COMMUNITY_PHOTOS=on.';
