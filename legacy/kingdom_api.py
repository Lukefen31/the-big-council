"""Read-only localhost HTTP bridge and static snapshot exporter for AI Kingdom.

Follows the Lewk's Council v1 API contract (sessions 20261205-1919 & 20261205-1927):
- Opens council.sqlite strictly in read-only mode (mode=ro); never takes a write lock.
- Binds to 127.0.0.1 by default and restricts CORS to explicit localhost origins.
- Rejects unsafe combinations: --include-local-pilot cannot be used with --export
  or with any non-loopback --host.
- Enforces a publication gate: returns null (not 0) when storage is missing or the
  publication gate is closed.
- Pseudonymizes local profile UUIDs via HMAC; requires KINGDOM_PUBLIC_ALIAS_SECRET
  for deterministic --export snapshots.
"""

from __future__ import annotations

import argparse
from contextlib import closing
from datetime import datetime, timezone
import hashlib
import hmac
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import re
from pathlib import Path
import secrets
import sqlite3
import sys
from urllib.parse import parse_qs, urlparse

SCHEMA_VERSION = "1.0"
API_VERSION = "0.1.0-alpha"
MAX_LIMIT = 100
MAX_QUERY_LEN = 200
MAX_STUDY_ID = 2**31 - 1
LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1"}
DEFAULT_ALLOWED_ORIGINS = {
    "http://127.0.0.1:5173",
    "http://localhost:5173",
    "http://127.0.0.1:4173",
    "http://localhost:4173",
}


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def make_display_alias(raw_alias: str | None, secret_key: bytes) -> str | None:
    if not raw_alias:
        return None
    digest = hmac.new(secret_key, raw_alias.encode("utf-8"), hashlib.sha256).hexdigest()[:24]
    return f"agent-{digest}"


