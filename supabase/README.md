# Supabase

Migrations for the Digger release catalog, plus the monthly loader's database
contract. The loader itself lives in `../pipeline`.

## What is here
- `migrations/0001_releases.sql`: `styles`, `releases`, `dump_meta`, row-level
  security, and `get_releases(ids bigint[])` (up to 500 ids per call).
- `seed.sql`: three rows for local development.

`releases` has no policy and no grant for `anon`/`authenticated`: the app can
only read it through `get_releases` (`security definer`). `styles` and
`dump_meta` are readable. Only the service role (the pipeline's DB
connection) writes.

There is no catalog search and `releases` has no title or artists: the app
takes those from the Discogs inventory (see "Which Supabase plan").

## Apply the migrations
Use the Supabase CLI (`supabase db push`), or run the files in order against
the project's database URL (Project settings, Database, connection string):

    psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/0001_releases.sql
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

The load updates `releases` in place, so the database never holds a second
copy of the table:
1. It parses the whole dump into a gzipped spool file on the runner's disk and
   counts the kept rows.
2. It fails with exit code 2, before writing anything, if that count moves
   more than 20% from the previous dump's; `--force` overrides.
3. It copies the rows in batches of 15,000 into a temporary table and upserts
   each batch, committing per batch. A row is only written when it differs
   from the stored one, so unchanged releases leave no dead tuples.
4. It deletes releases that are no longer in the dump (in chunks), records the
   dump in `dump_meta`, and runs `vacuum (analyze) public.releases`.

Extra space during a load is one batch plus the rows that changed. A load that
stops partway leaves the table partly updated; run it again. In GitHub Actions
the `Discogs dump` workflow runs monthly (cron `0 6 3 * *`) and on demand,
using the repository secret `SUPABASE_DB_URL`. Use the project's Session pooler
connection string (port 5432 on `*.pooler.supabase.com`): the direct host is
IPv6-only and GitHub's runners can't reach it. `Measure dump size` loads the
latest dump twice into a throwaway Postgres and reports sizes after each load.

## Which Supabase plan
The free plan (500 MB database; over that the database goes read-only). The
first full load, on the 2026-12-01 dump (`Measure dump size` run 49386613542),
measured:

| | Size |
|---|---|
| Rows in `releases` (Electronic vinyl) | 1,427,529 |
| `releases` table data | 485 MB |
| Trigram search index | 180 MB |
| Primary key index | 31 MB |
| Whole database | 704 MB |

That was too big, so catalog search was dropped: the trigram index, and the
`title` and `artists` columns only it used. The app gets artist and title from
the Discogs inventory. The load also no longer builds a staging copy, which
would have peaked near twice the table size. Sizes without those columns have
not been measured yet; run `Measure dump size` to check.
