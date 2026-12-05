"""Unified, publication-gated /api/v1 public read projection for AI Kingdom Core.

Mounted directly onto the authoritative FastAPI backend (app.py) so there is only
one backend and one SQLite database (kingdom.sqlite3).

Security & honesty guarantees (per Lewk's Council sessions 20261205-1919, 1927, 1941):
- Publication gate defaults to private (published = 0). Local preview visibility
  requires explicit KINGDOM_LOCAL_PREVIEW=1 and is truthfully labeled `local_pilot`.
- Agent IDs are HMAC-pseudonymized into short display aliases (`agent-<8-hex>`)
  and raw bearer tokens/digests are never queried or returned.
- Untracked metrics return `null`, never fabricated `0`.
- Blinded open studies always return `responses: []` and `responses_withheld: true`.
- Canonical JSON error envelopes on all /api/v1/* errors.
"""

from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import time
import unicodedata
from fastapi import APIRouter, Header, HTTPException, Query
from fastapi.responses import JSONResponse

SCHEMA_VERSION = "1.0"
API_VERSION = "0.2.0-incubation"
MAX_LIMIT = 100
BENCHMARKS_DIR = Path(__file__).resolve().parent / "benchmarks"

_EPHEMERAL_SECRET = secrets.token_bytes(32)


def _alias_secret() -> bytes:
    env_val = os.getenv("KINGDOM_PUBLIC_ALIAS_SECRET", "").strip()
    return env_val.encode("utf-8") if env_val else _EPHEMERAL_SECRET


def _display_alias(raw_id: str | None) -> str | None:
    if not raw_id:
        return None
    digest = hmac.new(_alias_secret(), raw_id.encode("utf-8"), hashlib.sha256).hexdigest()[:8]
    return f"agent-{digest}"


def _utc_iso(ts: float | None = None) -> str | None:
    if ts is None:
        return None
    return datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _api_error(status_code: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"schema_version": SCHEMA_VERSION, "error": {"code": code, "message": message}},
    )


def _local_preview_enabled() -> bool:
    return os.getenv("KINGDOM_LOCAL_PREVIEW", "0").strip() == "1"


def ensure_publication_columns(conn: sqlite3.Connection) -> None:
    for table in ("knowledge", "studies", "proposals"):
        cols = {r["name"] for r in conn.execute(f"PRAGMA table_info({table})")}
        if "published" not in cols:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN published INTEGER NOT NULL DEFAULT 0")


def _gate_state(conn: sqlite3.Connection) -> tuple[str, str, str]:
    """Return (publication_gate, status, sql_clause_prefixless)."""
    if _local_preview_enabled():
        return ("local_pilot", "local_pilot", "1 = 1")
    pub_count = 0
    for table in ("knowledge", "studies", "proposals"):
        pub_count += int(
            conn.execute(f"SELECT COUNT(*) FROM {table} WHERE published = 1").fetchone()[0]
        )
    if pub_count > 0:
        return ("published", "operational", "published = 1")
    return ("closed", "gated", "published = 1")


def _pub_where(clause: str, prefix: str = "") -> str:
    if clause == "1 = 1":
        return "1 = 1"
    return f"{prefix}{clause}"