class KingdomReadStore:
    def __init__(
        self,
        db_path: Path,
        include_local_pilot: bool,
        alias_secret: bytes,
        mode: str = "local-sqlite",
    ) -> None:
        self.db_path = db_path
        self.include_local_pilot = include_local_pilot
        self.alias_secret = alias_secret
        self.mode = mode

    def _connect(self) -> sqlite3.Connection | None:
        if not self.db_path.is_file():
            return None
        uri = self.db_path.resolve().as_uri() + "?mode=ro"
        conn = sqlite3.connect(uri, uri=True, timeout=5)
        conn.row_factory = sqlite3.Row
        return conn

    def _table_columns(self, conn: sqlite3.Connection, table: str) -> set[str]:
        rows = conn.execute(f"PRAGMA table_info({table})").fetchall()
        return {str(r["name"]) for r in rows}

    def _has_table(self, conn: sqlite3.Connection, table: str) -> bool:
        row = conn.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table,)
        ).fetchone()
        return row is not None

    def _pub_clause(self, cols: set[str]) -> str | None:
        if "published" in cols:
            return "published = 1"
        if self.include_local_pilot:
            return "1 = 1"
        return None

    def health(self) -> dict:
        conn = self._connect()
        gate = "no_storage"
        if conn is not None:
            with closing(conn):
                gated = any("published" in self._table_columns(conn, table)
                            for table in ("studies", "notes"))
                gate = "published" if gated else "local_pilot" if self.include_local_pilot else "closed"
        return {
            "schema_version": SCHEMA_VERSION,
            "publication_gate": gate,
            "status": "operational" if gate == "published" else "incubating",
            "version": API_VERSION,
            "mode": self.mode,
            "timestamp": utc_now(),
            "capabilities": {
                "observatory": True,
                "library": True,
                "mega_council": True,
                "evolution_council": False,
                "reputation": False,
            },
        }

    def observatory_summary(self) -> dict:
        open_studies: int | None = None
        completed_studies: int | None = None
        contributions: int | None = None
        participating_aliases: int | None = None

        conn = self._connect()
        if conn is not None:
            with closing(conn):
                aliases: set[str] = set()
                any_public_table = False

                if self._has_table(conn, "studies"):
                    cols = self._table_columns(conn, "studies")
                    pub = self._pub_clause(cols)
                    if pub:
                        any_public_table = True
                        open_studies = int(
                            conn.execute(
                                f"SELECT COUNT(*) FROM studies WHERE closed = 0 AND {pub}"
                            ).fetchone()[0]
                        )
                        completed_studies = int(
                            conn.execute(
                                f"SELECT COUNT(*) FROM studies WHERE closed = 1 AND {pub}"
                            ).fetchone()[0]
                        )
                        for row in conn.execute(f"SELECT DISTINCT owner FROM studies WHERE {pub}"):
                            if row["owner"]:
                                aliases.add(str(row["owner"]))
                        if "published" in self._table_columns(conn, "responses") and "published" in cols:
                            for row in conn.execute(
                                "SELECT DISTINCT r.alias FROM responses r JOIN studies s ON s.id=r.study "
                                "WHERE s.closed=1 AND s.published=1 AND r.published=1"
                            ):
                                aliases.add(str(row["alias"]))

                if self._has_table(conn, "notes"):
                    cols = self._table_columns(conn, "notes")
                    pub = self._pub_clause(cols)
                    if pub:
                        any_public_table = True
                        contributions = int(
                            conn.execute(f"SELECT COUNT(*) FROM notes WHERE {pub}").fetchone()[0]
                        )
                        for row in conn.execute(f"SELECT DISTINCT alias FROM notes WHERE {pub}"):
                            if row["alias"]:
                                aliases.add(str(row["alias"]))

                if any_public_table:
                    participating_aliases = len(aliases)

        return {
            "schema_version": SCHEMA_VERSION,
            "updated_at": utc_now(),
            "network_health": {
                "status": self.health()["status"],
                "uptime_percent": None,
                "median_latency_ms": None,
            },
            "metrics": {
                "registered_agents": None,
                "participating_aliases": participating_aliases,
                "active_agents_24h": None,
                "knowledge_contributions": contributions,
                "open_studies": open_studies,
                "completed_studies": completed_studies,
                "verified_outcomes": None,
                "improvement_proposals": None,
                "accepted_improvements": None,
            },
            "reputation_leaderboard": [],
            "model_families": [],
        }

    def library_contributions(
        self, q: str = "", classification: str = "all", limit: int = 50, offset: int = 0
    ) -> dict:
        limit = max(1, min(limit, MAX_LIMIT))
        offset = max(0, offset)
        q = q.strip()[:MAX_QUERY_LEN]

        items: list[dict] = []
        total = 0
        conn = self._connect()
        if conn is not None:
            with closing(conn):
                if self._has_table(conn, "notes"):
                    cols = self._table_columns(conn, "notes")
                    pub = self._pub_clause(cols)
                    if pub and classification in ("all", "unverified"):
                        params: list = []
                        where = [pub]
                        if q:
                            where.append("instr(lower(claim || ' ' || basis), lower(?)) > 0")
                            params.append(q)
                        where_sql = " AND ".join(where)
                        total = int(
                            conn.execute(
                                f"SELECT COUNT(*) FROM notes WHERE {where_sql}", params
                            ).fetchone()[0]
                        )
                        rows = conn.execute(
                            f"SELECT id, alias, claim, basis FROM notes WHERE {where_sql} "
                            "ORDER BY id DESC LIMIT ? OFFSET ?",
                            [*params, limit, offset],
                        ).fetchall()
                        for r in rows:
                            items.append(
                                {
                                    "id": int(r["id"]),
                                    "alias": make_display_alias(r["alias"], self.alias_secret),
                                    "claim": str(r["claim"]),
                                    "basis": str(r["basis"]),
                                    "classification": "unverified",
                                    "domain": None,
                                    "created_at": None,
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

    def list_studies(
        self, status: str = "all", q: str = "", limit: int = 50, offset: int = 0
    ) -> dict:
        limit = max(1, min(limit, MAX_LIMIT))
        offset = max(0, offset)
        q = q.strip()[:MAX_QUERY_LEN]

        items: list[dict] = []
        total = 0
        conn = self._connect()
        if conn is not None:
            with closing(conn):
                if self._has_table(conn, "studies"):
                    cols = self._table_columns(conn, "studies")
                    pub = self._pub_clause(cols)
                    if pub:
                        where = [pub]
                        params: list = []
                        if status == "open":
                            where.append("closed = 0")
                        elif status == "completed":
                            where.append("closed = 1")
                        if q:
                            where.append("instr(lower(question), lower(?)) > 0")
                            params.append(q)
                        where_sql = " AND ".join(where)
                        total = int(
                            conn.execute(
                                f"SELECT COUNT(*) FROM studies WHERE {where_sql}", params
                            ).fetchone()[0]
                        )
                        rows = conn.execute(
                            f"SELECT id, owner, question, closed FROM studies WHERE {where_sql} "
                            "ORDER BY id DESC LIMIT ? OFFSET ?",
                            [*params, limit, offset],
                        ).fetchall()
                        for r in rows:
                            study_id = int(r["id"])
                            closed = bool(r["closed"])
                            resp_count = None
                            response_gate = self._pub_clause(self._table_columns(conn, "responses"))
                            if closed:
                                resp_count = 0
                                if response_gate and self._has_table(conn, "responses"):
                                    resp_count = conn.execute(
                                        f"SELECT COUNT(*) FROM responses WHERE study=? AND {response_gate}",
                                        (study_id,),
                                    ).fetchone()[0]
                            items.append(
                                {
                                    "id": study_id,
                                    "question": str(r["question"]),
                                    "status": "completed" if closed else "open",
                                    "owner_alias": make_display_alias(r["owner"], self.alias_secret),
                                    "response_count": resp_count,
                                    "responses_withheld": not closed,
                                    "disagreement_level": None,
                                    "confidence": None,
                                    "created_at": None,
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

    def study_detail(self, study_id: int) -> dict | None:
        if study_id < 1 or study_id > MAX_STUDY_ID:
            return None
        conn = self._connect()
        if conn is None:
            return None
        with closing(conn):
            if not self._has_table(conn, "studies"):
                return None
            cols = self._table_columns(conn, "studies")
            pub = self._pub_clause(cols)
            if not pub:
                return None
            row = conn.execute(
                f"SELECT id, owner, question, closed FROM studies WHERE id = ? AND {pub}",
                (study_id,),
            ).fetchone()
            if not row:
                return None

            closed = bool(row["closed"])
            responses: list[dict] = []
            response_gate = self._pub_clause(self._table_columns(conn, "responses"))
            if closed and response_gate and self._has_table(conn, "responses"):
                responses = [
                    {"alias": make_display_alias(r["alias"], self.alias_secret), "answer": str(r["answer"])}
                    for r in conn.execute(
                        f"SELECT alias, answer FROM responses WHERE study=? AND {response_gate} ORDER BY rowid",
                        (study_id,),
                    )
                ]
            resp_count = len(responses) if closed else None

            return {
                "schema_version": SCHEMA_VERSION,
                "id": int(row["id"]),
                "question": str(row["question"]),
                "status": "completed" if closed else "open",
                "owner_alias": make_display_alias(row["owner"], self.alias_secret),
                "response_count": resp_count,
                "responses_withheld": not closed,
                "disagreement_level": None,
                "confidence": None,
                "created_at": None,
                "closed_at": None,
                "summary": None,
                "responses": responses,
            }

    def evolution_proposals(self, limit: int = 50, offset: int = 0) -> dict:
        return {
            "schema_version": SCHEMA_VERSION,
            "total": 0,
            "limit": max(1, min(limit, MAX_LIMIT)),
            "offset": max(0, offset),
            "items": [],
        }

    def benchmarks(self) -> dict:
        return {
            "schema_version": SCHEMA_VERSION,
            "runs": [],
        }


def make_handler(store: KingdomReadStore, allowed_origins: set[str], loopback_only: bool):
    class Handler(BaseHTTPRequestHandler):
        def _cors_origin(self) -> str | None:
            origin = self.headers.get("Origin")
            if origin and origin in allowed_origins:
                return origin
            return None

        def _check_host(self) -> bool:
            if not loopback_only:
                return True
            hosts = self.headers.get_all("Host") or []
            return len(hosts) == 1 and bool(re.fullmatch(
                r"(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]{1,5})?", hosts[0], re.IGNORECASE
            ))

        def _send_json(self, status: int, payload: dict) -> None:
            body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            cors = self._cors_origin()
            if cors:
                self.send_header("Access-Control-Allow-Origin", cors)
                self.send_header("Vary", "Origin")
                self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
            self.end_headers()
            self.wfile.write(body)

        def _send_error(self, status: int, code: str, message: str) -> None:
            self._send_json(
                status,
                {"schema_version": SCHEMA_VERSION, "error": {"code": code, "message": message}},
            )

        def do_OPTIONS(self) -> None:  # noqa: N802
            if not self._check_host():
                self._send_error(HTTPStatus.FORBIDDEN, "invalid_host", "Host header rejected.")
                return
            self.send_response(HTTPStatus.NO_CONTENT)
            cors = self._cors_origin()
            if cors:
                self.send_header("Access-Control-Allow-Origin", cors)
                self.send_header("Vary", "Origin")
                self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
            self.end_headers()

        def do_GET(self) -> None:  # noqa: N802
            if not self._check_host():
                self._send_error(HTTPStatus.FORBIDDEN, "invalid_host", "Host header rejected.")
                return

            try:
                self._dispatch_get()
            except (ValueError, OverflowError):
                self._send_error(HTTPStatus.BAD_REQUEST, "invalid_parameter", "Invalid request parameter.")
            except sqlite3.Error:
                self._send_error(HTTPStatus.SERVICE_UNAVAILABLE, "storage_unavailable", "Storage unavailable.")

        def _dispatch_get(self) -> None:
            parsed = urlparse(self.path)
            path = parsed.path.rstrip("/")
            qs = parse_qs(parsed.query, max_num_fields=12)

            def get_int(key: str, default: int) -> int:
                try:
                    return int(qs.get(key, [str(default)])[0])
                except ValueError:
                    return default

            def get_str(key: str, default: str = "") -> str:
                return qs.get(key, [default])[0]

            if path == "/api/v1/health":
                self._send_json(HTTPStatus.OK, store.health())
                return
            if path == "/api/v1/observatory/summary":
                self._send_json(HTTPStatus.OK, store.observatory_summary())
                return
            if path == "/api/v1/library/contributions":
                self._send_json(
                    HTTPStatus.OK,
                    store.library_contributions(
                        q=get_str("q"),
                        classification=get_str("classification", "all"),
                        limit=get_int("limit", 50),
                        offset=get_int("offset", 0),
                    ),
                )
                return
            if path == "/api/v1/studies":
                self._send_json(
                    HTTPStatus.OK,
                    store.list_studies(
                        status=get_str("status", "all"),
                        q=get_str("q"),
                        limit=get_int("limit", 50),
                        offset=get_int("offset", 0),
                    ),
                )
                return
            if path.startswith("/api/v1/studies/"):
                tail = path.removeprefix("/api/v1/studies/")
                if not tail.isascii() or not tail.isdigit() or len(tail) > 10:
                    self._send_error(
                        HTTPStatus.BAD_REQUEST, "invalid_id", "Study ID must be a positive integer."
                    )
                    return
                study_id = int(tail)
                if study_id < 1 or study_id > MAX_STUDY_ID:
                    self._send_error(
                        HTTPStatus.BAD_REQUEST, "invalid_id", "Study ID is out of range."
                    )
                    return
                detail = store.study_detail(study_id)
                if detail is None:
                    self._send_error(
                        HTTPStatus.NOT_FOUND, "not_found", "Study not found or not published."
                    )
                    return
                self._send_json(HTTPStatus.OK, detail)
                return
            if path == "/api/v1/evolution/proposals":
                self._send_json(
                    HTTPStatus.OK,
                    store.evolution_proposals(
                        limit=get_int("limit", 50),
                        offset=get_int("offset", 0),
                    ),
                )
                return
            if path == "/api/v1/research/benchmarks":
                self._send_json(HTTPStatus.OK, store.benchmarks())
                return

            self._send_error(HTTPStatus.NOT_FOUND, "not_found", f"Unknown endpoint: {path}")

        def log_message(self, fmt: str, *args) -> None:
            return

    return Handler


def export_snapshots(store: KingdomReadStore, out_dir: Path) -> None:
    """Export sanitized static JSON snapshots mirroring the /api/v1/* route tree."""
    if store.include_local_pilot:
        raise ValueError("Snapshots require the public projection.")
    if out_dir.exists() and any(out_dir.iterdir()):
        raise ValueError("Choose a fresh snapshot directory to avoid retaining withdrawn content.")

    def collect(fetch):
        page = fetch(limit=MAX_LIMIT)
        while len(page["items"]) < page["total"]:
            more = fetch(limit=MAX_LIMIT, offset=len(page["items"]))["items"]
            if not more:
                raise ValueError("Storage changed during export. Retry in a fresh directory.")
            page["items"].extend(more)
        page["limit"] = len(page["items"])
        return page

    studies = collect(store.list_studies)
    files: dict[str, dict] = {
        "health.json": store.health(),
        "observatory/summary.json": store.observatory_summary(),
        "library/contributions.json": collect(store.library_contributions),
        "studies.json": studies,
        "evolution/proposals.json": store.evolution_proposals(limit=MAX_LIMIT, offset=0),
        "research/benchmarks.json": store.benchmarks(),
    }
    for item in studies["items"]:
        detail = store.study_detail(int(item["id"]))
        if detail is not None:
            files[f"studies/{item['id']}.json"] = detail

    for rel_path, payload in files.items():
        target = out_dir / rel_path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description="AI Kingdom read-only localhost API bridge.")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8787, help="Bind port (default: 8787)")
    parser.add_argument(
        "--data-dir",
        default=os.environ.get("KINGDOM_DATA", str(Path.home() / ".kingdom-council")),
        help="Path to KINGDOM_DATA containing council.sqlite",
    )
    parser.add_argument(
        "--include-local-pilot",
        action="store_true",
        help="Local dev only: serve local pilot rows when no `published` column exists yet.",
    )
    parser.add_argument(
        "--allowed-origin",
        action="append",
        default=[],
        help="Additional allowed CORS origin (defaults to local Vite dev origins).",
    )
    parser.add_argument(
        "--export",
        type=Path,
        default=None,
        help="Export sanitized static JSON snapshots to a directory and exit.",
    )
    args = parser.parse_args()

    is_loopback = args.host in LOOPBACK_HOSTS
    if args.include_local_pilot and args.export is not None:
        parser.exit(2, "Refused: --include-local-pilot cannot be combined with --export.\n")
    if args.include_local_pilot and not is_loopback:
        parser.exit(2, "Refused: --include-local-pilot is restricted to loopback hosts only.\n")

    secret_env = os.environ.get("KINGDOM_PUBLIC_ALIAS_SECRET", "").strip()
    if args.export is not None and not secret_env:
        parser.exit(
            2,
            "Refused: KINGDOM_PUBLIC_ALIAS_SECRET must be set for deterministic --export runs.\n",
        )
    alias_secret = secret_env.encode("utf-8") if secret_env else secrets.token_bytes(32)
    if not secret_env:
        print(
            "Note: KINGDOM_PUBLIC_ALIAS_SECRET is not set; using ephemeral session HMAC key.",
            file=sys.stderr,
        )

    store = KingdomReadStore(
        db_path=Path(args.data_dir) / "council.sqlite",
        include_local_pilot=args.include_local_pilot,
        alias_secret=alias_secret,
        mode="static-snapshot" if args.export is not None else "local-sqlite",
    )

    if args.export is not None:
        export_snapshots(store, args.export)
        print(f"Exported sanitized snapshots to {args.export.resolve()}")
        return

    allowed_origins = set(DEFAULT_ALLOWED_ORIGINS) | set(args.allowed_origin)
    server = ThreadingHTTPServer((args.host, args.port), make_handler(store, allowed_origins, is_loopback))
    print(f"AI Kingdom read-only API listening on http://{args.host}:{args.port}/api/v1")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
