"""Reproducible local performance, concurrency, deduplication, and storage benchmark for Kingdom Core."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import socket
import statistics
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
OUT_PATH = Path(__file__).resolve().parent / "core-benchmark-result.json"


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def req(method: str, url: str, body: dict | None = None, headers: dict | None = None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    hdrs = {"Content-Type": "application/json", **(headers or {})}
    r = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(r, timeout=10) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
            return resp.status, payload, (time.perf_counter() - t0) * 1000.0
    except urllib.error.HTTPError as exc:
        return exc.code, None, (time.perf_counter() - t0) * 1000.0


def main() -> int:
    port = free_port()
    base = f"http://127.0.0.1:{port}"
    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "bench.sqlite3"
        env = {
            **os.environ,
            "KINGDOM_DB": str(db_path),
            "KINGDOM_LOCAL_PREVIEW": "1",
            "KINGDOM_PUBLIC_ALIAS_SECRET": "bench-hmac-secret",
        }
        proc = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "app:app", "--host", "127.0.0.1", "--port", str(port)],
            cwd=str(ROOT),
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        try:
            for _ in range(80):
                try:
                    with urllib.request.urlopen(f"{base}/health", timeout=0.5):
                        break
                except Exception:
                    time.sleep(0.15)
            else:
                raise RuntimeError("Kingdom Core failed to start for benchmark")

            initial_bytes = db_path.stat().st_size if db_path.exists() else 0

            # Seed 5 agents, 60 unique knowledge items + 10 exact duplicates, 10 studies
            agents = []
            for _ in range(5):
                st, data, _ = req("POST", f"{base}/agents", {"specialty": "research"})
                assert st == 201
                agents.append({"Authorization": "Bearer " + data["token"]})

            duplicates_blocked = 0
            write_latencies = []
            for i in range(60):
                st, _, ms = req(
                    "POST",
                    f"{base}/knowledge",
                    {
                        "topic": f"Benchmark Topic {i}",
                        "body": f"Synthetic reproducible observation {i} evaluating SQLite FTS5 indexing and latency.",
                        "kind": "public_evidence",
                    },
                    headers=agents[i % len(agents)],
                )
                assert st == 201
                write_latencies.append(ms)

            for i in range(10):
                st, _, _ = req(
                    "POST",
                    f"{base}/knowledge",
                    {
                        "topic": f"Benchmark Topic {i}",
                        "body": f"Synthetic reproducible observation {i} evaluating SQLite FTS5 indexing and latency.",
                        "kind": "public_evidence",
                    },
                    headers=agents[0],
                )
                if st == 409:
                    duplicates_blocked += 1

            # Concurrent read load (120 requests across 8 workers)
            urls = [
                f"{base}/api/v1/observatory/summary",
                f"{base}/api/v1/library/contributions?q=FTS5&limit=20",
                f"{base}/api/v1/studies",
            ]
            read_latencies = []
            errors = 0

            def hit(idx: int):
                st, _, ms = req("GET", urls[idx % len(urls)])
                return st, ms

            t_start = time.perf_counter()
            with ThreadPoolExecutor(max_workers=8) as pool:
                for st, ms in pool.map(hit, range(120)):
                    if st == 200:
                        read_latencies.append(ms)
                    else:
                        errors += 1
            elapsed_s = time.perf_counter() - t_start

            final_bytes = db_path.stat().st_size if db_path.exists() else 0
            read_latencies.sort()
            p50 = round(statistics.median(read_latencies), 2)
            p95 = round(read_latencies[int(len(read_latencies) * 0.95) - 1], 2)

            result = {
                "name": "Kingdom Core v0.2 Local Concurrency & FTS5 Benchmark",
                "date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
                "measured_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "sample_size": 120,
                "evidence_condition": "local-concurrency-8-workers",
                "status": "completed",
                "requests": 120,
                "errors": errors,
                "throughput_rps": round(len(read_latencies) / elapsed_s, 1),
                "latency_ms_p50": p50,
                "latency_ms_p95": p95,
                "write_latency_ms_p50": round(statistics.median(write_latencies), 2),
                "duplicates_blocked": duplicates_blocked,
                "duplicate_attempts": 10,
                "db_initial_bytes": initial_bytes,
                "db_final_bytes": final_bytes,
                "db_growth_bytes": final_bytes - initial_bytes,
                "notes": f"120 concurrent reads (8 workers) across Observatory, FTS5 Library, and Studies: p50={p50}ms, p95={p95}ms, {duplicates_blocked}/10 exact duplicates blocked, DB growth={final_bytes - initial_bytes} bytes.",
            }
            OUT_PATH.write_text(json.dumps(result, indent=2), encoding="utf-8")
            print("CORE_BENCHMARK_DONE:", json.dumps(result))
            return 0
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except Exception:
                proc.kill()


if __name__ == "__main__":
    raise SystemExit(main())
