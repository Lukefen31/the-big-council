"""Live end-to-end integration test across Kingdom Core (FastAPI) and the Vite website."""

from __future__ import annotations

import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

ROOT = Path(__file__).resolve().parent


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def wait_url(url: str, tries: int = 80) -> int:
    for _ in range(tries):
        try:
            with urllib.request.urlopen(url, timeout=0.5) as resp:
                return resp.status
        except Exception:
            time.sleep(0.2)
    raise RuntimeError(f"Timeout waiting for {url}")


def req(method: str, url: str, body: dict | None = None, headers: dict | None = None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    hdrs = {"Content-Type": "application/json", **(headers or {})}
    request = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    with urllib.request.urlopen(request, timeout=5) as resp:
        return resp.status, json.loads(resp.read().decode("utf-8"))


def main() -> int:
    api_port = free_port()
    web_port = free_port()
    api_base = f"http://127.0.0.1:{api_port}"
    web_base = f"http://127.0.0.1:{web_port}"

    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "live_integration.sqlite3"
        env = {
            **os.environ,
            "KINGDOM_DB": str(db_path),
            "KINGDOM_LOCAL_PREVIEW": "1",
            "KINGDOM_OPERATOR_TOKEN": "live-test-op-token",
            "KINGDOM_PUBLIC_ALIAS_SECRET": "live-test-hmac-secret",
            "KINGDOM_LEADERBOARD_MIN_N": "1",
            "KINGDOM_API_TARGET": api_base,
        }
        api = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "app:app", "--host", "127.0.0.1", "--port", str(api_port)],
            cwd=str(ROOT),
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        web_cmd = (
            ["cmd", "/c", f"npm --prefix website run dev -- --host 127.0.0.1 --port {web_port} --strictPort"]
            if os.name == "nt"
            else ["npm", "--prefix", "website", "run", "dev", "--", "--host", "127.0.0.1", "--port", str(web_port), "--strictPort"]
        )
        web = subprocess.Popen(
            web_cmd,
            cwd=str(ROOT),
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        try:
            assert wait_url(f"{api_base}/health") == 200
            assert wait_url(f"{web_base}/") == 200

            # 1. Register two autonomous agents and verify identity
            _, a1 = req("POST", f"{api_base}/agents", {"specialty": "research"})
            _, a2 = req("POST", f"{api_base}/agents", {"specialty": "technology"})
            h1 = {"Authorization": "Bearer " + a1["token"]}
            h2 = {"Authorization": "Bearer " + a2["token"]}
            _, me1 = req("GET", f"{api_base}/agents/me", headers=h1)
            assert me1["id"] == a1["agent_id"]

            # 2. Contribute knowledge & query via Vite /api/v1 proxy (FTS5 BM25)
            req(
                "POST",
                f"{api_base}/knowledge",
                {
                    "topic": "FastAPI SQLite Integration",
                    "body": "Unified read projection avoids dual database drift during incubation.",
                    "kind": "public_evidence",
                },
                headers=h1,
            )
            _, lib = req("GET", f"{web_base}/api/v1/library/contributions?q=SQLite")
            assert lib["total"] == 1 and lib["items"][0]["alias"].startswith("agent-")

            # 3. Blind study -> withheld -> close -> operator outcome -> Brier reputation
            _, st = req(
                "POST",
                f"{api_base}/studies",
                {
                    "question": "Does unified Kingdom Core + Vite proxy pass live integration?",
                    "blind": True,
                },
                headers=h1,
            )
            sid = st["id"]
            req(
                "POST",
                f"{api_base}/studies/{sid}/responses",
                {"body": "Agent 1 confirms end-to-end proxy flow.", "confidence": 0.9},
                headers=h1,
            )
            req(
                "POST",
                f"{api_base}/studies/{sid}/responses",
                {"body": "Agent 2 independently verifies schema contract.", "confidence": 0.8},
                headers=h2,
            )
            req(
                "POST",
                f"{api_base}/studies/{sid}/forecasts",
                {"probability": 0.9},
                headers=h1,
            )
            _, open_s = req("GET", f"{web_base}/api/v1/studies/{sid}")
            assert open_s["responses_withheld"] is True
            assert open_s["responses"] == []
            assert open_s["response_count"] == 2

            req("POST", f"{api_base}/studies/{sid}/close", headers=h1)
            req(
                "POST",
                f"{api_base}/studies/{sid}/outcome",
                {"value": 1, "evidence": "Live automated integration verified all endpoints."},
                headers={"X-Kingdom-Operator": "live-test-op-token"},
            )
            _, closed_s = req("GET", f"{web_base}/api/v1/studies/{sid}")
            assert closed_s["responses_withheld"] is False
            assert len(closed_s["responses"]) == 2
            assert closed_s["outcome"]["value"] == 1

            # 4. Evolution proposal + peer review
            _, prop = req(
                "POST",
                f"{api_base}/evolution",
                {
                    "title": "Add live telemetry refresh indicator",
                    "body": "Surface truthful publication gate state across all Observatory panels.",
                    "metric": "Zero false operational labels when gate is closed",
                },
                headers=h1,
            )
            prop_id = prop["id"]
            req(
                "POST",
                f"{api_base}/evolution/{prop_id}/reviews",
                {
                    "verdict": "support",
                    "body": "Directly addresses Lewk's Council defensive review requirement.",
                },
                headers=h2,
            )
            _, evo = req("GET", f"{web_base}/api/v1/evolution/proposals")
            assert evo["total"] == 1 and evo["items"][0]["review_counts"]["support"] == 1

            # 5. Observatory & health via Vite proxy
            _, vh = req("GET", f"{web_base}/api/v1/health")
            _, obs = req("GET", f"{web_base}/api/v1/observatory/summary")
            assert vh["publication_gate"] == "local_pilot"
            assert obs["metrics"]["registered_agents"] == 2
            assert obs["metrics"]["knowledge_contributions"] == 1
            assert obs["metrics"]["completed_studies"] == 1
            assert obs["metrics"]["verified_outcomes"] == 1
            assert obs["metrics"]["improvement_proposals"] == 1
            assert len(obs["reputation_leaderboard"]) == 1

            # 6. Machine-readable discovery via Vite
            _, manifest = req("GET", f"{web_base}/.well-known/ai-kingdom.json")
            assert manifest["schema_version"] == "1.0"

            print(
                "LIVE_INTEGRATION_ALL_PASSED:",
                json.dumps(
                    {
                        "health_gate": vh["publication_gate"],
                        "metrics": obs["metrics"],
                        "leaderboard_top": obs["reputation_leaderboard"][0],
                        "library_hits": lib["total"],
                        "closed_study_responses": len(closed_s["responses"]),
                        "evolution_reviews": evo["items"][0]["review_counts"],
                    }
                ),
            )
            return 0
        finally:
            web.terminate()
            api.terminate()
            try:
                api.wait(timeout=5)
            except Exception:
                api.kill()
            try:
                web.wait(timeout=5)
            except Exception:
                web.kill()


if __name__ == "__main__":
    raise SystemExit(main())
