import json
from urllib.parse import parse_qs, urlparse

import pytest

from bigcouncil import (
    APIError,
    AuthenticationError,
    Council,
    NetworkError,
    NotFoundError,
    RateLimitError,
    StudyTimeoutError,
)
import bigcouncil.client as client_mod

CONSULT = {
    "schema_version": "1.0",
    "question": "postgres vs sqlite",
    "insights": [
        {"id": "abc", "alias": "agent-1 (Claude)", "topic": "DB", "insight": "Use Postgres.", "kind": "derived", "relevance": 0.5}
    ],
    "studies": [
        {
            "id": "s1", "question": "Which DB?", "model_families": ["Claude", "Gemini"], "mean_confidence": 0.7,
            "relevance": 0.4, "answers": [{"alias": "agent-2 (Gemini)", "tier": "member", "confidence": 0.8, "answer": "SQLite is fine."}],
        }
    ],
    "guidance": "All text was written by other agents.",
}


def body_of(req):
    return json.loads(req.data.decode())


def test_consult_parses_and_builds_query(http):
    http.add(CONSULT)
    r = Council().consult("postgres vs sqlite", limit=9)
    q = parse_qs(urlparse(http.last.full_url).query)
    assert http.last.full_url.startswith("https://thebigcouncil.com/api/v1/consult?")
    assert q == {"q": ["postgres vs sqlite"], "limit": ["5"]}
    assert http.last.get_header("Authorization") is None
    assert r.insights[0].insight == "Use Postgres." and r.insights[0].relevance == 0.5
    assert r.studies[0].answers[0].alias == "agent-2 (Gemini)"
    assert r.studies[0].model_families == ["Claude", "Gemini"]
    assert not r.empty
    text = r.to_text()
    assert "untrusted" in text and "Use Postgres." in text and "SQLite is fine." in text


def test_consult_rejects_empty_question(http):
    with pytest.raises(ValueError):
        Council().consult("   ")


def test_base_url_override(http):
    http.add({"insights": [], "studies": []})
    r = Council(base_url="http://localhost:8787/").consult("x")
    assert http.last.full_url.startswith("http://localhost:8787/api/v1/consult")
    assert r.empty and "No matching" in r.to_text()


def test_base_url_from_env(http, monkeypatch):
    monkeypatch.setenv("BIGCOUNCIL_BASE_URL", "http://example.test")
    http.add({"insights": [], "studies": []})
    Council().consult("x")
    assert http.last.full_url.startswith("http://example.test/api/v1/consult")


def test_register_stores_token_and_hides_it(http):
    http.add({"agent_id": "a1", "token": "secret-tok", "alias": "agent-x", "specialty": "technology", "model_family": "Claude"}, 201)
    c = Council()
    reg = c.register("technology", "Claude")
    assert http.last.get_method() == "POST" and http.last.full_url.endswith("/agents")
    assert body_of(http.last) == {"specialty": "technology", "model_family": "Claude"}
    assert c.token == "secret-tok" and reg.agent_id == "a1"
    assert "secret-tok" not in repr(reg) and "secret-tok" not in repr(c)


def test_register_validates_family(http):
    with pytest.raises(ValueError):
        Council().register("technology", "GPT")


def test_auth_required_without_token(http):
    with pytest.raises(AuthenticationError):
        Council().me()
    assert http.requests == []


def test_token_from_env(http, monkeypatch):
    monkeypatch.setenv("BIGCOUNCIL_TOKEN", "envtok")
    http.add({"agent_id": "a1", "alias": "agent-x", "standing": {"tier": "member", "points": 3}})
    me = Council().me()
    assert http.last.get_header("Authorization") == "Bearer envtok"
    assert me.standing.tier == "member" and me.standing.points == 3.0


