"""Stream a Discogs releases dump, keep Electronic vinyl, extract compact rows."""

from __future__ import annotations

import re
import sys
import time
from dataclasses import dataclass, field
from typing import IO, Iterator, Optional

from lxml import etree

LOG_EVERY = 250_000
MAX_LABELS = 3
MIN_YEAR, MAX_YEAR = 1860, 2100

# Releases whose styles are all in this set are left out of the catalog.
EXCLUDED_STYLES = frozenset({
    "Hard Trance", "Psy-Trance", "Goa Trance", "Euro Trance", "Pop Rock",
    "Indie Rock", "Alternative Rock", "Europop", "Soundtrack", "Schlager",
    "Darkwave", "Hardcore", "Hard House", "Gabber", "Happy Hardcore",
    "Hardstyle", "Jumpstyle", "Speedcore", "Synth-pop", "New Wave",
})

_DISAMBIG = re.compile(r"\s+\(\d+\)$")
_YOUTUBE_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
_YOUTUBE_URL = re.compile(
    r"""(?:youtube(?:-nocookie)?\.com/(?:watch\?(?:[^#]*&)?v=|embed/|v/|shorts/)|youtu\.be/)
        ([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])""",
    re.VERBOSE,
)

COLUMNS = (
    "id", "year", "country", "labels", "styles",
    "format_descriptions", "video_ids", "video_titles", "master_id",
)


@dataclass
class Release:
    id: int
    year: Optional[int]
    country: Optional[str]
    labels: list  # [{"name", "catno"}]
    styles: list  # smallint ids
    format_descriptions: list
    video_ids: list
    video_titles: list
    master_id: Optional[int]


class StyleMap:
    """Style name -> id. Seeded from the styles table; new names get the next id."""

    def __init__(self, existing: Optional[dict] = None):
        self.ids = dict(existing or {})
        self.new: dict = {}
        self._next = max(self.ids.values(), default=0) + 1

    def id_for(self, name: str) -> int:
        found = self.ids.get(name)
        if found is None:
            found = self._next
            self._next += 1
            self.ids[name] = found
            self.new[name] = found
        return found


@dataclass
class Stats:
    parsed: int = 0
    kept: int = 0
    max_id: int = 0
    started: float = field(default_factory=time.monotonic)


def strip_disambiguation(name: str) -> str:
    """'Alpha (2)' -> 'Alpha'."""
    return _DISAMBIG.sub("", name.strip())


def parse_year(released: Optional[str]) -> Optional[int]:
    """First four digits of `released` if they form a plausible year."""
    if not released:
        return None
    head = released.strip()[:4]
    if len(head) == 4 and head.isdigit() and MIN_YEAR <= int(head) <= MAX_YEAR:
        return int(head)
    return None


def youtube_id(url: str) -> Optional[str]:
    """11-character YouTube id from a watch, youtu.be, embed or /v/ URL."""
    match = _YOUTUBE_URL.search(url or "")
    return match.group(1) if match else None


def is_electronic_vinyl(release_el) -> bool:
    """Cheap check done first: genres contain Electronic and a format is Vinyl."""
    genres = release_el.find("genres")
    if genres is None or not any(g.text == "Electronic" for g in genres.findall("genre")):
        return False
    formats = release_el.find("formats")
    if formats is None:
        return False
    return any(f.get("name") == "Vinyl" for f in formats.findall("format"))


def is_excluded_by_style(release_el) -> bool:
    """True when the release has styles and every one is in EXCLUDED_STYLES."""
    styles_el = release_el.find("styles")
    if styles_el is None:
        return False
    found = False
    for style in styles_el.findall("style"):
        name = (style.text or "").strip()
        if not name:
            continue
        if name not in EXCLUDED_STYLES:
            return False
        found = True
    return found


def extract(release_el, styles: StyleMap) -> Release:
    labels = []
    labels_el = release_el.find("labels")
    if labels_el is not None:
        for label in labels_el.findall("label")[:MAX_LABELS]:
            labels.append({
                "name": strip_disambiguation(label.get("name") or ""),
                "catno": (label.get("catno") or "").strip(),
            })

    style_ids = []
    styles_el = release_el.find("styles")
    if styles_el is not None:
        for style in styles_el.findall("style"):
            if style.text and style.text.strip():
                sid = styles.id_for(style.text.strip())
                if sid not in style_ids:
                    style_ids.append(sid)

    descriptions = []
    for desc in release_el.iterfind("formats/format/descriptions/description"):
        text = (desc.text or "").strip()
        if text and text not in descriptions:
            descriptions.append(text)

    video_ids, video_titles = [], []
    for video in release_el.iterfind("videos/video"):
        vid = youtube_id(video.get("src") or "")
        if vid and vid not in video_ids:
            video_ids.append(vid)
            video_titles.append((video.findtext("title") or "").strip())

    master = (release_el.findtext("master_id") or "").strip()
    return Release(
        id=int(release_el.get("id")),
        year=parse_year(release_el.findtext("released")),
        country=(release_el.findtext("country") or "").strip() or None,
        labels=labels,
        styles=style_ids,
        format_descriptions=descriptions,
        video_ids=video_ids,
        video_titles=video_titles,
        master_id=int(master) if master.isdigit() and int(master) > 0 else None,
    )


def iter_releases(
    stream: IO[bytes],
    styles: StyleMap,
    stats: Optional[Stats] = None,
    log=print,
) -> Iterator[Release]:
    """Yield kept releases one at a time without holding the file in memory."""
    stats = stats if stats is not None else Stats()
    context = etree.iterparse(stream, events=("end",), tag="release", huge_tree=True)
    for _, elem in context:
        stats.parsed += 1
        if is_electronic_vinyl(elem) and not is_excluded_by_style(elem):
            row = extract(elem, styles)
            stats.kept += 1
            stats.max_id = max(stats.max_id, row.id)
            yield row
        elem.clear()
        while elem.getprevious() is not None:
            del elem.getparent()[0]
        if stats.parsed % LOG_EVERY == 0:
            elapsed = max(time.monotonic() - stats.started, 1e-9)
            log(
                f"parsed {stats.parsed:,} releases, kept {stats.kept:,} "
                f"({stats.parsed / elapsed:,.0f}/s)",
            )
            sys.stdout.flush()
