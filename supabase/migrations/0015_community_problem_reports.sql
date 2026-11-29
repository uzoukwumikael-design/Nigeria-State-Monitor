-- 0015: "report a problem" submissions (takedown requests, "this post is about me", privacy requests,
-- bugs). Private to reviewers; never shown publicly.

set search_path = public, extensions;

create table community_problem_reports (
  id             uuid primary key default gen_random_uuid(),
  kind           text not null check (kind in ('illegal_content', 'about_me', 'privacy_request', 'bug', 'other')),
  message        text not null check (char_length(message) between 10 and 2000),
  post_url       text check (post_url is null or char_length(post_url) <= 300),
  contact        text check (contact is null or char_length(contact) <= 120),
  reporter_hash  text not null check (reporter_hash ~ '^[0-9a-f]{64}$'),
  status         text not null default 'open' check (status in ('open', 'handled')),
  handled_by     text check (handled_by is null or handled_by ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
  handled_at     timestamptz,
  handling_note  text check (handling_note is null or char_length(handling_note) <= 500),
  created_at     timestamptz not null default now()
);

create index community_problem_open_idx on community_problem_reports (created_at desc) where status = 'open';
create index community_problem_reporter_idx on community_problem_reports (reporter_hash, created_at desc);

alter table community_problem_reports enable row level security;
revoke all on table community_problem_reports from anon, authenticated;
grant select, insert, update, delete on table community_problem_reports to service_role;

comment on table community_problem_reports is
  'Problem and takedown reports from the public. Private to reviewers. Handled ones are deleted after 180 days.';
