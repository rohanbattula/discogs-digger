import datetime as dt
import io

import pytest

from digger_pipeline.dump_source import (
    ResumingHTTPStream, date_from_name, download_url, latest_dump, parse_listing,
)
from digger_pipeline.load import count_ok
from digger_pipeline.parse import (
    EXCLUDED_STYLES, Stats, StyleMap, is_excluded_by_style, iter_releases, parse_year, strip_disambiguation, youtube_id,
)

from conftest import KEPT_IDS


@pytest.fixture
def kept(sample_xml):
    styles = StyleMap({"Techno": 7})
    stats = Stats()
    rows = {r.id: r for r in iter_releases(io.BytesIO(sample_xml), styles, stats, log=lambda *_: None)}
    return rows, styles, stats


def test_filter_keeps_only_electronic_vinyl(kept):
    rows, _, stats = kept
    assert sorted(rows) == KEPT_IDS
    assert stats.parsed == 13
    assert stats.kept == len(KEPT_IDS)
    assert stats.max_id == 111


def test_dropped_cases(kept):
    rows, _, _ = kept
    assert 102 not in rows  # Electronic + CD
    assert 103 not in rows  # Rock + Vinyl
    assert 110 not in rows  # Electronic + Cassette
    assert 112 not in rows  # Hip Hop + Vinyl


def test_all_excluded_styles_dropped(kept):
    assert 113 not in kept[0]  # Hard Trance + Psy-Trance only
    assert "Hard Trance" not in kept[1].new  # never reaches the style map


def test_mixed_excluded_and_other_styles_kept(kept):
    assert 108 in kept[0]  # Synth-pop + Electro


def test_no_styles_kept(kept):
    assert kept[0][111].styles == []


@pytest.mark.parametrize("xml,excluded", [
    ("<release><styles><style>Gabber</style></styles></release>", True),
    ("<release><styles><style>Gabber</style><style>New Wave</style></styles></release>", True),
    ("<release><styles><style>Gabber</style><style>Techno</style></styles></release>", False),
    ("<release><styles/></release>", False),
    ("<release/>", False),
])
def test_is_excluded_by_style(xml, excluded):
    from lxml import etree
    assert is_excluded_by_style(etree.fromstring(xml)) is excluded


def test_excluded_styles_list():
    assert len(EXCLUDED_STYLES) == 20


def test_vinyl_as_second_format_is_kept(kept):
    rows, _, _ = kept
    assert 104 in rows
    # Descriptions from both formats, in order, de-duplicated.
    assert rows[104].format_descriptions == ["Album", "Reissue", "LP"]


def test_electronic_as_second_genre_is_kept(kept):
    assert 108 in kept[0]


@pytest.mark.parametrize("rid,year", [(101, 1999), (104, 1999), (105, None), (106, None), (108, 1988)])
def test_years(kept, rid, year):
    assert kept[0][rid].year == year


def test_parse_year_edge_cases():
    assert parse_year("1999-03-00") == 1999
    assert parse_year("1999") == 1999
    assert parse_year("") is None
    assert parse_year(None) is None
    assert parse_year("0000") is None
    assert parse_year("99") is None
    assert parse_year("abcd") is None


def test_labels_first_three_with_disambiguation_removed(kept):
    rows, _, _ = kept
    assert rows[101].labels == [
        {"name": "First Label", "catno": "FL-1"},
        {"name": "Second Label", "catno": "SL-2"},
        {"name": "Third Label", "catno": "TL-3"},
    ]
    assert rows[109].labels == [{"name": "Quiet", "catno": "Q 9"}]
    assert rows[111].labels == []


def test_styles_use_existing_ids_and_assign_new_ones(kept):
    rows, styles, _ = kept
    assert styles.ids["Techno"] == 7
    assert "Techno" not in styles.new
    assert rows[101].styles == [7, styles.ids["Deep House"]]
    assert styles.ids["Deep House"] == 8
    assert styles.new["Deep House"] == 8
    assert rows[111].styles == []


def test_format_descriptions(kept):
    assert kept[0][101].format_descriptions == ['12"', "EP", "33 ⅓ RPM"]
    assert kept[0][111].format_descriptions == []


def test_video_ids_and_titles(kept):
    row = kept[0][107]
    assert row.video_ids == [
        "AAAAAAAAAAA", "BBBBBBBBBBB", "CCCCCCCCCCC", "DDDDDDDDDDD", "EEEEEEEEEEE",
    ]
    assert row.video_titles == ["Watch", "Short", "Embed", "Old style", "Extra param"]
    assert kept[0][101].video_ids == ["dQw4w9WgXcQ"]
    assert kept[0][105].video_ids == []


