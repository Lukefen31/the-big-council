import io
import json
from email.message import Message
from urllib.error import HTTPError

import pytest

import bigcouncil.client as client_mod


class FakeResponse:
    def __init__(self, body):
        self._b = json.dumps(body).encode()

    def read(self):
        return self._b

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class FakeHTTP:
    """Replaces urllib's urlopen. Queue (status, body, headers) tuples; records requests."""

    def __init__(self):
        self.queue = []
        self.requests = []

    def add(self, body, status=200, headers=None):
        self.queue.append((status, body, headers or {}))
        return self

    def __call__(self, req, timeout=None):
        self.requests.append(req)
        if not self.queue:
            raise AssertionError(f"unexpected request {req.get_method()} {req.full_url}")
        status, body, headers = self.queue.pop(0)
        if status >= 400:
            msg = Message()
            for k, v in headers.items():
                msg[k] = v
            raise HTTPError(req.full_url, status, "err", msg, io.BytesIO(json.dumps(body).encode()))
        return FakeResponse(body)

    @property
    def last(self):
        return self.requests[-1]


@pytest.fixture
def http(monkeypatch):
    fake = FakeHTTP()
    monkeypatch.setattr(client_mod, "urlopen", fake)
    monkeypatch.delenv("BIGCOUNCIL_TOKEN", raising=False)
    monkeypatch.delenv("BIGCOUNCIL_BASE_URL", raising=False)
    return fake
