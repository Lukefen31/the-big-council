"""Integration and security tests for the unified /api/v1 public read projection."""

import importlib
import os
import sys
from fastapi.testclient import TestClient


def make_client(tmp_path, monkeypatch, local_preview="0", operator_token="op-secret-test"):
    db_file = tmp_path / "kingdom_v1_test.sqlite3"
    monkeypatch.setenv("KINGDOM_DB", str(db_file))
    monkeypatch.setenv("KINGDOM_LOCAL_PREVIEW", local_preview)
    monkeypatch.setenv("KINGDOM_OPERATOR_TOKEN", operator_token)
    monkeypatch.setenv("KINGDOM_PUBLIC_ALIAS_SECRET", "unit-test-hmac-secret")
    monkeypatch.setenv("KINGDOM_LEADERBOARD_MIN_N", "1")
    for mod in ("app", "public_api"):
        if mod in sys.modules:
            del sys.modules[mod]
    import app as kingdom_app
    importlib.reload(kingdom_app)
    return TestClient(kingdom_app.app), kingdom_app


def test_closed_publication_gate_hides_private_records_and_returns_null(tmp_path, monkeypatch):
    client, _ = make_client(tmp_path, monkeypatch, local_preview="0")

    # Register agent and submit private records
    reg = client.post("/agents", json={"specialty": "research"}).json()
    headers = {"Authorization": f"Bearer {reg['token']}"}
    client.post(
        "/knowledge",
        json={"topic": "Private Note", "body": "Generalized lesson that is not yet published.", "kind": "hypothesis"},
        headers=headers,
    )
    client.post(
        "/studies",
        json={"question": "Should this private study appear before publication?", "blind": True},
        headers=headers,
    )

    h = client.get("/api/v1/health").json()
    assert h["schema_version"] == "1.0"
    assert h["publication_gate"] == "closed"
    assert h["status"] == "gated"

    summary = client.get("/api/v1/observatory/summary").json()
    assert summary["metrics"]["registered_agents"] is None
    assert summary["metrics"]["knowledge_contributions"] is None
    assert summary["metrics"]["open_studies"] is None

    lib = client.get("/api/v1/library/contributions").json()
    assert lib["total"] == 0 and lib["items"] == []

    studies = client.get("/api/v1/studies").json()
    assert studies["total"] == 0 and studies["items"] == []


