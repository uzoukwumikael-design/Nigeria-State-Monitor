-- Rollback for 0013. Removes notices and photos, and deletes replies (top-level comments are kept).

set search_path = public, extensions;

drop table if exists community_media;
drop table if exists community_notices;
drop trigger if exists community_comments_check_reply on community_comments;
drop function if exists community_check_reply();
delete from community_comments where parent_id is not null;
drop index if exists community_comments_parent_idx;
alter table community_comments drop column if exists parent_id;
