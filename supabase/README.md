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
    export SUPABASE_DB_URL='postgresql://postgres.<ref>:...@aws-<n>-<region>.pooler.supabase.com:5432/postgres'
    .venv/bin/python -m digger_pipeline run                  # latest dump, streamed (about 11 GB gzipped)
    .venv/bin/python -m digger_pipeline run --file PATH.xml.gz   # a local dump
    .venv/bin/python -m digger_pipeline size                 # table and index sizes

The load fails (exit code 2, old data stays live) if the row count moves more
than 20% from the previous dump; `--force` overrides. In GitHub Actions the
`Discogs dump` workflow runs monthly (cron `0 6 3 * *`) and on demand, using
the repository secret `SUPABASE_DB_URL`. Use the project's Session pooler connection string
(port 5432 on `*.pooler.supabase.com`): the direct host is IPv6-only and GitHub's runners can't
reach it, and the Transaction pooler can't hold the load's long transaction.

## Which Supabase plan
Measured on the 2026-12-01 dump with the `Measure dump size` workflow (run 49386613542, about
20 minutes on a GitHub runner):

| | Size |
|---|---|
| Rows in `releases` (Electronic vinyl) | 1,427,529 |
| `releases` table data | 485 MB |
| Trigram search index | 180 MB |
| Primary key index | 31 MB |
| Whole database | 704 MB |

That is over the free plan's 500 MB. A load also builds `releases_staging` next to the live
table before the swap, so usage peaks near twice the table size (about 1.4 GB) during each
monthly load. Dropping catalog search (the trigram index, and the `title`/`artists` columns
only it needs) would bring the steady size under 500 MB but not the peak. Plan not chosen yet.
