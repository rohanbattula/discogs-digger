"""Find the latest releases dump and open it as a byte stream."""

from __future__ import annotations

import datetime as dt
import gzip
import re
import urllib.request
from typing import Callable, IO, Optional
from urllib.parse import quote, unquote

BASE_URL = "https://data.discogs.com/"
LISTING_URL = BASE_URL + "?prefix=data%2F{year}%2F"
USER_AGENT = "digger-pipeline/0.1 (+monthly dump loader)"

_DUMP_KEY = re.compile(r"data/(\d{4})/discogs_(\d{8})_releases\.xml\.gz")


def parse_listing(text: str) -> list:
    """(date, key) for each releases dump in a listing page.

    Handles the data.discogs.com HTML listing (`?download=data%2F2026%2F...`
    links) and S3 ListObjects XML (`<Key>data/2026/...</Key>`).
    """
    found = {}
    for match in _DUMP_KEY.finditer(unquote(text)):
        stamp = match.group(2)
        try:
            date = dt.datetime.strptime(stamp, "%Y%m%d").date()
        except ValueError:
            continue
        found[date] = match.group(0)
    return sorted(found.items())


def download_url(key: str) -> str:
    return BASE_URL + "?download=" + quote(key, safe="")


def http_text(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=60) as resp:
        return resp.read().decode("utf-8", "replace")


def latest_dump(
    fetch: Callable[[str], str] = http_text,
    today: Optional[dt.date] = None,
) -> tuple:
    """(dump_date, url) of the newest releases dump, checking this year and last."""
    today = today or dt.date.today()
    dumps = []
    for year in (today.year, today.year - 1):
        dumps.extend(parse_listing(fetch(LISTING_URL.format(year=year))))
    if not dumps:
        raise RuntimeError("no discogs_YYYYMMDD_releases.xml.gz found in the listing")
    date, key = max(dumps)
    return date, download_url(key)


def date_from_name(name: str) -> Optional[dt.date]:
    match = re.search(r"discogs_(\d{8})_", unquote(name))
    if not match:
        return None
    try:
        return dt.datetime.strptime(match.group(1), "%Y%m%d").date()
    except ValueError:
        return None


class ResumingHTTPStream:
    """Readable byte stream over HTTP that resumes with Range after a drop.

    The full dump is about 11 GB, so a dropped connection should not cost
    the whole run.
    """

    def __init__(self, url: str, opener=None, retries: int = 5):
        self.url = url
        self.opener = opener or self._open
        self.retries = retries
        self.offset = 0
        self.resp = self.opener(url, 0)

    @staticmethod
    def _open(url: str, offset: int):
        headers = {"User-Agent": USER_AGENT}
        if offset:
            headers["Range"] = f"bytes={offset}-"
        return urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=60)

    def read(self, size: int = -1) -> bytes:
        failures = 0
        while True:
            try:
                data = self.resp.read(size)
                self.offset += len(data)
                return data
            except OSError:
                failures += 1
                if failures > self.retries:
                    raise
                self.resp = self.opener(self.url, self.offset)

    def close(self) -> None:
        self.resp.close()


def open_stream(source: str) -> IO[bytes]:
    """Decompressed byte stream for a URL or a local path (.gz or plain XML)."""
    if source.startswith(("http://", "https://")):
        return gzip.GzipFile(fileobj=ResumingHTTPStream(source))
    if source.endswith(".gz"):
        return gzip.open(source, "rb")
    return open(source, "rb")
