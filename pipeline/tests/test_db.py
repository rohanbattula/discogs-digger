"""Database tests against an embedded Postgres (pgserver)."""

import datetime as dt
import gzip
import io
import os
import uuid

import psycopg
import pytest

from conftest import KEPT_IDS, MIGRATIONS, make_xml
from digger_pipeline import cli
from digger_pipeline.dump_source import open_stream
from digger_pipeline.load import CountCheckError, load, load_styles
from digger_pipeline.parse import Stats, iter_releases


@pytest.fixture(scope="session")
def pg_admin_url(tmp_path_factory):
    """Admin URL of a Postgres to test against.

    Uses $TEST_DATABASE_URL when set (CI: a postgres:15 service with
    contrib extensions), else an embedded server from pgserver.
    """
    external = os.environ.get("TEST_DATABASE_URL")
    if external:
        return external
    try:
        import pgserver
        server = pgserver.get_server(tmp_path_factory.mktemp("pgdata"), cleanup_mode="stop")
        return server.get_uri()
    except Exception as err:  # pragma: no cover - environment dependent
        pytest.skip(f"embedded Postgres (pgserver) could not start: {err}")


def _new_db(admin_url, migrations):
    name = f"t_{uuid.uuid4().hex[:12]}"
    with psycopg.connect(admin_url, autocommit=True) as admin:
        admin.execute(f'create database "{name}"')
    base, _, query = admin_url.partition("?")
    url = base.rsplit("/", 1)[0] + "/" + name + ("?" + query if query else "")
    with psycopg.connect(url, autocommit=True) as conn:
        for path in migrations:
            try:
                conn.execute(path.read_text())
            except psycopg.errors.FeatureNotSupported as err:
                pytest.skip(f"{path.name} needs an extension this Postgres lacks: {str(err).splitlines()[0]}")
    return name, url


@pytest.fixture
def db(pg_admin_url):
    """Fresh database with 0001 applied (works on any Postgres)."""
    name, url = _new_db(pg_admin_url, MIGRATIONS)
    yield url
    with psycopg.connect(pg_admin_url, autocommit=True) as admin:
        admin.execute(f'drop database "{name}" with (force)')


def run_load(url, xml: bytes, date, force=False):
    with psycopg.connect(url, autocommit=True) as conn:
        styles = load_styles(conn)
        stats = Stats()
        rows = iter_releases(io.BytesIO(xml), styles, stats, log=lambda *_: None)
        return load(url, rows, styles, date, stats, force=force, connection=conn, log=lambda *_: None)


def q(url, sql, *args):
    with psycopg.connect(url, autocommit=True) as conn:
        return conn.execute(sql, args).fetchall()


def test_migrations_apply_and_create_objects(db):
    tables = {r[0] for r in q(db, "select tablename from pg_tables where schemaname = 'public'")}
    assert {"releases", "styles", "dump_meta"} <= tables
    assert all(r[0] for r in q(db, "select relrowsecurity from pg_class where relname in ('releases','styles','dump_meta')"))


def test_full_load_of_fixture(db, sample_xml):
    result = run_load(db, sample_xml, dt.date(2026, 1, 1))
    assert result.row_count == len(KEPT_IDS)
    assert [r[0] for r in q(db, "select id from releases order by id")] == KEPT_IDS
    assert q(db, "select dump_date, max_release_id, row_count from dump_meta") == [(dt.date(2026, 1, 1), 111, 8)]
    names = {r[0] for r in q(db, "select name from styles")}
    assert {"Techno", "Deep House", "Ambient"} <= names
    row = q(db, "select year, labels, styles, video_ids from releases where id = 101")[0]
    assert row[0] == 1999
    assert len(row[1]) == 3 and row[3] == ["dQw4w9WgXcQ"]
    # style ids resolve through the lookup table
    resolved = q(db, "select s.name from releases r, styles s where r.id = 101 and s.id = any(r.styles) order by s.name")
    assert [r[0] for r in resolved] == ["Deep House", "Techno"]
    # no leftover tables, and only the primary key exists
    assert q(db, "select to_regclass('public.releases_staging'), to_regclass('public.releases_batch')") == [(None, None)]
    idx = {r[0] for r in q(db, "select indexname from pg_indexes where tablename = 'releases'")}
    assert idx == {"releases_pkey"}