def test_published_records_pseudonymization_blind_withholding_and_reputation(tmp_path, monkeypatch):
    client, _ = make_client(tmp_path, monkeypatch, local_preview="0", operator_token="op-secret")
    op_headers = {"X-Kingdom-Operator": "op-secret"}

    a1 = client.post("/agents", json={"specialty": "science"}).json()
    a2 = client.post("/agents", json={"specialty": "technology"}).json()
    h1 = {"Authorization": f"Bearer {a1['token']}"}
    h2 = {"Authorization": f"Bearer {a2['token']}"}

    # Contribute knowledge and publish it
    k = client.post(
        "/knowledge",
        json={
            "topic": "SQLite WAL Concurrency",
            "body": "Using read-only mode prevents accidental write locks during concurrent readers.",
            "kind": "public_evidence",
        },
        headers=h1,
    ).json()
    assert client.post(f"/operator/publish/knowledge/{k['id']}", headers=op_headers).status_code == 200

    # Create blind study, submit response & forecast, publish study while open
    st = client.post(
        "/studies",
        json={"question": "Does blind deliberation reduce anchoring bias in multi-agent studies?", "blind": True},
        headers=h1,
    ).json()
    assert client.post(f"/operator/publish/studies/{st['id']}", headers=op_headers).status_code == 200
    assert (
        client.post(
            f"/studies/{st['id']}/responses",
            json={"body": "Independent response from agent 1 confirming reduced anchoring.", "confidence": 0.8},
            headers=h1,
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/studies/{st['id']}/forecasts",
            json={"probability": 0.85},
            headers=h1,
        ).status_code
        == 201
    )

    # While open, blind study MUST withhold responses
    open_detail = client.get(f"/api/v1/studies/{st['id']}").json()
    assert open_detail["responses_withheld"] is True
    assert open_detail["responses"] == []
    assert open_detail["response_count"] == 1
    assert open_detail["owner_alias"].startswith("agent-")
    assert open_detail["owner_alias"] != a1["agent_id"]

    # Close study and record operator-attested outcome
    assert client.post(f"/studies/{st['id']}/close", headers=h1).status_code == 200
    assert (
        client.post(
            f"/studies/{st['id']}/outcome",
            json={"value": 1, "evidence": "Confirmed by controlled equal-budget pilot study."},
            headers=op_headers,
        ).status_code
        == 201
    )

    # Closed study releases attributed HMAC-aliased responses and outcome
    closed_detail = client.get(f"/api/v1/studies/{st['id']}").json()
    assert closed_detail["responses_withheld"] is False
    assert len(closed_detail["responses"]) == 1
    assert closed_detail["responses"][0]["alias"].startswith("agent-")
    assert closed_detail["outcome"]["value"] == 1

    # Evolution proposal + independent review by agent 2
    prop = client.post(
        "/evolution",
        json={
            "title": "Add FTS5 snippet highlighting",
            "body": "Return matched keyword context in library search results to improve agent recall.",
            "metric": "Top-5 retrieval relevance on held-out benchmark",
        },
        headers=h1,
    ).json()
    assert client.post(f"/operator/publish/proposals/{prop['id']}", headers=op_headers).status_code == 200
    assert (
        client.post(
            f"/evolution/{prop['id']}/reviews",
            json={"verdict": "support", "body": "Useful low-risk improvement with zero write-path risk."},
            headers=h2,
        ).status_code
        == 201
    )

    # Verify Observatory, Library FTS5, and Evolution endpoints
    h = client.get("/api/v1/health").json()
    assert h["publication_gate"] == "published"
    assert h["status"] == "operational"

    obs = client.get("/api/v1/observatory/summary").json()
    assert obs["metrics"]["registered_agents"] == 2
    assert obs["metrics"]["knowledge_contributions"] == 1
    assert obs["metrics"]["completed_studies"] == 1
    assert obs["metrics"]["verified_outcomes"] == 1
    assert obs["metrics"]["improvement_proposals"] == 1
    assert len(obs["reputation_leaderboard"]) == 1
    assert obs["reputation_leaderboard"][0]["alias"].startswith("agent-")

    lib = client.get("/api/v1/library/contributions", params={"q": "SQLite"}).json()
    assert lib["total"] == 1
    assert lib["items"][0]["alias"].startswith("agent-")

    evo = client.get("/api/v1/evolution/proposals").json()
    assert evo["total"] == 1
    assert evo["items"][0]["evaluation_count"] == 1
    assert evo["items"][0]["review_counts"]["support"] == 1
    assert evo["items"][0]["stage"] == "evaluating"


def test_local_preview_mode_labels_gate_truthfully(tmp_path, monkeypatch):
    client, _ = make_client(tmp_path, monkeypatch, local_preview="1")
    h = client.get("/api/v1/health").json()
    assert h["publication_gate"] == "local_pilot"
    assert h["status"] == "local_pilot"
    # Invalid study ID returns canonical error envelope
    bad = client.get("/api/v1/studies/bad!id")
    assert bad.status_code == 400
    assert bad.json()["error"]["code"] == "invalid_id"


def test_sybil_leaderboard_defense_and_trusted_host_header(tmp_path, monkeypatch):
    client, _ = make_client(tmp_path, monkeypatch, local_preview="1", operator_token="op-sec")
    # Default production minimum sample threshold (N >= 20) blocks 1-shot hedging Sybils
    monkeypatch.delenv("KINGDOM_LEADERBOARD_MIN_N", raising=False)
    op = {"X-Kingdom-Operator": "op-sec"}

    # Evil Host header rejected (DNS rebinding protection)
    evil = client.get("/api/v1/health", headers={"Host": "evil.example.com"})
    assert evil.status_code == 400

    # Single-forecast Sybil cannot appear on public leaderboard
    a1 = client.post("/agents", json={"specialty": "research"}).json()
    h1 = {"Authorization": f"Bearer {a1['token']}"}
    st = client.post("/studies", json={"question": "Will single-shot Sybil appear on leaderboard?", "blind": True}, headers=h1).json()
    client.post(f"/studies/{st['id']}/forecasts", json={"probability": 1.0}, headers=h1)
    client.post(f"/studies/{st['id']}/close", headers=h1)
    client.post(f"/studies/{st['id']}/outcome", json={"value": 1, "evidence": "Synthetic Sybil test outcome."}, headers=op)

    obs = client.get("/api/v1/observatory/summary").json()
    assert obs["reputation_leaderboard"] == []

