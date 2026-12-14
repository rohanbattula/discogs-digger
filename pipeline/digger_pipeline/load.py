"""Load kept releases into public.releases in place, in committed batches."""

from __future__ import annotations

import datetime as dt
import gzip
import json
import os
import shutil
import tempfile
from dataclasses import dataclass
from typing import Iterable, Iterator, Optional

import psycopg
from psycopg.types.json import Jsonb

from .parse import COLUMNS, Release, StyleMap

MAX_CHANGE = 0.20
BATCH_SIZE = 15_000
DELETE_CHUNK = 10_000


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
        r.id, r.year, r.country, Jsonb(r.labels), r.styles,
        r.format_descriptions, r.video_ids, r.video_titles, r.master_id,
    )


def _spool_line(r: Release) -> bytes:
    return (json.dumps(
        [r.id, r.year, r.country, r.labels, r.styles, r.format_descriptions,
         r.video_ids, r.video_titles, r.master_id],
        ensure_ascii=False, separators=(",", ":"),
    ) + "\n").encode()


def _from_spool(line: bytes) -> Release:
    return Release(*json.loads(line))


def spool_rows(rows: Iterable[Release], path: str) -> set:
    """Write `rows` to a gzipped JSON-lines file; return the ids written.

    A repeated id is written once (the primary key would reject the second).
    """
    ids: set = set()
    with gzip.open(path, "wb", compresslevel=3) as out:
        for r in rows:
            if r.id in ids:
                continue
            ids.add(r.id)
            out.write(_spool_line(r))
    return ids


def _read_spool(path: str) -> Iterator[Release]:
    with gzip.open(path, "rb") as src:
        for line in src:
            yield _from_spool(line)


_BATCH_TABLE = "releases_batch"
_VALUE_COLS = COLUMNS[1:]


def _upsert_sql() -> str:
    cols = ", ".join(COLUMNS)
    sets = ", ".join(f"{c} = excluded.{c}" for c in _VALUE_COLS)
    old = ", ".join(f"public.releases.{c}" for c in _VALUE_COLS)
    new = ", ".join(f"excluded.{c}" for c in _VALUE_COLS)
    # The where clause skips unchanged rows entirely, so a reload of the same
    # data writes no new tuples and leaves no dead ones.
    return (
        f"insert into public.releases ({cols}) select {cols} from {_BATCH_TABLE} "
        f"on conflict (id) do update set {sets} "
        f"where ({old}) is distinct from ({new})"
    )


def _write_batches(conn, spool: str, batch_size: int, log) -> int:
    """COPY each batch into a small temp table, upsert it, commit."""
    cols = ", ".join(COLUMNS)
    conn.execute(
        f"create temp table if not exists {_BATCH_TABLE} "
        "(like public.releases including defaults) on commit delete rows"
    )
    upsert = _upsert_sql()
    done = 0
    batch: list = []

    def flush() -> int:
        with conn.transaction():
            with conn.cursor() as cur:
                with cur.copy(f"copy {_BATCH_TABLE} ({cols}) from stdin") as copy:
                    for r in batch:
                        copy.write_row(_row(r))
            cur = conn.execute(upsert)
            changed = cur.rowcount
        return changed

    changed_total = 0
    for r in _read_spool(spool):
        batch.append(r)
        if len(batch) >= batch_size:
            changed_total += flush()
            done += len(batch)
            batch.clear()
            log(f"wrote {done:,} rows")
    if batch:
        changed_total += flush()
        done += len(batch)
        log(f"wrote {done:,} rows")
    conn.execute(f"drop table if exists {_BATCH_TABLE}")
    log(f"inserted or updated {changed_total:,} rows")
    return changed_total


def _delete_missing(conn, keep_ids: set, chunk: int, log) -> int:
    existing = [r[0] for r in conn.execute("select id from public.releases")]
    gone = [i for i in existing if i not in keep_ids]
    for start in range(0, len(gone), chunk):
        with conn.transaction():
            conn.execute(
                "delete from public.releases where id = any(%s)", (gone[start:start + chunk],)
            )
    log(f"deleted {len(gone):,} releases no longer in the dump")
    return len(gone)


def load(
    conninfo: str,
    rows: Iterable[Release],
    styles: StyleMap,
    dump_date: dt.date,
    stats,
    force: bool = False,
    log=print,
    connection: Optional[psycopg.Connection] = None,
    batch_size: int = BATCH_SIZE,
) -> LoadResult:
    """Update public.releases in place from `rows`.

    The dump is parsed to a compressed spool file first and the row count is
    checked before anything is written: a CountCheckError leaves the database
    untouched. Extra space during the load is one batch plus the changed rows.
    The connection must be in autocommit mode (vacuum cannot run in a
    transaction).
    """
    conn = connection or psycopg.connect(conninfo, autocommit=True)
    spool_dir = tempfile.mkdtemp(prefix="digger_spool_")
    spool = os.path.join(spool_dir, "releases.jsonl.gz")
    try:
        ids = spool_rows(rows, spool)
        count = len(ids)
        log(f"spooled {count:,} releases ({os.path.getsize(spool) / 1e6:,.0f} MB compressed)")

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
        _write_batches(conn, spool, batch_size, log)
        _delete_missing(conn, ids, DELETE_CHUNK, log)
        conn.execute(
            "insert into public.dump_meta (dump_date, max_release_id, row_count) "
            "values (%s, %s, %s) on conflict (dump_date) do update set "
            "max_release_id = excluded.max_release_id, row_count = excluded.row_count, "
            "loaded_at = now()",
            (dump_date, stats.max_id, count),
        )
        log("vacuuming")
        conn.execute("vacuum (analyze) public.releases")
        return LoadResult(dump_date, count, stats.max_id, previous_count)
    finally:
        shutil.rmtree(spool_dir, ignore_errors=True)
        if connection is None:
            conn.close()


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
        lines.append(f"  index {name}: {size}")
    count = conn.execute("select count(*) from public.releases").fetchone()[0]
    lines.append(f"rows in releases: {count:,}")
    # Where the table's bytes go, so a trim can target the biggest columns.
    sums = ", ".join(f"coalesce(sum(pg_column_size({c})), 0)" for c in COLUMNS)
    totals = conn.execute(f"select {sums} from public.releases").fetchone()
    for c, total in sorted(zip(COLUMNS, totals), key=lambda t: -t[1]):
        lines.append(f"  column {c}: {total / 1e6:,.1f} MB")
    lines.append(
        "database total: "
        + pretty("select pg_size_pretty(pg_database_size(current_database()))")
    )
    return "\n".join(lines)