def test_get_releases_returns_found_rows_only(db, sample_xml):
    run_load(db, sample_xml, dt.date(2026, 1, 1))
    rows = q(db, "select id from get_releases(array[101, 102, 999999, 111]::bigint[]) order by id")
    assert [r[0] for r in rows] == [101, 111]
    assert q(db, "select count(*) from get_releases(array[]::bigint[])") == [(0,)]


def test_get_releases_caps_at_500(db):
    with psycopg.connect(db, autocommit=True) as conn:
        conn.execute(
            "insert into releases (id) select g from generate_series(1, 600) g"
        )
    ids = list(range(1, 601))
    assert q(db, "select count(*) from get_releases(%s::bigint[])", ids) == [(500,)]


def test_anon_cannot_read_releases_but_can_call_function(db, sample_xml):
    run_load(db, sample_xml, dt.date(2026, 1, 1))
    with psycopg.connect(db, autocommit=True) as conn:
        conn.execute("set role anon")
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            conn.execute("select * from releases")
        assert conn.execute("select count(*) from get_releases(array[101]::bigint[])").fetchone() == (1,)
        assert conn.execute("select count(*) from styles").fetchone()[0] > 0
        assert conn.execute("select count(*) from dump_meta").fetchone() == (1,)
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            conn.execute("insert into styles (id, name) values (999, 'x')")
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            conn.execute("delete from dump_meta")


def test_rls_blocks_even_if_grant_returns(db, sample_xml):
    """A reload must leave RLS on and give anon no access."""
    run_load(db, sample_xml, dt.date(2026, 1, 1))
    run_load(db, sample_xml, dt.date(2026, 2, 1))
    assert q(db, "select relrowsecurity from pg_class where oid = 'public.releases'::regclass") == [(True,)]
    with psycopg.connect(db, autocommit=True) as conn:
        conn.execute("set role anon")
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            conn.execute("select 1 from releases limit 1")


NEW_RELEASE = (
    b'<release id="500"><artists><artist><name>New One</name><join/></artist></artists>'
    b"<title>Fresh</title><formats><format name=\"Vinyl\" qty=\"1\"/></formats>"
    b"<genres><genre>Electronic</genre></genres><styles><style>Brand New Style</style></styles>"
    b"</release></releases>"
)


def row_versions(db):
    return q(db, "select id, xmin::text from releases order by id")


def test_reload_of_same_dump_changes_nothing(db, sample_xml):
    run_load(db, sample_xml, dt.date(2026, 1, 1))
    versions = row_versions(db)
    size = q(db, "select pg_relation_size('releases'), pg_indexes_size('releases')")
    run_load(db, sample_xml, dt.date(2026, 2, 1))
    # an unchanged row keeps its tuple: same xmin, no dead tuples, same size
    assert row_versions(db) == versions
    assert q(db, "select pg_relation_size('releases'), pg_indexes_size('releases')") == size
    assert q(db, "select count(*) from releases") == [(8,)]
    assert q(db, "select to_regclass('public.releases_batch')") == [(None,)]


def test_batches_commit_separately(db, sample_xml):
    with psycopg.connect(db, autocommit=True) as conn:
        styles = load_styles(conn)
        stats = Stats()
        rows = iter_releases(io.BytesIO(sample_xml), styles, stats, log=lambda *_: None)
        logs = []
        load(db, rows, styles, dt.date(2026, 1, 1), stats, connection=conn, log=logs.append, batch_size=3)
    assert [l for l in logs if l.startswith("wrote")] == ["wrote 3 rows", "wrote 6 rows", "wrote 8 rows"]
    assert [r[0] for r in q(db, "select id from releases order by id")] == KEPT_IDS


