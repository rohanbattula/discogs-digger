# Supabase

Migrations for the Digger release catalog, plus the monthly loader's database
contract. The loader itself lives in `../pipeline`.

## What is here
- `migrations/0001_releases.sql`: `styles`, `releases`, `dump_meta`, row-level
  security, and `get_releases(ids bigint[])` (up to 500 ids per call).
- `migrations/0002_catalog_search.sql`: `pg_trgm` search over artists, title,
  label names and catalogue numbers, and `search_catalog(q, lim)` (capped at
  100). Kept separate so its index size can be measured alone.
- `seed.sql`: three rows for local development.

`releases` has no policy and no grant for `anon`/`authenticated`: the app can
only read it through `get_releases` and `search_catalog` (both
`security definer`). `styles` and `dump_meta` are readable. Only the service
role (the pipeline's DB connection) writes.

## Apply the migrations
Use the Supabase CLI (`supabase db push`), or run the files in order against
the project's database URL (Project settings, Database, connection string):

    psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/0001_releases.sql
    psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/0002_catalog_search.sql
    psql "$SUPABASE_DB_URL" -f supabase/seed.sql   # optional, local dev only

The migrations also run on plain Postgres: they create the `anon`,
`authenticated` and `service_role` roles only when missing.

## Run the pipeline
    cd pipeline
    python3.11 -m venv .venv && .venv/bin/pip install -e ".[dev]"
    export SUPABASE_DB_URL='postgresql://postgres:...@db.<ref>.supabase.co:5432/postgres'
    .venv/bin/python -m digger_pipeline run                  # latest dump, streamed (about 11 GB gzipped)
    .venv/bin/python -m digger_pipeline run --file PATH.xml.gz   # a local dump
    .venv/bin/python -m digger_pipeline size                 # table and index sizes

The load fails (exit code 2, old data stays live) if the row count moves more
than 20% from the previous dump; `--force` overrides. In GitHub Actions the
`Discogs dump` workflow runs monthly (cron `0 6 3 * *`) and on demand, using
the repository secret `SUPABASE_DB_URL`. Use a direct (non-pooled) connection.

## Which Supabase plan
Not decided yet. DECISIONS.md says to measure first: after the first full load,
run `python -m digger_pipeline size` and compare the `releases` total (table plus
indexes, with the trigram index listed on its own) against the plan's database
limit. If it is over, the search index and the `title`/`artists` columns are the
first things to cut. Record the numbers and the chosen plan here.
