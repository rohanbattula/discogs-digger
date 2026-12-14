-- M0: release catalog tables and the get_releases lookup (B2, B3).
-- Runs on Supabase and on plain Postgres (CI, tests): the API roles are
-- created only when missing.

do $$
begin
  if not exists (select from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
end
$$;

grant usage on schema public to anon, authenticated, service_role;

create table public.styles (
  id   smallint primary key,
  name text not null unique
);

create table public.releases (
  id                  bigint primary key,
  title               text not null,
  artists             text not null,
  year                smallint,
  country             text,
  -- [{"name": ..., "catno": ...}], first three labels
  labels              jsonb not null default '[]',
  styles              smallint[] not null default '{}',
  format_descriptions text[] not null default '{}',
  video_ids           text[] not null default '{}',
  video_titles        text[] not null default '{}',
  master_id           bigint
);

create table public.dump_meta (
  dump_date      date primary key,
  max_release_id bigint not null,
  row_count      bigint not null,
  loaded_at      timestamptz not null default now()
);

alter table public.styles    enable row level security;
alter table public.releases  enable row level security;
alter table public.dump_meta enable row level security;

-- The app reads the lookup tables directly. releases has no policy and no
-- grant: it is only reachable through get_releases.
create policy styles_read on public.styles
  for select to anon, authenticated using (true);
create policy dump_meta_read on public.dump_meta
  for select to anon, authenticated using (true);

revoke all on public.styles, public.releases, public.dump_meta from anon, authenticated;
grant select on public.styles, public.dump_meta to anon, authenticated;
grant all on public.styles, public.releases, public.dump_meta to service_role;

-- String body (not "begin atomic"): a begin-atomic body binds the table by
-- OID and would break the pipeline's rename swap. The result is declared
-- as a column list rather than "setof releases" for the same reason: a
-- composite return type would stop the old table being dropped after a swap.
create function public.get_releases(ids bigint[])
returns table (
  id bigint, title text, artists text, year smallint, country text,
  labels jsonb, styles smallint[], format_descriptions text[],
  video_ids text[], video_titles text[], master_id bigint
)
language sql stable security definer set search_path = public
as $$
  select r.id, r.title, r.artists, r.year, r.country, r.labels, r.styles,
         r.format_descriptions, r.video_ids, r.video_titles, r.master_id
  from public.releases r
  where r.id = any(ids[1:500])
$$;

revoke execute on function public.get_releases(bigint[]) from public;
grant execute on function public.get_releases(bigint[]) to anon, authenticated, service_role;
