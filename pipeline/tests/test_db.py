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
    name, url = _new_db(pg_admin_url, MIGRATIONS[:1])
    yield url
    with psycopg.connect(pg_admin_url, autocommit=True) as admin:
        admin.execute(f'drop database "{name}" with (force)')


@pytest.fixture
def db_search(pg_admin_url):
    """Fresh database with 0001 and 0002 (needs pg_trgm; skipped without it)."""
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
    row = q(db, "select title, artists, year, labels, styles, video_ids from releases where id = 101")[0]
    assert row[:3] == ("Two Hands", "Alpha & Beta", 1999)
    assert len(row[3]) == 3 and row[5] == ["dQw4w9WgXcQ"]
    # style ids resolve through the lookup table
    resolved = q(db, "select s.name from releases r, styles s where r.id = 101 and s.id = any(r.styles) order by s.name")
    assert [r[0] for r in resolved] == ["Deep House", "Techno"]
    # staging is gone and indexes have their canonical names
    assert q(db, "select to_regclass('public.releases_staging'), to_regclass('public.releases_old')") == [(None, None)]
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
            "insert into releases (id, title, artists) select g, 't' || g, 'a' from generate_series(1, 600) g"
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
    """After a swap the new table must still have RLS on and no anon access."""
    run_load(db, sample_xml, dt.date(2026, 1, 1))
    run_load(db, sample_xml, dt.date(2026, 2, 1))
    assert q(db, "select relrowsecurity from pg_class where oid = 'public.releases'::regclass") == [(True,)]
    with psycopg.connect(db, autocommit=True) as conn:
        conn.execute("set role anon")
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            conn.execute("select 1 from releases limit 1")


def test_second_load_swaps_atomically(db, sample_xml):
    run_load(db, sample_xml, dt.date(2026, 1, 1))
    second = make_xml(sample_xml, {101, 104, 105, 106, 107, 108, 109, 111, 112, 103})
    # add a brand new electronic vinyl release with a new style
    second = second.replace(
        b"</releases>",
        b'<release id="500"><artists><artist><name>New One</name><join/></artist></artists>'
        b"<title>Fresh</title><formats><format name=\"Vinyl\" qty=\"1\"/></formats>"
        b"<genres><genre>Electronic</genre></genres><styles><style>Brand New Style</style></styles>"
        b"</release></releases>",
    )
    result = run_load(db, second, dt.date(2026, 2, 1))
    assert result.previous_count == 8 and result.row_count == 9
    ids = [r[0] for r in q(db, "select id from releases order by id")]
    assert ids == KEPT_IDS + [500]
    assert q(db, "select to_regclass('public.releases_old'), to_regclass('public.releases_staging')") == [(None, None)]
    assert [r[0] for r in q(db, "select dump_date from dump_meta order by dump_date")] == [
        dt.date(2026, 1, 1), dt.date(2026, 2, 1)]
    assert q(db, "select count(*) from styles where name = 'Brand New Style'") == [(1,)]
    # the function keeps working against the swapped table
    assert q(db, "select count(*) from get_releases(array[500, 101]::bigint[])") == [(2,)]


def test_count_check_blocks_shrunken_load_and_keeps_old_data(db, sample_xml):
    run_load(db, sample_xml, dt.date(2026, 1, 1))
    shrunk = make_xml(sample_xml, {101, 104})
    with pytest.raises(CountCheckError):
        run_load(db, shrunk, dt.date(2026, 2, 1))
    assert [r[0] for r in q(db, "select id from releases order by id")] == KEPT_IDS
    assert q(db, "select count(*) from dump_meta") == [(1,)]
    assert q(db, "select to_regclass('public.releases_staging')") == [(None,)]
    assert q(db, "select count(*) from get_releases(array[101]::bigint[])") == [(1,)]


def test_force_overrides_count_check(db, sample_xml):
    run_load(db, sample_xml, dt.date(2026, 1, 1))
    result = run_load(db, make_xml(sample_xml, {101, 104}), dt.date(2026, 2, 1), force=True)
    assert result.row_count == 2
    assert [r[0] for r in q(db, "select id from releases order by id")] == [101, 104]


def test_search_catalog_by_artist_and_catno(db_search, sample_xml):
    run_load(db_search, sample_xml, dt.date(2026, 1, 1))
    assert [r[0] for r in q(db_search, "select id from search_catalog('alpha')")] == [101]
    assert [r[0] for r in q(db_search, "select id from search_catalog('FL-1')")] == [101]
    assert [r[0] for r in q(db_search, "select id from search_catalog('quiet sleeve')")] == [109]
    assert [r[0] for r in q(db_search, "select id from search_catalog('café')")] == [106]
    assert q(db_search, "select count(*) from search_catalog('zz')") == [(0,)]
    # A query of only wildcards is escaped, so it matches nothing.
    assert q(db_search, "select count(*) from search_catalog(%s)", "%%%") == [(0,)]
    assert q(db_search, "select count(*) from search_catalog(%s)", "___") == [(0,)]
    with psycopg.connect(db_search, autocommit=True) as conn:
        conn.execute("set role anon")
        assert conn.execute("select count(*) from search_catalog('alpha')").fetchone() == (1,)


def test_search_catalog_caps_limit_at_100(db_search):
    with psycopg.connect(db_search, autocommit=True) as conn:
        conn.execute(
            "insert into releases (id, title, artists) "
            "select g, 'common title ' || g, 'artist' from generate_series(1, 150) g"
        )
    assert q(db_search, "select count(*) from search_catalog('common title', 1000)") == [(100,)]
    assert q(db_search, "select count(*) from search_catalog('common title', 5)") == [(5,)]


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


def test_search_index_survives_swap_with_canonical_name(db_search, sample_xml):
    run_load(db_search, sample_xml, dt.date(2026, 1, 1))
    run_load(db_search, sample_xml, dt.date(2026, 2, 1))
    idx = {r[0] for r in q(db_search, "select indexname from pg_indexes where tablename = 'releases'")}
    assert idx == {"releases_pkey", "releases_search_trgm"}
