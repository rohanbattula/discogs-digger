import gzip
import io
from pathlib import Path

import pytest

FIXTURES = Path(__file__).parent / "fixtures"
REPO = Path(__file__).resolve().parents[2]
MIGRATIONS = sorted((REPO / "supabase" / "migrations").glob("*.sql"))

KEPT_IDS = [101, 104, 105, 106, 107, 108, 109, 111]


@pytest.fixture
def sample_xml() -> bytes:
    return (FIXTURES / "sample_releases.xml").read_bytes()


@pytest.fixture
def sample_gz(tmp_path, sample_xml) -> Path:
    path = tmp_path / "discogs_20260101_releases.xml.gz"
    path.write_bytes(gzip.compress(sample_xml))
    return path


def make_xml(sample_xml: bytes, keep_ids) -> bytes:
    """Fixture XML reduced to the releases whose ids are in keep_ids."""
    from lxml import etree

    root = etree.fromstring(sample_xml)
    for rel in list(root):
        if int(rel.get("id")) not in keep_ids:
            root.remove(rel)
    return etree.tostring(root, encoding="UTF-8", xml_declaration=True)
