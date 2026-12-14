-- M0: server-side catalog search (Search tab). Separate from 0001 so the
-- size of its index can be measured on its own.

create extension if not exists pg_trgm schema public;

-- Searchable text: artists, title, label names and catalogue numbers.
create function public.release_search_text(artists text, title text, labels jsonb)
returns text
language sql immutable parallel safe
as $$
  select lower(
    artists || ' ' || title || ' '
    || coalesce(jsonb_path_query_array(labels, '$[*].name')::text, '') || ' '
    || coalesce(jsonb_path_query_array(labels, '$[*].catno')::text, '')
  )
$$;

create index releases_search_trgm on public.releases
  using gin (public.release_search_text(artists, title, labels) public.gin_trgm_ops);

create function public.search_catalog(q text, lim int default 50)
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
  where length(trim(q)) >= 3
    and public.release_search_text(r.artists, r.title, r.labels)
        like '%' || replace(replace(replace(lower(trim(q)), '\', '\\'), '%', '\%'), '_', '\_') || '%'
  order by public.similarity(public.release_search_text(r.artists, r.title, r.labels), lower(trim(q))) desc, r.id
  limit greatest(1, least(coalesce(lim, 50), 100))
$$;

revoke execute on function public.search_catalog(text, int) from public;
grant execute on function public.search_catalog(text, int) to anon, authenticated, service_role;
