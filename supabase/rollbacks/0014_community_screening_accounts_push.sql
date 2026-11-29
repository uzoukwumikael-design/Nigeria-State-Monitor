-- Rollback for 0014. Removes accounts, sessions and push subscriptions, and the new notice kinds.

set search_path = public, extensions;

drop table if exists community_push_subscriptions;
drop table if exists community_sessions;
drop table if exists community_accounts;

delete from community_notices
  where kind in ('post_held', 'post_hidden', 'post_removed', 'post_restored', 'photo_rejected');
alter table community_notices drop column if exists target_type;
alter table community_notices drop constraint community_notices_kind_check;
alter table community_notices add constraint community_notices_kind_check
  check (kind in ('comment_on_report', 'reply_to_comment'));

drop index if exists community_media_pending_idx;
alter table community_media drop column if exists approved;
alter table community_comments drop column if exists screen_reason;
alter table community_reports drop column if exists screen_reason;
