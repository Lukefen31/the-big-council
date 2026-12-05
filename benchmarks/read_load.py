"""Measure throughput and resources of a bounded read-only workload on synthetic data."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import json
from http.server import ThreadingHTTPServer
import platform
import sqlite3
import statistics
import sys
import tempfile
import threading
import time
from pathlib import Path
from urllib.request import build_opener, ProxyHandler

import psutil

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from kingdom_api import KingdomReadStore, make_handler

OPENER = build_opener(ProxyHandler({}))


def main(out):
    process = psutil.Process()
    with tempfile.TemporaryDirectory() as folder:
        dbpath = Path(folder) / "council.sqlite"
        with closing(sqlite3.connect(dbpath)) as db:
            db.execute("CREATE TABLE notes (id INTEGER PRIMARY KEY, alias TEXT, claim TEXT, basis TEXT, published INTEGER)")
            db.commit()
            empty_size = dbpath.stat().st_size
            rows = [(i, f"fixture-{i % 5}", f"synthetic note {i}", "generated workload", int(i % 2 == 0))
                    for i in range(1, 1001)]
            db.executemany("INSERT INTO notes VALUES(?,?,?,?,?)", rows)
            db.commit()
        store = KingdomReadStore(dbpath, False, b"example-benchmark-key")
        server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(store, set(), True))
        worker = threading.Thread(target=server.serve_forever)
        worker.start()
        workloads = []
        try:
            url = f"http://127.0.0.1:{server.server_port}/api/v1/library/contributions?limit=10"
            def get(_):
                start = time.perf_counter()
                with OPENER.open(url, timeout=10) as r:
                    body = json.load(r)
                    if body["total"] != 500 or len(body["items"]) != 10:
                        raise ValueError("Unexpected projection")
                    return 1000*(time.perf_counter()-start), process.memory_info().rss
            for concurrency in (1, 4):
                get(0)
                cpu = time.process_time()
                start = time.perf_counter()
                with ThreadPoolExecutor(max_workers=concurrency) as executor:
                    measurements = list(executor.map(get, range(80)))
                elapsed = time.perf_counter()-start
                values = sorted(x[0] for x in measurements)
                workloads.append({"clients": concurrency, "requests": len(values),
                    "elapsed_seconds": elapsed, "requests_per_second": len(values)/elapsed,
                    "p50_ms": statistics.median(values), "p95_ms": values[75],
                    "client_plus_server_cpu_seconds": time.process_time()-cpu,
                    "sampled_peak_client_plus_server_rss_bytes": max(x[1] for x in measurements)})
        finally:
            server.shutdown()
            server.server_close()
            worker.join()
        result = {"python": platform.python_version(), "sqlite": sqlite3.sqlite_version,
            "platform": platform.system(), "psutil_version": psutil.__version__, "rows": 1000,
            "sqlite_growth_bytes": dbpath.stat().st_size-empty_size, "workloads": workloads}
    out.write_text(json.dumps(result, indent=2), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    main(parser.parse_args().out)
