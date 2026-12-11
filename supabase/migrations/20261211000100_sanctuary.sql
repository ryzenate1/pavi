begin;
create schema if not exists sanctuary_private;
revoke all on schema sanctuary_private from public, anon, authenticated;
create table sanctuary_private.owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid unique not null references auth.users(id) on delete cascade
);
alter table sanctuary_private.owner enable row level security;
revoke all on sanctuary_private.owner from public, anon, authenticated;
create function sanctuary_private.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from sanctuary_private.owner o join auth.sessions s on s.user_id=o.user_id
    where o.user_id=auth.uid() and s.id::text=auth.jwt()->>'session_id'
    and (s.not_after is null or s.not_after > now())
  )
$$;
revoke all on function sanctuary_private.is_owner() from public, anon;
grant usage on schema sanctuary_private to authenticated;
grant execute on function sanctuary_private.is_owner() to authenticated;
create function public.sanctuary_access() returns boolean
language sql stable security invoker set search_path = '' as $$
  select sanctuary_private.is_owner()
$$;
revoke all on function public.sanctuary_access() from public, anon;
grant execute on function public.sanctuary_access() to authenticated;

create table public.portfolio (
 id integer primary key check(id=1), content jsonb not null check(jsonb_typeof(content)='object')
);
create table public.collections (
 id uuid primary key, name text not null, description text not null,
 created_at timestamptz not null default now()
);
create table public.entries (
 id uuid primary key, kind text not null check(kind in ('memory','note','diary')),
 title text not null, body text not null, happened_on date not null,
 collection_id uuid references public.collections(id) on delete set null,
 favorite boolean not null default false, media_type text, filename text,
 size integer check(size between 1 and 41943040),
 thumbnail_size integer check(thumbnail_size between 1 and 262144),
 created_at timestamptz not null default now(),
 check ((kind='memory' and media_type is not null and filename is not null and size is not null)
 or (kind<>'memory' and media_type is null and filename is null and size is null))
);
create index entries_timeline on public.entries(happened_on desc,created_at desc,id desc);
create index entries_album on public.entries(collection_id,happened_on desc,created_at desc);
create table public.media_deletions(id uuid primary key);
do $$
declare t text;
begin
 foreach t in array array['portfolio','collections','entries','media_deletions'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select,insert,update,delete on public.%I to authenticated',t);
  execute format('create policy owner_only on public.%I for all to authenticated using ((select sanctuary_private.is_owner())) with check ((select sanctuary_private.is_owner()))',t);
 end loop;
end $$;
grant select on public.portfolio to anon;
create policy published on public.portfolio for select to anon,authenticated using(true);
create view public.album_list with (security_invoker=true) as
 select c.*,count(e.id) as total,
 (select f.id from public.entries f where f.collection_id=c.id and f.media_type like 'image/%'
 order by f.happened_on desc,f.created_at desc limit 1) as cover
 from public.collections c left join public.entries e on c.id=e.collection_id group by c.id;
revoke all on public.album_list from public,anon;
grant select on public.album_list to authenticated;
create function public.find_entries(term text) returns setof public.entries
language sql stable security invoker set search_path='' as $$
 select * from public.entries where term='' or strpos(lower(title),lower(term))>0
 or strpos(lower(body),lower(term))>0 or strpos(happened_on::text,term)>0
$$;
revoke all on function public.find_entries(text) from public,anon;
grant execute on function public.find_entries(text) to authenticated;
create function sanctuary_private.queue_media() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if old.kind='memory' then insert into public.media_deletions values(old.id) on conflict do nothing; end if;
 return old;
end $$;
create trigger queue_deleted after delete on public.entries for each row execute function sanctuary_private.queue_media();
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('sanctuary','sanctuary',false,41943040,array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime']);
create policy sanctuary_files on storage.objects for all to authenticated
 using(bucket_id='sanctuary' and (select sanctuary_private.is_owner()))
 with check(bucket_id='sanctuary' and (select sanctuary_private.is_owner()));
commit;