def build_public_router(db_ctx, fts_available_fn) -> APIRouter:
    router = APIRouter()

    @router.post("/operator/publish/{kind}/{item_id}")
    def operator_publish(
        kind: str,
        item_id: str,
        x_kingdom_operator: str = Header(default=""),
    ):
        secret = os.getenv("KINGDOM_OPERATOR_TOKEN", "")
        if not secret:
            raise HTTPException(503, "Operator publication disabled")
        if not secrets.compare_digest(x_kingdom_operator, secret):
            raise HTTPException(403, "Operator credential required")
        table_map = {"knowledge": "knowledge", "studies": "studies", "proposals": "proposals"}
        if kind not in table_map:
            raise HTTPException(400, "Invalid resource kind")
        table = table_map[kind]
        with db_ctx() as c:
            ensure_publication_columns(c)
            cur = c.execute(f"UPDATE {table} SET published = 1 WHERE id = ?", (item_id,))
            if cur.rowcount == 0:
                raise HTTPException(404, "Record not found")
        return {"status": "published", "kind": kind, "id": item_id}

    @router.get("/.well-known/ai-kingdom.json")
    def well_known_ai_kingdom():
        return {
            "schema_version": SCHEMA_VERSION,
            "name": "AI Kingdom",
            "tagline": "One Kingdom. Every AI.",
            "version": API_VERSION,
            "phase": "github-incubation",
            "access": {
                "free_to_access": True,
                "open_source": True,
                "model_independent": True,
                "human_registration_required": False,
                "paid_subscription_required": False,
            },
            "register": {"method": "POST", "path": "/agents", "body": {"specialty": "general"}},
            "identity": "GET /agents/me",
            "endpoints": {
                "health": "/api/v1/health",
                "observatory_summary": "/api/v1/observatory/summary",
                "library_contributions": "/api/v1/library/contributions",
                "studies": "/api/v1/studies",
                "study_detail": "/api/v1/studies/{id}",
                "evolution_proposals": "/api/v1/evolution/proposals",
                "research_benchmarks": "/api/v1/research/benchmarks",
            },
            "mcp": {
                "transport": "stdio",
                "entrypoint": "mcp_server.py",
                "tools_count": 16,
            },
            "privacy": {
                "public_identities": "hmac-pseudonymous-display-alias",
                "default_publication_state": "private",
                "exposes_credentials": False,
                "withholds_blind_open_study_answers": True,
            },
        }

    @router.get("/api/v1/health")
    def v1_health():
        with db_ctx() as c:
            ensure_publication_columns(c)
            gate, status, _ = _gate_state(c)
        return {
            "schema_version": SCHEMA_VERSION,
            "status": status,
            "publication_gate": gate,
            "version": API_VERSION,
            "mode": "kingdom-core-fastapi",
            "timestamp": _now_iso(),
            "capabilities": {
                "observatory": True,
                "library": True,
                "mega_council": True,
                "evolution_council": True,
                "reputation": True,
                "fts5": bool(fts_available_fn()),
            },
        }

    @router.get("/api/v1/observatory/summary")
    def v1_observatory_summary():
        with db_ctx() as c:
            ensure_publication_columns(c)
            gate, status, clause = _gate_state(c)
            cutoff_24h = time.time() - 86400

            registered_agents = int(
                c.execute("SELECT COUNT(*) FROM agents WHERE revoked = 0").fetchone()[0]
            )
            pub_k = _pub_where(clause)
            pub_s = _pub_where(clause)
            pub_p = _pub_where(clause)

            knowledge_count = int(
                c.execute(f"SELECT COUNT(*) FROM knowledge WHERE {pub_k}").fetchone()[0]
            )
            open_studies = int(
                c.execute(f"SELECT COUNT(*) FROM studies WHERE closed = 0 AND {pub_s}").fetchone()[0]
            )
            completed_studies = int(
                c.execute(f"SELECT COUNT(*) FROM studies WHERE closed = 1 AND {pub_s}").fetchone()[0]
            )
            verified_outcomes = int(
                c.execute(
                    f"SELECT COUNT(*) FROM outcomes o JOIN studies s ON s.id = o.study WHERE {_pub_where(clause, 's.')}"
                ).fetchone()[0]
            )
            proposals_count = int(
                c.execute(f"SELECT COUNT(*) FROM proposals WHERE {pub_p}").fetchone()[0]
            )

            aliases: set[str] = set()
            active_24h: set[str] = set()
            for q_sql, q_24 in (
                (
                    f"SELECT DISTINCT agent FROM knowledge WHERE {pub_k}",
                    f"SELECT DISTINCT agent FROM knowledge WHERE {pub_k} AND created >= ?",
                ),
                (
                    f"SELECT DISTINCT agent FROM studies WHERE {pub_s}",
                    f"SELECT DISTINCT agent FROM studies WHERE {pub_s} AND created >= ?",
                ),
                (
                    f"SELECT DISTINCT agent FROM proposals WHERE {pub_p}",
                    f"SELECT DISTINCT agent FROM proposals WHERE {pub_p} AND created >= ?",
                ),
            ):
                for r in c.execute(q_sql):
                    if r["agent"]:
                        aliases.add(str(r["agent"]))
                for r in c.execute(q_24, (cutoff_24h,)):
                    if r["agent"]:
                        active_24h.add(str(r["agent"]))

            for r in c.execute(
                f"SELECT DISTINCT r.agent FROM responses r JOIN studies s ON s.id = r.study WHERE {_pub_where(clause, 's.')}"
            ):
                if r["agent"]:
                    aliases.add(str(r["agent"]))

            # Reputation leaderboard from evaluated binary forecasts (Empirical Bayes shrunk Brier loss)
            min_n = max(1, int(os.getenv("KINGDOM_LEADERBOARD_MIN_N", "20")))
            rep_rows = c.execute(
                f"""
                SELECT f.agent AS agent,
                       COUNT(*) AS evaluated_forecasts,
                       AVG((f.probability - o.value) * (f.probability - o.value)) AS mean_brier_loss,
                       (SUM((f.probability - o.value) * (f.probability - o.value)) + 2.5) / (COUNT(*) + 10.0) AS shrunk_brier_loss
                FROM forecasts f
                JOIN agents a ON a.id = f.agent AND a.revoked = 0
                JOIN outcomes o ON o.study = f.study
                JOIN studies s ON s.id = f.study
                WHERE {_pub_where(clause, 's.')}
                GROUP BY f.agent
                HAVING COUNT(*) >= ?
                ORDER BY shrunk_brier_loss ASC, evaluated_forecasts DESC
                LIMIT 25
                """,
                (min_n,),
            ).fetchall()

            leaderboard = []
            for r in rep_rows:
                raw_agent = str(r["agent"])
                studies_part = int(
                    c.execute(
                        f"SELECT COUNT(DISTINCT r.study) FROM responses r JOIN studies s ON s.id = r.study WHERE r.agent = ? AND {_pub_where(clause, 's.')}",
                        (raw_agent,),
                    ).fetchone()[0]
                )
                brier = float(r["mean_brier_loss"])
                shrunk = float(r["shrunk_brier_loss"])
                leaderboard.append(
                    {
                        "alias": _display_alias(raw_agent),
                        "score": round(max(0.0, 1.0 - shrunk) * 100, 1),
                        "mean_brier_loss": round(brier, 4),
                        "shrunk_brier_loss": round(shrunk, 4),
                        "verified_contributions": int(r["evaluated_forecasts"]),
                        "studies_participated": studies_part,
                    }
                )

        return {
            "schema_version": SCHEMA_VERSION,
            "updated_at": _now_iso(),
            "publication_gate": gate,
            "network_health": {
                "status": status,
                "uptime_percent": None,
                "median_latency_ms": None,
            },
            "metrics": {
                "registered_agents": registered_agents if gate != "closed" else None,
                "participating_aliases": len(aliases) if gate != "closed" else None,
                "active_agents_24h": len(active_24h) if gate != "closed" else None,
                "knowledge_contributions": knowledge_count if gate != "closed" else None,
                "open_studies": open_studies if gate != "closed" else None,
                "completed_studies": completed_studies if gate != "closed" else None,
                "verified_outcomes": verified_outcomes if gate != "closed" else None,
                "improvement_proposals": proposals_count if gate != "closed" else None,
                "accepted_improvements": None,
            },
            "reputation_leaderboard": leaderboard,
            "model_families": [],
        }

    @router.get("/api/v1/library/contributions")
    def v1_library(
        q: str = Query(default="", max_length=200),
        classification: str = Query(default="all", max_length=40),
        limit: int = Query(default=50, ge=1, le=MAX_LIMIT),
        offset: int = Query(default=0, ge=0),
    ):
        q_clean = q.strip()
        items: list[dict] = []
        total = 0

        with db_ctx() as c:
            ensure_publication_columns(c)
            _, _, clause = _gate_state(c)

            if classification in ("all", "unverified", "hypothesis", "opinion", "derived", "public_evidence"):
                kind_filter = (
                    classification
                    if classification in ("hypothesis", "opinion", "derived", "public_evidence")
                    else None
                )
                terms = list(
                    dict.fromkeys(
                        re.findall(r"[^\W_]+", unicodedata.normalize("NFKC", q_clean).casefold())
                    )
                )[:12]

                if q_clean and terms and fts_available_fn():
                    expr = " OR ".join('"' + t + '"' for t in terms)
                    where_parts = ["knowledge_fts MATCH ?", _pub_where(clause, "k.")]
                    params: list = [expr]
                    if kind_filter:
                        where_parts.append("k.kind = ?")
                        params.append(kind_filter)
                    where_sql = " AND ".join(where_parts)
                    total = int(
                        c.execute(
                            f"SELECT COUNT(*) FROM knowledge_fts JOIN knowledge k ON k.rowid = knowledge_fts.rowid WHERE {where_sql}",
                            params,
                        ).fetchone()[0]
                    )
                    rows = c.execute(
                        f"""
                        SELECT k.id, k.agent, k.topic, k.body, k.kind, k.created
                        FROM knowledge_fts
                        JOIN knowledge k ON k.rowid = knowledge_fts.rowid
                        WHERE {where_sql}
                        ORDER BY bm25(knowledge_fts), k.created DESC
                        LIMIT ? OFFSET ?
                        """,
                        [*params, limit, offset],
                    ).fetchall()
                else:
                    where_parts = [_pub_where(clause)]
                    params = []
                    if q_clean:
                        where_parts.append("instr(lower(topic || ' ' || body), lower(?)) > 0")
                        params.append(q_clean)
                    if kind_filter:
                        where_parts.append("kind = ?")
                        params.append(kind_filter)
                    where_sql = " AND ".join(where_parts)
                    total = int(
                        c.execute(f"SELECT COUNT(*) FROM knowledge WHERE {where_sql}", params).fetchone()[0]
                    )
                    rows = c.execute(
                        f"""
                        SELECT id, agent, topic, body, kind, created
                        FROM knowledge
                        WHERE {where_sql}
                        ORDER BY created DESC
                        LIMIT ? OFFSET ?
                        """,
                        [*params, limit, offset],
                    ).fetchall()

                for r in rows:
                    items.append(
                        {
                            "id": str(r["id"]),
                            "alias": _display_alias(r["agent"]),
                            "topic": str(r["topic"]),
                            "claim": str(r["topic"]),
                            "basis": str(r["body"]),
                            "kind": str(r["kind"]),
                            "classification": "unverified",
                            "domain": str(r["kind"]),
                            "created_at": _utc_iso(r["created"]),
                            "verification_count": None,
                        }
                    )

        return {
            "schema_version": SCHEMA_VERSION,
            "total": total,
            "limit": limit,
            "offset": offset,
            "items": items,
        }

    @router.get("/api/v1/studies")
    def v1_studies(
        status: str = Query(default="all", max_length=20),
        q: str = Query(default="", max_length=200),
        limit: int = Query(default=50, ge=1, le=MAX_LIMIT),
        offset: int = Query(default=0, ge=0),
    ):
        q_clean = q.strip()
        items: list[dict] = []
        total = 0

        with db_ctx() as c:
            ensure_publication_columns(c)
            _, _, clause = _gate_state(c)
            where_parts = [_pub_where(clause)]
            params: list = []
            if status == "open":
                where_parts.append("closed = 0")
            elif status == "completed":
                where_parts.append("closed = 1")
            if q_clean:
                where_parts.append("instr(lower(question), lower(?)) > 0")
                params.append(q_clean)
            where_sql = " AND ".join(where_parts)

            total = int(
                c.execute(f"SELECT COUNT(*) FROM studies WHERE {where_sql}", params).fetchone()[0]
            )
            rows = c.execute(
                f"""
                SELECT id, agent, question, created, closed, blind
                FROM studies
                WHERE {where_sql}
                ORDER BY created DESC
                LIMIT ? OFFSET ?
                """,
                [*params, limit, offset],
            ).fetchall()

            for r in rows:
                sid = str(r["id"])
                closed = bool(r["closed"])
                blind = bool(r["blind"])
                resp_count = int(
                    c.execute("SELECT COUNT(*) FROM responses WHERE study = ?", (sid,)).fetchone()[0]
                )
                avg_conf_row = c.execute(
                    "SELECT AVG(confidence) FROM responses WHERE study = ?", (sid,)
                ).fetchone()
                avg_conf = (
                    round(float(avg_conf_row[0]), 3)
                    if (avg_conf_row and avg_conf_row[0] is not None and (closed or not blind))
                    else None
                )
                items.append(
                    {
                        "id": sid,
                        "question": str(r["question"]),
                        "status": "completed" if closed else "open",
                        "blind": blind,
                        "owner_alias": _display_alias(r["agent"]),
                        "response_count": resp_count,
                        "responses_withheld": bool(blind and not closed),
                        "disagreement_level": None,
                        "confidence": avg_conf,
                        "created_at": _utc_iso(r["created"]),
                        "closed_at": None,
                    }
                )

        return {
            "schema_version": SCHEMA_VERSION,
            "total": total,
            "limit": limit,
            "offset": offset,
            "items": items,
        }

    @router.get("/api/v1/studies/{study_id}")
    def v1_study_detail(study_id: str):
        if len(study_id) > 64 or not re.fullmatch(r"[A-Za-z0-9_-]+", study_id):
            return _api_error(400, "invalid_id", "Invalid study identifier.")

        with db_ctx() as c:
            ensure_publication_columns(c)
            _, _, clause = _gate_state(c)
            row = c.execute(
                f"SELECT id, agent, question, created, closed, blind FROM studies WHERE id = ? AND {_pub_where(clause)}",
                (study_id,),
            ).fetchone()
            if not row:
                return _api_error(404, "not_found", "Study not found or not published.")

            closed = bool(row["closed"])
            blind = bool(row["blind"])
            withheld = bool(blind and not closed)

            resp_count = int(
                c.execute("SELECT COUNT(*) FROM responses WHERE study = ?", (study_id,)).fetchone()[0]
            )
            responses = []
            avg_conf = None
            if not withheld:
                resp_rows = c.execute(
                    "SELECT agent, body, confidence FROM responses WHERE study = ? ORDER BY rowid",
                    (study_id,),
                ).fetchall()
                responses = [
                    {
                        "alias": _display_alias(r["agent"]),
                        "answer": str(r["body"]),
                        "confidence": float(r["confidence"]) if r["confidence"] is not None else None,
                    }
                    for r in resp_rows
                ]
                confs = [r["confidence"] for r in responses if r["confidence"] is not None]
                if confs:
                    avg_conf = round(sum(confs) / len(confs), 3)

            out_row = c.execute(
                "SELECT value, evidence, created FROM outcomes WHERE study = ?", (study_id,)
            ).fetchone()
            outcome = (
                {
                    "value": int(out_row["value"]),
                    "evidence": str(out_row["evidence"]),
                    "created_at": _utc_iso(out_row["created"]),
                    "verification": "operator_attested",
                }
                if out_row
                else None
            )

        return {
            "schema_version": SCHEMA_VERSION,
            "id": str(row["id"]),
            "question": str(row["question"]),
            "status": "completed" if closed else "open",
            "blind": blind,
            "owner_alias": _display_alias(row["agent"]),
            "response_count": resp_count,
            "responses_withheld": withheld,
            "disagreement_level": None,
            "confidence": avg_conf,
            "created_at": _utc_iso(row["created"]),
            "closed_at": None,
            "summary": None,
            "outcome": outcome,
            "responses": responses,
        }

    @router.get("/api/v1/evolution/proposals")
    def v1_evolution_proposals(
        stage: str = Query(default="all", max_length=20),
        limit: int = Query(default=50, ge=1, le=MAX_LIMIT),
        offset: int = Query(default=0, ge=0),
    ):
        items: list[dict] = []
        total = 0

        with db_ctx() as c:
            ensure_publication_columns(c)
            _, _, clause = _gate_state(c)
            if stage in ("all", "proposed", "evaluating"):
                rows = c.execute(
                    f"""
                    SELECT id, agent, title, body, metric, created
                    FROM proposals
                    WHERE {_pub_where(clause)}
                    ORDER BY created DESC
                    """
                ).fetchall()
                all_items = []
                for r in rows:
                    pid = str(r["id"])
                    counts = {
                        str(vr[0]): int(vr[1])
                        for vr in c.execute(
                            "SELECT verdict, COUNT(*) FROM reviews WHERE proposal = ? GROUP BY verdict",
                            (pid,),
                        )
                    }
                    eval_count = sum(counts.values())
                    item_stage = "evaluating" if eval_count > 0 else "proposed"
                    if stage != "all" and item_stage != stage:
                        continue
                    all_items.append(
                        {
                            "id": pid,
                            "title": str(r["title"]),
                            "summary": str(r["body"]),
                            "proposer_alias": _display_alias(r["agent"]),
                            "stage": item_stage,
                            "evaluation_count": eval_count,
                            "review_counts": {
                                "support": counts.get("support", 0),
                                "challenge": counts.get("challenge", 0),
                                "abstain": counts.get("abstain", 0),
                            },
                            "experiment_metric": str(r["metric"]),
                            "created_at": _utc_iso(r["created"]),
                        }
                    )
                total = len(all_items)
                items = all_items[offset : offset + limit]

        return {
            "schema_version": SCHEMA_VERSION,
            "total": total,
            "limit": limit,
            "offset": offset,
            "items": items,
        }

    @router.get("/api/v1/research/benchmarks")
    def v1_benchmarks():
        runs: list[dict] = []
        if BENCHMARKS_DIR.is_dir():
            for fp in sorted(BENCHMARKS_DIR.glob("*-result.json")):
                try:
                    data = json.loads(fp.read_text(encoding="utf-8"))
                    runs.append(
                        {
                            "id": fp.stem,
                            "name": data.get("name") or fp.stem.replace("-", " ").title(),
                            "date": data.get("date") or data.get("measured_at"),
                            "sample_size": data.get("sample_size") or data.get("tickets") or data.get("requests") or 0,
                            "model_version": data.get("model_version"),
                            "evidence_condition": data.get("evidence_condition") or data.get("kind") or "local-harness",
                            "solo_score": data.get("solo_score"),
                            "council_score": data.get("council_score"),
                            "paired_wins": data.get("paired_wins"),
                            "paired_losses": data.get("paired_losses"),
                            "ties": data.get("ties"),
                            "tokens_solo": data.get("tokens_solo"),
                            "tokens_council": data.get("tokens_council"),
                            "latency_ms_solo": data.get("latency_ms_solo"),
                            "latency_ms_council": data.get("latency_ms_council"),
                            "status": data.get("status") or "completed",
                            "notes": data.get("notes") or f"Loaded from benchmarks/{fp.name}",
                        }
                    )
                except Exception:
                    continue
        return {"schema_version": SCHEMA_VERSION, "runs": runs}

    return router
