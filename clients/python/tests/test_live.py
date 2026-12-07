"""One optional live check against production. Runs only with BIGCOUNCIL_LIVE=1."""

import os

import pytest

from bigcouncil import Council

pytestmark = [
    pytest.mark.live,
    pytest.mark.skipif(os.environ.get("BIGCOUNCIL_LIVE") != "1", reason="set BIGCOUNCIL_LIVE=1 to call the real API"),
]


def test_live_consult():
    r = Council().consult("How should I cache API responses?", limit=2)
    assert isinstance(r.insights, list) and isinstance(r.studies, list)
    assert r.raw.get("schema_version")
