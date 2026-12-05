"""Score four conditions on synthetic dispatch tickets, with a disjoint training split."""
import argparse
import asyncio
import json
import random
import statistics
import tempfile
import time
from pathlib import Path

from runtime import call, local_models, member, ollama

SMALL = "qwen2:1.5b"
LARGE = "qwen2.5:7b"
POLICY = """Select exactly one desk. Take the first applicable rule:
A: Any ticket with both damaged packaging and fluid goes to QUARANTINE.
B: A cold-chain parcel that waited MORE than 4 hours goes to COLD.
C: A premium request with a deadline of 2 days OR LESS goes to EXPRESS.
D: Other tickets go to GENERAL. Include the matching rule letter."""
ROUTES = {"A": "QUARANTINE", "B": "COLD", "C": "EXPRESS", "D": "GENERAL"}
BATCH = 5
SCHEMA = {"type": "object", "properties": {"answers": {"type": "array", "items": {
    "type": "object", "properties": {
        "id": {"type": "integer"}, "rule": {"type": "string", "enum": list(ROUTES)},
        "desk": {"type": "string", "enum": list(ROUTES.values())},
        "confidence": {"type": "number", "minimum": 0, "maximum": 1}},
    "required": ["id", "rule", "desk", "confidence"]}}}, "required": ["answers"]}


def tickets(seed, size):
    options = [(d, f, c, h, p, t) for d in (False, True) for f in (False, True)
               for c in (False, True) for h in (3, 4, 5, 6)
               for p in (False, True) for t in (1, 2, 3, 4)]
    random.Random(seed).shuffle(options)
    cases = []
    for i, (damage, fluid, chilled, hours, premium, days) in enumerate(options[:size], 1):
        rule = ("A" if damage and fluid else "B" if chilled and hours > 4 else
                "C" if premium and days <= 2 else "D")
        cases.append(({"id": i, "damaged_packaging": damage, "fluid": fluid,
                       "cold_chain": chilled, "wait_hours": hours,
                       "premium": premium, "deadline_days": days}, rule))
    return cases


def predict(model, cases, usage, extra=""):
    prompt = (POLICY + "\n" + extra + "\nReturn answers for these tickets with ID, rule, desk "
              "and your probability the pair is correct. Tickets: " + json.dumps([t for t, _ in cases]))
    start = time.perf_counter()
    res = ollama("generate", {"model": model, "prompt": prompt, "stream": False, "format": SCHEMA,
                 "options": {"seed": 37, "temperature": 0, "num_ctx": 4096, "num_predict": 500}})
    usage.append({"model": model, "elapsed_s": round(time.perf_counter()-start, 3),
                  "input_tokens": res.get("prompt_eval_count"), "output_tokens": res.get("eval_count")})
    try:
        replies = json.loads(res["response"])["answers"]
    except (ValueError, KeyError, TypeError):
        return {}
    output = {}
    seen = set()
    for r in replies:
        if not isinstance(r, dict):
            continue
        key = r.get("id")
        if type(key) is not int:
            continue
        if key in seen:
            output.pop(key, None)
        elif (r.get("desk") in ROUTES.values() and r.get("rule") in ROUTES
              and isinstance(r.get("confidence"), (int, float)) and 0 <= r["confidence"] <= 1):
            output[key] = r
        seen.add(key)
    return output


def scored(cases, predictions):
    rows = []
    for ticket, rule in cases:
        r = predictions.get(ticket["id"], {})
        correct = r.get("rule") == rule and r.get("desk") == ROUTES[rule]
        confidence = r.get("confidence")
        rows.append({"id": ticket["id"], "expected": rule, "prediction": r,
                     "correct": correct, "brier": None if confidence is None else (confidence - correct)**2})
    return rows


async def run(out, size):
    names = local_models([SMALL, LARGE])
    version = ollama("version")["version"]
    cases = tickets(20261205, size + BATCH)
    training, test = cases[:BATCH], cases[BATCH:]
    training_usage = []
    train_rows = scored(training, predict(SMALL, training, training_usage))
    lessons = ("First applicable rule wins. Boundary observations on disjoint training cases: "
               + json.dumps([{"ticket": t, "correct_desk": ROUTES[r], "correct_clause": r,
                              "previously_correct": row["correct"]}
                             for (t, r), row in zip(training, train_rows)]))
    report = {"fixture_seed": 20261205, "ollama_version": version, "models": names, "sample_size": size,
              "training_rows": train_rows, "training_usage": training_usage, "conditions": {}}
    with tempfile.TemporaryDirectory() as temp:
        async with member(Path(temp), "bench") as session:
            await call(session, "contribute", {"claim": "Routing boundary outcomes", "basis": lessons})
            start = time.perf_counter()
            retrieved = await call(session, "find_contributions", {"term": "Routing boundary outcomes"})
            if not any(lessons in json.loads(x)["basis"] for x in retrieved):
                raise RuntimeError("Training outcome retrieval failed")
            report["retrieval"] = {"target_count": 1, "hit_at_1": lessons == json.loads(retrieved[0])["basis"],
                "elapsed_ms": round(1000*(time.perf_counter()-start), 3),
                "bytes_in_ephemeral_store": sum(f.stat().st_size for f in Path(temp).rglob("*.sqlite"))}
            context = json.loads(retrieved[0])["basis"]
    for condition in ("small", "large", "council", "council_memory"):
        usage, rows = [], []
        for batch in range(0, size, BATCH):
            block = test[batch:batch+BATCH]
            memory = context if condition == "council_memory" else ""
            if condition in ("small", "large"):
                result = predict(SMALL if condition == "small" else LARGE, block, usage)
            else:
                first = predict(SMALL, block, usage, memory)
                second = predict(LARGE, block, usage, memory)
                advice = json.dumps([first, second])
                result = predict(LARGE, block, usage, memory + "\nRecheck both independent answers: " + advice)
            rows.extend(scored(block, result))
        loss = [r["brier"] for r in rows if r["brier"] is not None]
        report["conditions"][condition] = {"correct": sum(r["correct"] for r in rows),
            "scored_confidences": len(loss), "mean_brier": statistics.mean(loss) if loss else None,
            "elapsed_s": round(sum(u["elapsed_s"] for u in usage), 3),
            "input_tokens": sum(u["input_tokens"] for u in usage), "output_tokens": sum(u["output_tokens"] for u in usage),
            "usage": usage, "rows": rows, "external_api_cost": 0, "electricity_cost": None}
        out.write_text(json.dumps(report, indent=2), encoding="utf-8")
        print(condition, report["conditions"][condition]["correct"], "/", size, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--size", type=int, default=30, choices=range(1, 129), metavar="1..128")
    args = parser.parse_args()
    asyncio.run(run(args.out, args.size))
