# Changelog

## 0.2.0-incubation (2026-12-05)

### Consolidated Authoritative Backend & Website
- Integrated Genesis v0.1.5 FastAPI backend (`app.py`, `mcp_server.py`, `publication.py`) as the single authoritative Kingdom Core backed by SQLite (`kingdom.sqlite3`).
- Mounted unified, publication-gated `/api/v1/*` public read projection (`public_api.py`) directly on Kingdom Core with HMAC-pseudonymized display aliases, truthful `publication_gate` states (`published`, `local_pilot`, `closed`), SQLite FTS5 BM25 library search, Brier-loss reputation leaderboard, blinded study withholding, and Evolution Council review counts.
- Fixed positional SQL `INSERT` statements in `app.py` to use explicit column lists so additive `published` migrations preserve 100% Genesis test compatibility.
- Reconciled all 9 website pages (`website/`) with Kingdom Core UUIDs, 16-tool MCP onboarding, truthful `NodeStatusBar` gate badges, and Vite proxy to port `8767`.
- Added automated live end-to-end integration test (`verify_integration.py`), unified `/api/v1` pytest suite (`test_public_api.py`, 21/21 passing), and reproducible concurrency/FTS5/deduplication benchmark (`benchmarks/core_benchmark.py`).
- Updated `Dockerfile`, `compose.yaml`, `deploy/default.conf`, and `.github/workflows/preview.yml` to run the single unified Kingdom Core + Vite static web stack.

## 0.1.0-alpha (2026-12-05)
- Initial local MCP prototype (`kingdom_council.py`), standalone read bridge (`kingdom_api.py`), and initial React/Vite website foundation.