def test_changed_release_is_updated_and_new_one_added(db, sample_xml):
    run_load(db, sample_xml, dt.date(2026, 1, 1))
    before = dict(row_versions(db))
    second = sample_xml.replace(b"</releases>", NEW_RELEASE)
    second = second.replace(b"<released>1999", b"<released>1998", 1)
    result = run_load(db, second, dt.date(2026, 2, 1))
    assert result.previous_count == 8 and result.row_count == 9
    after = dict(row_versions(db))
    assert sorted(after) == KEPT_IDS + [500]
    assert {i for i in before if before[i] != after[i]} == {101}
    assert q(db, "select year from releases where id = 101") == [(1998,)]
    assert q(db, "select count(*) from styles where name = 'Brand New Style'") == [(1,)]
    assert [r[0] for r in q(db, "select dump_date from dump_meta order by dump_date")] == [
        dt.date(2026, 1, 1), dt.date(2026, 2, 1)]
    assert q(db, "select count(*) from get_releases(array[500, 101]::bigint[])") == [(2,)]


def test_release_missing_from_new_dump_is_deleted(db, sample_xml):
    run_load(db, sample_xml, dt.date(2026, 1, 1))
    keep = set(KEPT_IDS) - {109}
    result = run_load(db, make_xml(sample_xml, keep), dt.date(2026, 2, 1))
    assert result.row_count == 7
    assert [r[0] for r in q(db, "select id from releases order by id")] == sorted(keep)
    assert q(db, "select count(*) from get_releases(array[109]::bigint[])") == [(0,)]


def test_dump_meta_is_updated(db, sample_xml):
    run_load(db, sample_xml, dt.date(2026, 1, 1))
    run_load(db, make_xml(sample_xml, set(KEPT_IDS) - {111}), dt.date(2026, 2, 1))
    assert q(db, "select dump_date, max_release_id, row_count from dump_meta order by dump_date") == [
        (dt.date(2026, 1, 1), 111, 8), (dt.date(2026, 2, 1), 109, 7)]
    # loading the same date again replaces its row
    run_load(db, make_xml(sample_xml, set(KEPT_IDS) - {111}), dt.date(2026, 2, 1))
    assert q(db, "select count(*) from dump_meta") == [(2,)]


def test_get_releases_columns(db, sample_xml):
    run_load(db, sample_xml, dt.date(2026, 1, 1))
    with psycopg.connect(db, autocommit=True) as conn:
        cur = conn.execute("select * from get_releases(array[101]::bigint[])")
        assert [d.name for d in cur.description] == [
            "id", "year", "country", "labels", "styles", "format_descriptions",
            "video_ids", "video_titles", "master_id"]


def test_force_overrides_count_check(db, sample_xml):
    run_load(db, sample_xml, dt.date(2026, 1, 1))
    result = run_load(db, make_xml(sample_xml, {101, 104}), dt.date(2026, 2, 1), force=True)
    assert result.row_count == 2
    assert [r[0] for r in q(db, "select id from releases order by id")] == [101, 104]


def test_cli_run_and_size(db, sample_gz, capsys):
    assert cli.main(["--db-url", db, "run", "--file", str(sample_gz)]) == 0
    assert q(db, "select dump_date from dump_meta") == [(dt.date(2026, 1, 1),)]
    assert cli.main(["--db-url", db, "size"]) == 0
    out = capsys.readouterr().out
    assert "rows in releases: 8" in out


def test_cli_count_check_exit_code(db, sample_xml, tmp_path):
    first = tmp_path / "discogs_20260101_releases.xml.gz"
    first.write_bytes(gzip.compress(sample_xml))
    small = tmp_path / "discogs_20260201_releases.xml.gz"
    small.write_bytes(gzip.compress(make_xml(sample_xml, {101})))
    assert cli.main(["--db-url", db, "run", "--file", str(first)]) == 0
    assert cli.main(["--db-url", db, "run", "--file", str(small)]) == 2
    assert cli.main(["--db-url", db, "run", "--file", str(small), "--force"]) == 0
