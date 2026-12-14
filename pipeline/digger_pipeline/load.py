"""COPY kept releases into a staging table, then swap it in atomically."""

from __future__ import annotations

import datetime as dt
import re
from dataclasses import dataclass
from typing import Iterable, Optional

import psycopg
from psycopg.types.json import Jsonb

from .parse import COLUMNS, Release, StyleMap

MAX_CHANGE = 0.20


class CountCheckError(Exception):
    """Row count moved by more than the allowed fraction since the last dump."""


@dataclass
class LoadResult:
    dump_date: dt.date
    row_count: int
    max_release_id: int
    previous_count: Optional[int]


def count_ok(old: Optional[int], new: int, limit: float = MAX_CHANGE) -> bool:
    """B1.7: False when |new-old|/old exceeds `limit`. No previous dump passes."""
    if not old:
        return True
    return abs(new - old) / old <= limit


def load_styles(conn: psycopg.Connection) -> StyleMap:
    rows = conn.execute("select name, id from public.styles").fetchall()
    return StyleMap({name: sid for name, sid in rows})


def _row(r: Release) -> tuple:
    return (
        r.id, r.title, r.artists, r.year, r.country, Jsonb(r.labels), r.styles,
        r.format_descriptions, r.video_ids, r.video_titles, r.master_id,
    )


def _create_staging(conn: psycopg.Connection) -> None:
    conn.execute("drop table if exists public.releases_staging")
    # Indexes are built after the COPY, which is much faster than maintaining
    # them row by row.
    conn.execute(
        "create table public.releases_staging "
        "(like public.releases including defaults including constraints)"
    )


def copy_rows(conn: psycopg.Connection, rows: Iterable[Release]) -> int:
    cols = ", ".join(COLUMNS)
    count = 0
    with conn.cursor() as cur:
        with cur.copy(f"copy public.releases_staging ({cols}) from stdin") as copy:
            for r in rows:
                copy.write_row(_row(r))
                count += 1
    return count


_INDEX_HEAD = re.compile(
    r"^CREATE (UNIQUE )?INDEX (\S+) ON (?:ONLY )?public\.releases USING ", re.I
)


def _build_indexes(conn: psycopg.Connection) -> list:
    """Primary key, plus a copy of every other index on the live table.

    Returns (staging_name, final_name) for the non-key indexes so the swap can
    rename them.
    """
    conn.execute("alter table public.releases_staging add primary key (id)")
    renames = []
    defs = conn.execute(
        "select i.indexname, i.indexdef from pg_indexes i "
        "where i.schemaname = 'public' and i.tablename = 'releases' "
        "and i.indexname not in (select conname from pg_constraint "
        "  where conrelid = 'public.releases'::regclass and contype = 'p') "
        "order by i.indexname"
    ).fetchall()
    for name, indexdef in defs:
        m = _INDEX_HEAD.match(indexdef)
        if not m:
            raise RuntimeError(f"cannot copy index definition: {indexdef}")
        staging_name = f"{name}_staging"
        sql = (
            f"CREATE {m.group(1) or ''}INDEX {staging_name} "
            f"ON public.releases_staging USING " + indexdef[m.end():]
        )
        conn.execute(sql)
        renames.append((staging_name, name))
    return renames


def load(
    conninfo: str,
    rows: Iterable[Release],
    styles: StyleMap,
    dump_date: dt.date,
    stats,
    force: bool = False,
    log=print,
    connection: Optional[psycopg.Connection] = None,
) -> LoadResult:
    """Load `rows` and swap them in. Raises CountCheckError (old data stays live)."""
    conn = connection or psycopg.connect(conninfo, autocommit=True)
    try:
        _create_staging(conn)
        copied = copy_rows(conn, rows)
        log(f"copied {copied:,} rows to staging; building indexes")
        index_renames = _build_indexes(conn)
        conn.execute("analyze public.releases_staging")
        return _swap(conn, styles, dump_date, copied, stats.max_id, index_renames, force, log)
    finally:
        try:
            conn.execute("drop table if exists public.releases_staging")
        finally:
            if connection is None:
                conn.close()


def _swap(conn, styles, dump_date, count, max_id, index_renames, force, log) -> LoadResult:
    with conn.transaction():
        previous = conn.execute(
            "select row_count from public.dump_meta order by dump_date desc limit 1"
        ).fetchone()
        previous_count = previous[0] if previous else None
        if not count_ok(previous_count, count):
            msg = (
                f"row count {count:,} differs from the previous dump's "
                f"{previous_count:,} by more than {MAX_CHANGE:.0%}"
            )
            if not force:
                raise CountCheckError(msg + "; old data left live (use --force to override)")
            log(f"WARNING: {msg}; continuing because of --force")

        for name, sid in styles.new.items():
            conn.execute(
                "insert into public.styles (id, name) values (%s, %s) on conflict do nothing",
                (sid, name),
            )
        conn.execute("alter table public.releases rename to releases_old")
        conn.execute("alter table public.releases_staging rename to releases")
        conn.execute("alter table public.releases enable row level security")
        conn.execute("revoke all on public.releases from anon, authenticated")
        conn.execute("grant all on public.releases to service_role")
        conn.execute("drop table public.releases_old")
        conn.execute(
            "alter table public.releases rename constraint releases_staging_pkey to releases_pkey"
        )
        for staging_name, final_name in index_renames:
            conn.execute(f"alter index public.{staging_name} rename to {final_name}")
        conn.execute(
            "insert into public.dump_meta (dump_date, max_release_id, row_count) "
            "values (%s, %s, %s) on conflict (dump_date) do update set "
            "max_release_id = excluded.max_release_id, row_count = excluded.row_count, "
            "loaded_at = now()",
            (dump_date, max_id, count),
        )
    return LoadResult(dump_date, count, max_id, previous_count)


def size_report(conn: psycopg.Connection) -> str:
    def pretty(sql: str, *args) -> str:
        return conn.execute(sql, args).fetchone()[0]

    lines = []
    for table in ("releases", "styles"):
        lines.append(
            f"{table}: total {pretty('select pg_size_pretty(pg_total_relation_size(%s::regclass))', 'public.' + table)}"
            f", table {pretty('select pg_size_pretty(pg_relation_size(%s::regclass))', 'public.' + table)}"
            f", indexes {pretty('select pg_size_pretty(pg_indexes_size(%s::regclass))', 'public.' + table)}"
        )
    rows = conn.execute(
        "select indexname, pg_size_pretty(pg_relation_size(('public.' || indexname)::regclass)) "
        "from pg_indexes where schemaname = 'public' and tablename = 'releases' order by indexname"
    ).fetchall()
    for name, size in rows:
        tag = " (trigram search)" if "trgm" in name else ""
        lines.append(f"  index {name}{tag}: {size}")
    count = conn.execute("select count(*) from public.releases").fetchone()[0]
    lines.append(f"rows in releases: {count:,}")
    lines.append(
        "database total: "
        + pretty("select pg_size_pretty(pg_database_size(current_database()))")
    )
    return "\n".join(lines)