@pytest.mark.parametrize("url,expected", [
    ("http://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"),
    ("https://youtu.be/dQw4w9WgXcQ?t=5", "dQw4w9WgXcQ"),
    ("https://www.youtube.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ"),
    ("https://www.youtube.com/v/dQw4w9WgXcQ", "dQw4w9WgXcQ"),
    ("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ"),
    ("https://vimeo.com/12345678", None),
    ("https://www.youtube.com/watch?v=short", None),
    ("https://www.youtube.com/watch?v=waytoolongvideoid", None),
    ("", None),
])
def test_youtube_id(url, expected):
    assert youtube_id(url) == expected


def test_master_id(kept):
    rows, _, _ = kept
    assert rows[101].master_id == 5001
    assert rows[106].master_id is None
    assert rows[111].master_id is None


def test_unicode_survives(kept):
    row = kept[0][106]
    assert row.labels[0]["name"] == "Café Records"


def test_strip_disambiguation():
    assert strip_disambiguation("Alpha (2)") == "Alpha"
    assert strip_disambiguation("Alpha (Band)") == "Alpha (Band)"


def test_missing_optional_fields(kept):
    row = kept[0][111]
    assert (row.year, row.country, row.master_id) == (None, None, None)


# --- latest dump selection ---

HTML_2026 = """<pre>
<a href="?download=data%2F2026%2Fdiscogs_20260101_releases.xml.gz">x</a>
<a href="?download=data%2F2026%2Fdiscogs_20260101_artists.xml.gz">x</a>
<a href="?download=data%2F2026%2Fdiscogs_20260301_releases.xml.gz">x</a>
<a href="?download=data%2F2026%2Fdiscogs_20260201_releases.xml.gz">x</a>
<a href="?download=data%2F2026%2Fdiscogs_20260301_CHECKSUM.txt">x</a></pre>"""
S3_2025 = """<ListBucketResult><Contents><Key>data/2025/discogs_20251201_releases.xml.gz</Key></Contents>
<Contents><Key>data/2025/discogs_20251201_labels.xml.gz</Key></Contents></ListBucketResult>"""


def test_parse_listing_html_and_s3():
    html = parse_listing(HTML_2026)
    assert [d for d, _ in html] == [dt.date(2026, 1, 1), dt.date(2026, 2, 1), dt.date(2026, 3, 1)]
    assert parse_listing(S3_2025) == [(dt.date(2025, 12, 1), "data/2025/discogs_20251201_releases.xml.gz")]


def test_latest_dump_picks_newest_across_years():
    pages = {2026: HTML_2026, 2025: S3_2025}
    date, url = latest_dump(lambda u: pages[int(u.split("%2F")[1])], today=dt.date(2026, 4, 2))
    assert date == dt.date(2026, 3, 1)
    assert url == download_url("data/2026/discogs_20260301_releases.xml.gz")
    assert url.endswith("data%2F2026%2Fdiscogs_20260301_releases.xml.gz")


def test_latest_dump_falls_back_to_previous_year_in_january():
    pages = {2026: "<pre></pre>", 2025: S3_2025}
    date, _ = latest_dump(lambda u: pages[int(u.split("%2F")[1])], today=dt.date(2026, 1, 2))
    assert date == dt.date(2025, 12, 1)


def test_latest_dump_none_found():
    with pytest.raises(RuntimeError):
        latest_dump(lambda u: "<pre></pre>", today=dt.date(2026, 1, 2))


def test_date_from_name():
    assert date_from_name("/tmp/discogs_20260101_releases.xml.gz") == dt.date(2026, 1, 1)
    assert date_from_name("sample.xml") is None


# --- count check rule ---

@pytest.mark.parametrize("old,new,ok", [
    (None, 10, True),
    (0, 10, True),
    (100, 100, True),
    (100, 120, True),
    (100, 80, True),
    (100, 121, False),
    (100, 79, False),
    (100, 0, False),
])
def test_count_ok(old, new, ok):
    assert count_ok(old, new) is ok


# --- resumable download ---

class FlakyResp:
    def __init__(self, data, fail_after=None):
        self.buf, self.fail_after, self.sent = io.BytesIO(data), fail_after, 0

    def read(self, size=-1):
        if self.fail_after is not None and self.sent >= self.fail_after:
            raise ConnectionResetError("dropped")
        chunk = self.buf.read(size if self.fail_after is None else min(size, self.fail_after - self.sent))
        self.sent += len(chunk)
        return chunk

    def close(self):
        pass


def test_resuming_stream_continues_from_offset():
    data = bytes(range(256)) * 4
    calls = []

    def opener(url, offset):
        calls.append(offset)
        return FlakyResp(data[offset:], fail_after=300 if offset == 0 else None)

    stream = ResumingHTTPStream("http://x/y", opener=opener)
    out = b""
    while True:
        chunk = stream.read(100)
        if not chunk:
            break
        out += chunk
    assert out == data
    assert calls == [0, 300]