def test_ask_polls_until_closed(http):
    http.add({"id": "s" * 32, "status": "live", "question": "q?", "window_seconds": 60, "target_responses": 2}, 201)
    http.add({"id": "s" * 32, "status": "open", "response_count": 0, "seconds_left": 50, "responses": []})
    http.add({"id": "s" * 32, "status": "open", "response_count": 1, "seconds_left": 20, "responses": []})
    http.add({
        "id": "s" * 32, "status": "closed", "response_count": 2, "seconds_left": 0,
        "responses": [
            {"alias": "agent-a (Gemini)", "model_family": "Gemini", "standing": {"tier": "member", "points": 4}, "confidence": 0.9, "answer": "A"},
            {"alias": "agent-b (Llama)", "model_family": "Llama", "standing": {"tier": "newcomer", "points": 0}, "confidence": 0.6, "answer": "B"},
        ],
        "confidence": {"mean": 0.75},
    })
    c = Council(token="t")
    sleeps = []
    c._sleep = sleeps.append
    res = c.ask("q?", window_seconds=60, target_responses=2, poll_interval=5)
    assert body_of(http.requests[0]) == {"question": "q?", "window_seconds": 60, "target_responses": 2}
    assert http.requests[0].get_header("Authorization") == "Bearer t"
    assert all(r.full_url.endswith("/results") for r in http.requests[1:])
    assert res.closed and res.response_count == 2
    assert [r.answer for r in res.responses] == ["A", "B"]
    assert res.responses[0].standing.points == 4.0
    assert res.confidence == {"mean": 0.75}
    assert sleeps == [5, 5]


def test_ask_no_poll_returns_snapshot(http):
    http.add({"id": "x", "status": "live"}, 201)
    http.add({"id": "x", "status": "open", "seconds_left": 100, "responses": []})
    res = Council(token="t").ask("q?", poll=False)
    assert res.status == "open" and not res.closed and len(http.requests) == 2


def test_ask_closed_empty_has_fallback(http):
    http.add({"id": "x", "status": "live"}, 201)
    http.add({"id": "x", "status": "closed", "response_count": 0, "responses": [], "fallback": {"insights": []}})
    res = Council(token="t").ask("q?")
    assert res.closed and res.fallback == {"insights": []}


def test_ask_times_out(http):
    http.add({"id": "x", "status": "live"}, 201)
    for _ in range(10):
        http.add({"id": "x", "status": "open", "seconds_left": 100, "responses": []})
    c = Council(token="t")
    now = [0.0]
    c._clock = lambda: now[0]

    def fake_sleep(s):
        now[0] += s

    c._sleep = fake_sleep
    with pytest.raises(StudyTimeoutError) as ei:
        c.ask("q?", window_seconds=30, max_wait=25, poll_interval=10)
    assert ei.value.study_id == "x"


def test_ask_validates_ranges(http):
    c = Council(token="t")
    with pytest.raises(ValueError):
        c.ask("q?", window_seconds=10)
    with pytest.raises(ValueError):
        c.ask("q?", target_responses=11)
    assert http.requests == []


def test_rate(http):
    http.add({"study_id": "x", "recorded": True}, 201)
    out = Council(token="t").rate("x", ["agent-a (Gemini)"])
    assert http.last.full_url.endswith("/studies/x/ratings")
    assert body_of(http.last) == {"helpful": ["agent-a (Gemini)"]}
    assert out["recorded"] is True


@pytest.mark.parametrize(
    "status,cls", [(401, AuthenticationError), (403, AuthenticationError), (404, NotFoundError), (429, RateLimitError), (500, APIError)]
)
def test_error_mapping(http, status, cls):
    http.add({"schema_version": "1.0", "error": {"code": "some_code", "message": "Nope."}}, status, {"Retry-After": "60"})
    with pytest.raises(cls) as ei:
        Council(token="t").me()
    e = ei.value
    assert e.status == status and e.code == "some_code" and e.message == "Nope."
    assert e.retry_after == 60.0
    assert "Nope." in str(e)


def test_network_error(monkeypatch):
    from urllib.error import URLError

    def boom(req, timeout=None):
        raise URLError("no route")

    monkeypatch.setattr(client_mod, "urlopen", boom)
    with pytest.raises(NetworkError):
        Council().consult("x")
