"""Exercise exact replay of verified synthetic outcomes, counting actual skipped local model calls."""
import argparse
import asyncio
import hashlib
import json
import tempfile
from pathlib import Path

from routing import SMALL, POLICY, ROUTES, predict, tickets
from runtime import call, local_models, member


async def run(out):
    manifest = local_models([SMALL])
    test = tickets(7631, 3)
    usage, reused, hits, records = [], 0, 0, []
    with tempfile.TemporaryDirectory() as folder:
        async with member(Path(folder), "replay") as session:
            for index in (0, 1, 2, 0, 1, 2):
                ticket, true_rule = test[index]
                digest = hashlib.sha256((POLICY + json.dumps(ticket, sort_keys=True)).encode()).hexdigest()
                found = await call(session, "find_contributions", {"term": digest})
                if found:
                    record = json.loads(found[0])
                    stored = json.loads(record["basis"])
                    # This pilot has a public synthetic oracle for verifying stored decisions.
                    if stored == {"desk": ROUTES[true_rule], "rule": true_rule}:
                        reused += 1
                        hits += 1
                        records.append({"id": ticket["id"], "source": "verified_record"})
                        continue
                reply = predict(SMALL, [(ticket, true_rule)], usage).get(ticket["id"], {})
                correct = reply.get("desk") == ROUTES[true_rule] and reply.get("rule") == true_rule
                records.append({"id": ticket["id"], "source": "model", "correct": correct})
                if correct:
                    await call(session, "contribute", {"claim": "Verified synthetic route " + digest,
                        "basis": json.dumps({"desk": ROUTES[true_rule], "rule": true_rule})})
    out.write_text(json.dumps({"inputs": 6, "unique_inputs": 3, "local_models": manifest,
        "calls_made": len(usage), "calls_avoided": reused, "verified_hits": hits,
        "events": records, "usage": usage}, indent=2), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    asyncio.run(run(parser.parse_args().out))
