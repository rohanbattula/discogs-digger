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
  -- Rank at most 1000 matches: a broad query ("house") matches most of the
  -- catalog, and ranking every match would pass the API's statement timeout.
  select c.id, c.title, c.artists, c.year, c.country, c.labels, c.styles,
         c.format_descriptions, c.video_ids, c.video_titles, c.master_id
  from (
    select r.*, public.release_search_text(r.artists, r.title, r.labels) as search_text
    from public.releases r
    where length(trim(q)) >= 3
      and public.release_search_text(r.artists, r.title, r.labels)
          like '%' || replace(replace(replace(lower(trim(q)), '\', '\\'), '%', '\%'), '_', '\_') || '%'
    limit 1000
  ) c
  order by public.similarity(c.search_text, lower(trim(q))) desc, c.id
  limit greatest(1, least(coalesce(lim, 50), 100))
$$;

revoke execute on function public.search_catalog(text, int) from public;
grant execute on function public.search_catalog(text, int) to anon, authenticated, service_role;
