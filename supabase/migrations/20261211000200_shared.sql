begin;
alter table sanctuary_private.owner enable row level security;
alter table sanctuary_private.owner rename column singleton to slot;
alter table sanctuary_private.owner drop constraint owner_singleton_check;
-- Two unique boolean slots limit the shared journal to two approved Auth users.
-- Populate their project-specific UUIDs privately in the dashboard.
commit;
