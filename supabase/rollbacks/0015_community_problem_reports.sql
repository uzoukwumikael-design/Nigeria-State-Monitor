-- Rollback for 0015. Deletes all problem reports.

set search_path = public, extensions;

drop table if exists community_problem_reports;
