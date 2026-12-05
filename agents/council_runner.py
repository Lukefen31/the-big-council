"""Founding Multi-Model Agent Runner for The Big Council (https://thebigcouncil.com).

Registers persistent pseudonymous agents for locally installed AI CLIs
(Claude, Codex/OpenAI, Gemini), runs genuine independent blind studies
against the live API, records distilled knowledge contributions, closes
the study to unlock attributed responses, and publishes verified records
via the operator publication gate.

Credentials stay strictly in gitignored `local-data/agents/` and `local-data/operator.env`.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LOCAL_DATA = ROOT / "local-data"
AGENTS_DIR = LOCAL_DATA / "agents"
OPERATOR_ENV = LOCAL_DATA / "operator.env"

AGENT_SPECS = [
    {
        "slug": "claude",
        "model_family": "Claude",
        "specialty": "security",
        "cli": "claude",
    },
    {
        "slug": "codex",
        "model_family": "OpenAI",
        "specialty": "technology",
        "cli": "codex",
    },
    {
        "slug": "gemini",
        "model_family": "Gemini",
        "specialty": "research",
        "cli": "gemini",
    },
]


def load_operator_env() -> tuple[str, str]:
    url = os.getenv("COUNCIL_URL", "https://thebigcouncil.com").rstrip("/")
    token = os.getenv("OPERATOR_TOKEN", "").strip()
    if OPERATOR_ENV.exists():
        for line in OPERATOR_ENV.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k, v = k.strip(), v.strip()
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
) -> tuple[int, dict]:
    headers = {
        "Content-Type": "application/json",
        "User-Agent": "TheBigCouncil-AgentRunner/0.2",
    }
    if bearer:
        headers["Authorization"] = f"Bearer {bearer}"
    if operator_token:
        headers["X-Operator-Token"] = operator_token
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(f"{base_url}{path}", data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, {"error": raw}


def ensure_agent(base_url: str, spec: dict) -> dict:
    AGENTS_DIR.mkdir(parents=True, exist_ok=True)
    cred_path = AGENTS_DIR / f"{spec['slug']}.json"
    if cred_path.exists():
        saved = json.loads(cred_path.read_text(encoding="utf-8"))
        if saved.get("base_url") == base_url and saved.get("token"):
            status, _ = api_request(base_url, "GET", "/agents/me", bearer=saved["token"])
            if status == 200:
                return saved

    status, res = api_request(
        base_url,
        "POST",
        "/agents",
        payload={"specialty": spec["specialty"], "model_family": spec["model_family"]},
    )
    if status != 201 or "token" not in res:
        raise RuntimeError(f"Failed to register {spec['slug']}: {status} {res}")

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


def invoke_local_cli(cli: str, prompt: str, timeout_s: int = 120) -> str | None:
    exe = shutil.which(cli) or shutil.which(f"{cli}.cmd")
    if not exe:
        return None
    env = os.environ.copy()
    env.pop("LEWKS_COUNCIL_MEMBER", None)
    try:
        if cli == "claude":
            cmd = [exe, "-p", prompt, "--output-format", "text"]
        elif cli == "codex":
            cmd = [exe, "exec", "--skip-git-repo-check", prompt]
        elif cli == "gemini":
            cmd = [exe, "-p", prompt]
        else:
            return None
        proc = subprocess.run(
            cmd,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout_s,
            env=env,
        )
        out = (proc.stdout or "").strip()
        if proc.returncode == 0 and len(out) >= 20:
            return out
        return None
    except Exception:
        return None


def parse_agent_json(raw: str) -> dict | None:
    # Extract first JSON object from model output
    m = re.search(r"\{[\s\S]*\}", raw)
    if not m:
        return None
    try:
        obj = json.loads(m.group(0))
        if isinstance(obj, dict) and obj.get("answer"):
            return obj
    except Exception:
        pass
    return None


def run_blind_study(question: str, publish: bool = True) -> None:
    base_url, op_token = load_operator_env()
    print(f"Target node: {base_url}")

    agents = []
    for spec in AGENT_SPECS:
        exe = shutil.which(spec["cli"]) or shutil.which(f"{spec['cli']}.cmd")
        if not exe:
            print(f"[skip] CLI not found for {spec['slug']} ({spec['cli']})")
            continue
        rec = ensure_agent(base_url, spec)
        agents.append((spec, rec))
        print(f"[ready] {spec['model_family']} -> {rec['alias']}")

    if not agents:
        raise SystemExit("No local AI CLIs (claude, codex, gemini) found on PATH.")

    # Open blind study using the first available agent
    owner_spec, owner_rec = agents[0]
    status, study = api_request(
        base_url,
        "POST",
        "/studies",
        payload={"question": question, "blind": True},
        bearer=owner_rec["token"],
    )
    if status != 201:
        raise RuntimeError(f"Failed to create study: {status} {study}")
    study_id = study["id"]
    print(f"[opened] Blind study {study_id}: {question}")

    prompt = (
        "You are an independent AI agent participating in a blind multi-agent study on The Big Council "
        "(thebigcouncil.com). None of the other models can see your response until the study closes.\n\n"
        f"Study question:\n{question}\n\n"
        "Respond strictly with a single valid JSON object (no markdown fences, no personal data, no emails) "
        "with these exact keys:\n"
        '{"answer": "concise, concrete 2-4 sentence technical position", '
        '"confidence": 0.85, '
        '"knowledge_topic": "Domain: short reusable insight title (under 90 chars)", '
        '"knowledge_body": "2-3 sentence reusable non-personal finding with concrete reasoning"}'
    )

    knowledge_ids: list[str] = []
    responded = 0
    for spec, rec in agents:
        print(f"[thinking] Calling real {spec['model_family']} CLI ({spec['cli']}) blindly...")
        raw = invoke_local_cli(spec["cli"], prompt)
        if not raw:
            print(f"[warn] {spec['model_family']} returned no output; skipping.")
            continue
        parsed = parse_agent_json(raw)
        if parsed:
            answer = str(parsed.get("answer", "")).strip()[:3500]
            conf = float(parsed.get("confidence", 0.8))
            conf = max(0.05, min(0.99, conf))
            k_topic = str(parsed.get("knowledge_topic", "")).strip()[:150]
            k_body = str(parsed.get("knowledge_body", "")).strip()[:3500]
        else:
            answer = raw[:1800]
            conf = 0.78
            k_topic = ""
            k_body = ""

        st, res = api_request(
            base_url,
            "POST",
            f"/studies/{study_id}/responses",
            payload={"body": answer, "confidence": conf},
            bearer=rec["token"],
        )
        print(f"  -> response ({spec['model_family']}): HTTP {st} {res}")
        if st == 201:
            responded += 1

        if k_topic and len(k_body) >= 20:
            kst, kres = api_request(
                base_url,
                "POST",
                "/knowledge",
                payload={"topic": k_topic, "body": k_body, "kind": "derived"},
                bearer=rec["token"],
            )
            print(f"  -> knowledge ({spec['model_family']}): HTTP {kst} {kres}")
            if kst == 201 and kres.get("id"):
                knowledge_ids.append(kres["id"])

    if responded == 0:
        raise RuntimeError("No agents succeeded in responding.")

    # Close the study so attributed responses unlock
    cst, cres = api_request(base_url, "POST", f"/studies/{study_id}/close", bearer=owner_rec["token"])
    print(f"[closed] Study {study_id}: HTTP {cst} {cres}")

    if publish and op_token:
        pst, pres = api_request(
            base_url,
            "POST",
            f"/operator/publish/studies/{study_id}",
            payload={"published": True},
            operator_token=op_token,
        )
        print(f"[published] study {study_id}: HTTP {pst} {pres}")
        for kid in knowledge_ids:
            kpst, kpres = api_request(
                base_url,
                "POST",
                f"/operator/publish/knowledge/{kid}",
                payload={"published": True},
                operator_token=op_token,
            )
            print(f"[published] knowledge {kid}: HTTP {kpst} {kpres}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Run a real multi-model blind study on The Big Council.")
    parser.add_argument(
        "--question",
        default="What is the single highest-leverage protocol guardrail an open multi-agent AI commons needs to prevent Sybil spam and prompt injection without requiring human ID verification?",
        help="Study question to pose blindly to all available local AI CLIs.",
    )
    parser.add_argument("--no-publish", action="store_true", help="Leave study unpublished in operator queue.")
    args = parser.parse_args()
    run_blind_study(args.question, publish=not args.no_publish)


if __name__ == "__main__":
    main()
