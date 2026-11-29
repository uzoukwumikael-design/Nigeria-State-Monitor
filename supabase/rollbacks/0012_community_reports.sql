-- Rollback for 0012. Removes the community forum and all its content.

set search_path = public, extensions;

drop table if exists community_flags;
drop table if exists community_votes;
drop table if exists community_comments;
drop table if exists community_reports;
