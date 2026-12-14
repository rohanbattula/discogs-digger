"""python -m digger_pipeline run [--file PATH] [--url URL] [--force] | size"""

from __future__ import annotations

import argparse
import datetime as dt
import os
import sys

import psycopg

from . import dump_source
from .load import CountCheckError, load, load_styles, size_report
from .parse import Stats, iter_releases


def _db_url(args) -> str:
    url = args.db_url or os.environ.get("SUPABASE_DB_URL") or os.environ.get("DATABASE_URL")
    if not url:
        raise SystemExit("set SUPABASE_DB_URL (or pass --db-url)")
    return url


def cmd_run(args) -> int:
    if args.file:
        source = args.file
        dump_date = dump_source.date_from_name(args.file) or dt.date.today()
    elif args.url:
        source = args.url
        dump_date = dump_source.date_from_name(args.url) or dt.date.today()
    else:
        dump_date, source = dump_source.latest_dump()
    print(f"dump {dump_date}: {source}", flush=True)

    conninfo = _db_url(args)
    with psycopg.connect(conninfo, autocommit=True) as conn:
        styles = load_styles(conn)
        stats = Stats()
        stream = dump_source.open_stream(source)
        try:
            rows = iter_releases(stream, styles, stats)
            try:
                result = load(conninfo, rows, styles, dump_date, stats, force=args.force, connection=conn)
            except CountCheckError as err:
                print(f"ERROR: {err}", file=sys.stderr)
                return 2
        finally:
            stream.close()
    print(
        f"done: parsed {stats.parsed:,}, kept {result.row_count:,}, "
        f"max release id {result.max_release_id}, previous count {result.previous_count}"
    )
    return 0


def cmd_size(args) -> int:
    with psycopg.connect(_db_url(args), autocommit=True) as conn:
        print(size_report(conn))
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(prog="digger_pipeline")
    parser.add_argument("--db-url", help="Postgres URL (default: $SUPABASE_DB_URL)")
    sub = parser.add_subparsers(dest="command", required=True)
    run = sub.add_parser("run", help="load the latest (or a given) releases dump")
    run.add_argument("--file", help="local .xml or .xml.gz instead of downloading")
    run.add_argument("--url", help="dump URL instead of looking up the latest")
    run.add_argument("--force", action="store_true", help="skip the 20%% row-count check")
    run.set_defaults(func=cmd_run)
    size = sub.add_parser("size", help="print table and index sizes")
    size.set_defaults(func=cmd_size)
    args = parser.parse_args(argv)
    return args.func(args)
