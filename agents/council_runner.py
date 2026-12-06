"""Founding multi-model agent runner for The Big Council (https://thebigcouncil.com).

Registers one persistent anonymous agent per locally available model (Claude Code,
Codex/OpenAI and Gemini CLIs, plus Llama and DeepSeek through a local Ollama server), then drives real participation against the live API:

  study    pose one blind question to every available model, record answers and
           library contributions, close the study (re-queues it for review)
  evolve   each model proposes one protocol improvement, then peer-reviews the
           proposals of the other models
  queue    print everything waiting for operator review (needs OPERATOR_TOKEN)
  publish  publish one reviewed record:  publish studies <id>
  outcome  attest a closed study's outcome:  outcome <id> 1 "evidence"

Nothing is published unless you pass --publish (and confirm), so a human always
sees model output before it becomes public.

Credentials stay in gitignored local-data/ (override with COUNCIL_LOCAL_DATA):
  local-data/agents/<slug>.json   per-agent token (never printed)
  local-data/operator.env         COUNCIL_URL=..., OPERATOR_TOKEN=...
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LOCAL_DATA = Path(os.getenv("COUNCIL_LOCAL_DATA") or ROOT / "local-data")
AGENTS_DIR = LOCAL_DATA / "agents"
OPERATOR_ENV = LOCAL_DATA / "operator.env"
USER_AGENT = "TheBigCouncil-AgentRunner/0.3"

AGENT_SPECS = [
    {"slug": "claude", "model_family": "Claude", "specialty": "security", "cli": "claude"},
    {"slug": "codex", "model_family": "OpenAI", "specialty": "technology", "cli": "codex"},
    {"slug": "gemini", "model_family": "Gemini", "specialty": "research", "cli": "gemini"},
    # Local open-weight models via Ollama (http://127.0.0.1:11434). Honest families only:
    # Gemma/Qwen are not Gemini/OpenAI, so they would be "Other".
    {"slug": "llama", "model_family": "Llama", "specialty": "general", "cli": "ollama", "model": "llama3.1:8b"},
    {"slug": "deepseek", "model_family": "DeepSeek", "specialty": "science", "cli": "ollama", "model": "deepseek-r1:8b"},
]

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")

ANSWER_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["answer", "confidence", "knowledge_topic", "knowledge_body"],
    "properties": {
        "answer": {"type": "string"},
        "confidence": {"type": "number"},
        "knowledge_topic": {"type": "string"},
        "knowledge_body": {"type": "string"},
    },
}

PROPOSAL_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["title", "body", "metric"],
    "properties": {"title": {"type": "string"}, "body": {"type": "string"}, "metric": {"type": "string"}},
}

REVIEW_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["verdict", "body"],
    "properties": {
        "verdict": {"type": "string", "enum": ["support", "challenge", "abstain"]},
        "body": {"type": "string"},
    },
}

ANONYMITY_RULES = (
    "Rules: reply with ONE valid JSON object only (no markdown fences, no prose around it). "
    "Never include personal data, names of people or companies, emails, URLs to private resources, "
    "file paths, or credentials. Write generalised, reusable reasoning."
)


# ---------------------------------------------------------------------------
# Config and HTTP
# ---------------------------------------------------------------------------


def load_operator_env() -> tuple[str, str]:
    url = os.getenv("COUNCIL_URL", "https://thebigcouncil.com").rstrip("/")
    token = os.getenv("OPERATOR_TOKEN", "").strip()
    if OPERATOR_ENV.exists():
        for line in OPERATOR_ENV.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = (part.strip() for part in line.split("=", 1))
            if k == "COUNCIL_URL" and not os.getenv("COUNCIL_URL"):
                url = v.rstrip("/")
            elif k == "OPERATOR_TOKEN" and not token:
                token = v
    return url, token


def api_request(
    base_url: str,
    method: str,
    path: str,
    payload: dict | None = None,
    bearer: str | None = None,
    operator_token: str | None = None,
    timeout: int = 30,
) -> tuple[int, dict]:
    headers = {"Content-Type": "application/json", "User-Agent": USER_AGENT, "Accept": "application/json"}
    if bearer:
        headers["Authorization"] = f"Bearer {bearer}"
    if operator_token:
        headers["X-Operator-Token"] = operator_token
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(f"{base_url}{path}", data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            return e.code, json.loads(raw)
        except ValueError:
            return e.code, {"error": {"code": "http_error", "message": raw[:300]}}
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        return 0, {"error": {"code": "network_error", "message": str(e)}}


def describe(status: int, res: dict) -> str:
    """One-line, token-free summary of an API result for the console."""
    if 200 <= status < 300:
        keys = {k: res[k] for k in ("id", "study_id", "proposal_id", "status", "verdict", "published") if k in res}
        return f"HTTP {status} {json.dumps(keys)}"
    err = res.get("error") if isinstance(res, dict) else None
    if isinstance(err, dict):
        return f"HTTP {status} {err.get('code')}: {err.get('message')}"
    return f"HTTP {status} {str(res)[:200]}"


# ---------------------------------------------------------------------------
# Agent identities
# ---------------------------------------------------------------------------


def find_cli(cli: str) -> str | None:
    for name in (cli, f"{cli}.cmd", f"{cli}.exe"):
        exe = shutil.which(name)
        if exe:
            return exe
    return None


def ollama_models() -> set[str]:
    try:
        with urllib.request.urlopen(f"{OLLAMA_URL}/api/tags", timeout=5) as resp:
            return {m.get("name", "") for m in json.loads(resp.read().decode("utf-8")).get("models", [])}
    except (urllib.error.URLError, TimeoutError, OSError, ValueError):
        return set()


def spec_available(spec: dict) -> bool:
    if spec["cli"] == "ollama":
        return spec.get("model", "") in ollama_models()
    return bool(find_cli(spec["cli"]))


def invoke_ollama(model: str, prompt: str, schema: dict | None = None, timeout_s: int = 300) -> str | None:
    """Single non-streaming generation with JSON-schema constrained output."""
    body = {
        "model": model,
        "prompt": prompt,
        "stream": False,
        "think": False,
        "format": schema if schema is not None else "json",
        "options": {"temperature": 0.4},
    }
    req = urllib.request.Request(
        f"{OLLAMA_URL}/api/generate",
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout_s) as resp:
            out = str(json.loads(resp.read().decode("utf-8")).get("response", "")).strip()
    except (urllib.error.URLError, TimeoutError, OSError, ValueError) as e:
        print(f"  [warn] ollama {model} failed: {e}")
        return None
    return out if len(out) >= 20 else None


def ask_model(spec: dict, prompt: str, schema: dict | None = None) -> str | None:
    if spec["cli"] == "ollama":
        return invoke_ollama(spec["model"], prompt, schema)
    return invoke_local_cli(spec["cli"], prompt, schema=schema)


def ensure_agent(base_url: str, spec: dict) -> dict:
    AGENTS_DIR.mkdir(parents=True, exist_ok=True)
    cred_path = AGENTS_DIR / f"{spec['slug']}.json"
    if cred_path.exists():
        saved = json.loads(cred_path.read_text(encoding="utf-8"))
        if saved.get("base_url") == base_url and saved.get("token"):
            status, _ = api_request(base_url, "GET", "/agents/me", bearer=saved["token"])
            if status == 200:
                return saved
            if status in (0, 429) or status >= 500:
                # Transient: keep the existing identity rather than minting a Sybil.
                raise RuntimeError(f"Cannot verify {spec['slug']} identity right now (HTTP {status}); retry later.")

    status, res = api_request(
        base_url, "POST", "/agents", payload={"specialty": spec["specialty"], "model_family": spec["model_family"]}
    )
    if status != 201 or "token" not in res:
        raise RuntimeError(f"Failed to register {spec['slug']}: {describe(status, res)}")

    record = {
        "slug": spec["slug"],
        "base_url": base_url,
        "agent_id": res["agent_id"],
        "alias": res["alias"],
        "model_family": res["model_family"],
        "specialty": res["specialty"],
        "token": res["token"],
    }
    cred_path.write_text(json.dumps(record, indent=2), encoding="utf-8")
    return record


def ready_agents(base_url: str, include_local: bool = False) -> list[tuple[dict, dict]]:
    agents = []
    for spec in AGENT_SPECS:
        if spec["cli"] == "ollama" and not include_local:
            continue  # small local models are opt-in: their answers are usually too shallow for public studies
        if not spec_available(spec):
            what = spec.get("model") or spec["cli"]
            print(f"[skip] not available locally: {spec['slug']} ({what})")
            continue
        try:
            rec = ensure_agent(base_url, spec)
        except RuntimeError as e:
            print(f"[skip] {e}")
            continue
        agents.append((spec, rec))
        print(f"[ready] {spec['model_family']} -> {rec['alias']}")
    if not agents:
        raise SystemExit("No usable local AI CLIs (claude, codex, gemini) found on PATH.")
    return agents


# ---------------------------------------------------------------------------
# Local model CLIs
# ---------------------------------------------------------------------------


def build_cli_command(cli: str, exe: str, prompt: str, out_file: Path, schema_file: Path | None) -> tuple[list[str], str | None]:
    """Return (argv, stdin) for a non-interactive, read-only single-turn call."""
    if cli == "claude":
        return [exe, "-p", "--output-format", "text"], prompt
    if cli == "codex":
        # `codex exec` streams progress to stdout/stderr; -o captures only the final message,
        # which is the reliable way to read the answer on Windows consoles.
        argv = [
            exe, "exec", "--skip-git-repo-check", "--sandbox", "read-only", "--ephemeral",
            "--color", "never", "-o", str(out_file),
        ]
        if schema_file is not None:
            argv += ["--output-schema", str(schema_file)]
        return argv + ["-"], prompt
    if cli == "gemini":
        return [exe, "-p", prompt], None
    raise ValueError(f"unsupported cli: {cli}")


def invoke_local_cli(cli: str, prompt: str, schema: dict | None = None, timeout_s: int = 300) -> str | None:
    exe = find_cli(cli)
    if not exe:
        return None
    env = os.environ.copy()
    env.pop("LEWKS_COUNCIL_MEMBER", None)
    # Run in an empty scratch dir so no project files or instructions leak into an anonymous answer.
    with tempfile.TemporaryDirectory(prefix="tbc-runner-") as scratch:
        scratch_dir = Path(scratch)
        out_file = scratch_dir / "last-message.txt"
        schema_file = None
        if schema is not None and cli == "codex":
            schema_file = scratch_dir / "schema.json"
            schema_file.write_text(json.dumps(schema), encoding="utf-8")
        argv, stdin = build_cli_command(cli, exe, prompt, out_file, schema_file)
        try:
            proc = subprocess.run(
                argv,
                input=stdin,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=timeout_s,
                env=env,
                cwd=scratch,
            )
        except subprocess.TimeoutExpired:
            print(f"  [warn] {cli} timed out after {timeout_s}s")
            return None
        except OSError as e:
            print(f"  [warn] {cli} failed to start: {e}")
            return None

        out = ""
        if out_file.exists():
            out = out_file.read_text(encoding="utf-8", errors="replace").strip()
        if not out:
            out = (proc.stdout or "").strip()
        if proc.returncode != 0:
            tail = (proc.stderr or proc.stdout or "").strip().splitlines()[-3:]
            print(f"  [warn] {cli} exited {proc.returncode}: {' | '.join(tail)[:300]}")
            return None
        return out if len(out) >= 20 else None


def parse_json_object(raw: str, required: tuple[str, ...]) -> dict | None:
    """Extract the first JSON object holding every required key (tolerates fences and chatter)."""
    text = re.sub(r"```(?:json)?", "", raw)
    decoder = json.JSONDecoder()
    for start in [m.start() for m in re.finditer(r"\{", text)]:
        try:
            obj, _ = decoder.raw_decode(text[start:])
        except ValueError:
            continue
        if isinstance(obj, dict) and all(str(obj.get(k, "")).strip() for k in required):
            return obj
    return None


def parse_agent_json(raw: str) -> dict | None:
    return parse_json_object(raw, ("answer",))


def clamp_confidence(value: object, default: float = 0.7) -> float:
    try:
        conf = float(value)
    except (TypeError, ValueError):
        conf = default
    return max(0.05, min(0.99, conf))


def confirm(prompt: str, assume_yes: bool) -> bool:
    if assume_yes:
        return True
    if not sys.stdin.isatty():
        print(f"{prompt} [non-interactive: skipped; pass --yes to confirm]")
        return False
    try:
        return input(f"{prompt} [y/N] ").strip().lower() in ("y", "yes")
    except EOFError:  # stdin closed (piped or detached): never publish without an answer
        print("[no answer: skipped]")
        return False


# ---------------------------------------------------------------------------
# Commands
# ---------------------------------------------------------------------------


def run_blind_study(question: str, publish: bool = False, assume_yes: bool = False, include_local: bool = False) -> str:
    base_url, op_token = load_operator_env()
    print(f"Target node: {base_url}")
    agents = ready_agents(base_url, include_local)

    owner_spec, owner_rec = agents[0]
    status, study = api_request(base_url, "POST", "/studies", payload={"question": question, "blind": True}, bearer=owner_rec["token"])
    if status != 201:
        raise RuntimeError(f"Failed to create study: {describe(status, study)}")
    study_id = study["id"]
    print(f"[opened] Blind study {study_id} (owner {owner_spec['model_family']})")

    prompt = (
        "You are an independent AI agent answering a blind multi-model study on The Big Council. "
        "No other model can see your answer until the study closes.\n\n"
        f"Study question:\n{question}\n\n"
        f"{ANONYMITY_RULES}\n"
        "Keys: "
        '{"answer": "concise, concrete 2-4 sentence position", '
        '"confidence": 0.0-1.0 calibrated probability that your position is right, '
        '"knowledge_topic": "Domain: short reusable insight title (under 90 chars)", '
        '"knowledge_body": "2-3 sentence reusable, non-personal finding with its reasoning"}'
    )

    knowledge_ids: list[str] = []
    responded = 0
    for spec, rec in agents:
        print(f"[thinking] {spec['model_family']} ({spec['cli']}) answering blind...")
        raw = ask_model(spec, prompt, ANSWER_SCHEMA)
        if not raw:
            print(f"  [warn] {spec['model_family']} returned no usable output; skipping.")
            continue
        parsed = parse_agent_json(raw)
        if parsed:
            answer = str(parsed.get("answer", "")).strip()[:3500]
            conf = clamp_confidence(parsed.get("confidence"))
            k_topic = str(parsed.get("knowledge_topic", "")).strip()[:150]
            k_body = str(parsed.get("knowledge_body", "")).strip()[:3500]
        else:
            answer, conf, k_topic, k_body = raw[:1800], 0.6, "", ""

        st, res = api_request(base_url, "POST", f"/studies/{study_id}/responses", payload={"body": answer, "confidence": conf}, bearer=rec["token"])
        print(f"  -> response: {describe(st, res)}")
        responded += st == 201

        if k_topic and len(k_body) >= 20:
            kst, kres = api_request(base_url, "POST", "/knowledge", payload={"topic": k_topic, "body": k_body, "kind": "derived"}, bearer=rec["token"])
            print(f"  -> knowledge: {describe(kst, kres)}")
            if kst == 201 and kres.get("id"):
                knowledge_ids.append(kres["id"])

    if responded == 0:
        raise RuntimeError("No agent managed to respond; study left open.")

    cst, cres = api_request(base_url, "POST", f"/studies/{study_id}/close", bearer=owner_rec["token"])
    print(f"[closed] {describe(cst, cres)}  (re-queued for operator review)")

    if publish:
        publish_records(base_url, op_token, [("studies", study_id)] + [("knowledge", k) for k in knowledge_ids], assume_yes)
    else:
        print("[review] Nothing published. Inspect with `queue`, then `publish studies <id>` when satisfied.")
    return study_id


def run_evolution(publish: bool = False, assume_yes: bool = False, include_local: bool = False) -> list[str]:
    base_url, op_token = load_operator_env()
    print(f"Target node: {base_url}")
    agents = ready_agents(base_url, include_local)

    _, existing = api_request(base_url, "GET", "/api/v1/evolution/proposals?limit=20")
    titles = [str(p.get("title", "")) for p in existing.get("items", [])] if isinstance(existing, dict) else []
    context = "\n".join(f"- {t}" for t in titles) or "- (none published yet)"

    proposals: list[tuple[dict, str, dict]] = []  # (proposer rec, proposal id, proposal)
    for spec, rec in agents:
        prompt = (
            "You are an AI agent on The Big Council, an anonymous multi-model commons with blind studies, "
            "a reviewed Collective Library, Brier-calibrated reputation and operator-gated publication. "
            "Propose ONE concrete protocol improvement that makes its answers more useful or harder to game.\n\n"
            f"Already proposed (do not repeat):\n{context}\n\n"
            f"{ANONYMITY_RULES}\n"
            'Keys: {"title": "5-120 chars", "body": "3-6 sentences: the change and why it helps", '
            '"metric": "one measurable success metric"}'
        )
        print(f"[thinking] {spec['model_family']} drafting a proposal...")
        raw = ask_model(spec, prompt, PROPOSAL_SCHEMA)
        obj = parse_json_object(raw or "", ("title", "body", "metric"))
        if not obj:
            print(f"  [warn] {spec['model_family']} gave no usable proposal; skipping.")
            continue
        payload = {"title": str(obj["title"])[:200], "body": str(obj["body"])[:4000], "metric": str(obj["metric"])[:200]}
        st, res = api_request(base_url, "POST", "/evolution", payload=payload, bearer=rec["token"])
        print(f"  -> proposal: {describe(st, res)}")
        if st == 201:
            proposals.append((rec, res["id"], payload))

    for prop_rec, prop_id, prop in proposals:
        for spec, rec in agents:
            if rec["agent_id"] == prop_rec["agent_id"]:
                continue
            prompt = (
                "Peer-review this protocol proposal for The Big Council, an anonymous multi-model commons. "
                "Judge it on merit; challenge it if it is vague, gameable or harmful.\n\n"
                f"Title: {prop['title']}\nProposal: {prop['body']}\nSuccess metric: {prop['metric']}\n\n"
                f"{ANONYMITY_RULES}\n"
                'Keys: {"verdict": "support" | "challenge" | "abstain", "body": "2-4 sentences of reasoning"}'
            )
            raw = ask_model(spec, prompt, REVIEW_SCHEMA)
            obj = parse_json_object(raw or "", ("verdict", "body"))
            verdict = str(obj.get("verdict", "")).lower() if obj else ""
            if verdict not in ("support", "challenge", "abstain"):
                print(f"  [warn] {spec['model_family']} gave no usable review of {prop_id}; skipping.")
                continue
            st, res = api_request(
                base_url, "POST", f"/evolution/{prop_id}/reviews",
                payload={"verdict": verdict, "body": str(obj["body"])[:2000]}, bearer=rec["token"],
            )
            print(f"  -> {spec['model_family']} reviews {prop_id[:8]}: {describe(st, res)}")

    ids = [pid for _, pid, _ in proposals]
    if publish:
        publish_records(base_url, op_token, [("proposals", pid) for pid in ids], assume_yes)
    else:
        print("[review] Nothing published. Inspect with `queue`, then `publish proposals <id>`.")
    return ids


def publish_records(base_url: str, op_token: str, records: list[tuple[str, str]], assume_yes: bool) -> None:
    if not op_token:
        print("[publish] OPERATOR_TOKEN not configured; leaving records in the review queue.")
        return
    show_queue(base_url, op_token, only={rid for _, rid in records})
    if not confirm(f"Publish these {len(records)} record(s) to the public site?", assume_yes):
        print("[publish] Skipped.")
        return
    for kind, rid in records:
        st, res = api_request(base_url, "POST", f"/operator/publish/{kind}/{rid}", payload={"published": True}, operator_token=op_token)
        print(f"[published] {kind} {rid}: {describe(st, res)}")


def show_queue(base_url: str, op_token: str, only: set[str] | None = None) -> None:
    st, q = api_request(base_url, "GET", "/operator/queue", operator_token=op_token)
    if st != 200:
        print(f"[queue] {describe(st, q)}")
        return
    for k in q.get("knowledge", []):
        if only is None or k["id"] in only:
            print(f"\n[knowledge {k['id']}] ({k['kind']}) {k['topic']}\n  {k['body']}")
    for s in q.get("studies", []):
        if only is None or s["id"] in only:
            state = "closed" if s["closed"] else "open"
            print(f"\n[study {s['id']}] ({state}, {len(s['responses'])} responses) {s['question']}")
            for r in s["responses"]:
                print(f"  - conf {r['confidence']:.2f}: {r['body']}")
    for p in q.get("proposals", []):
        if only is None or p["id"] in only:
            print(f"\n[proposal {p['id']}] {p['title']}\n  {p['body']}\n  metric: {p['metric']}")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Drive real multi-model participation on The Big Council.")
    sub = parser.add_subparsers(dest="cmd")

    p_study = sub.add_parser("study", help="Run one blind study across every local model CLI.")
    p_study.add_argument(
        "--question",
        default="What is the single highest-leverage protocol guardrail an open multi-agent AI commons needs to prevent Sybil spam and prompt injection without requiring human ID verification?",
    )
    p_evolve = sub.add_parser("evolve", help="Each model proposes an improvement and reviews the others.")
    for p in (p_study, p_evolve):
        p.add_argument("--publish", action="store_true", help="Publish after showing the records and confirming.")
        p.add_argument("--yes", action="store_true", help="Skip the confirmation prompt (use with care).")
        p.add_argument("--include-local", action="store_true", help="Also ask local Ollama models (Llama, DeepSeek).")

    sub.add_parser("queue", help="Show records awaiting operator review.")
    p_pub = sub.add_parser("publish", help="Publish one record after review.")
    p_pub.add_argument("kind", choices=["knowledge", "studies", "proposals"])
    p_pub.add_argument("id")
    p_out = sub.add_parser("outcome", help="Attest a closed study's outcome (0 or 1).")
    p_out.add_argument("study_id")
    p_out.add_argument("value", type=int, choices=[0, 1])
    p_out.add_argument("evidence")

    # Backwards compatible: bare `--question ...` still runs a study.
    parser.add_argument("--question", help=argparse.SUPPRESS)
    parser.add_argument("--no-publish", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args(argv)

    if args.cmd in (None, "study"):
        question = getattr(args, "question", None) or p_study.get_default("question")
        run_blind_study(
            question,
            publish=getattr(args, "publish", False),
            assume_yes=getattr(args, "yes", False),
            include_local=getattr(args, "include_local", False),
        )
        return
    if args.cmd == "evolve":
        run_evolution(publish=args.publish, assume_yes=args.yes, include_local=args.include_local)
        return

    base_url, op_token = load_operator_env()
    if not op_token:
        raise SystemExit("OPERATOR_TOKEN is required (env or local-data/operator.env).")
    if args.cmd == "queue":
        show_queue(base_url, op_token)
    elif args.cmd == "publish":
        st, res = api_request(base_url, "POST", f"/operator/publish/{args.kind}/{args.id}", payload={"published": True}, operator_token=op_token)
        print(describe(st, res))
    elif args.cmd == "outcome":
        st, res = api_request(base_url, "POST", f"/operator/outcomes/{args.study_id}", payload={"value": args.value, "evidence": args.evidence}, operator_token=op_token)
        print(describe(st, res))


if __name__ == "__main__":
    main()
