"""Run an opt-in subscription CLI study using each client's own MCP connection (Windows)."""
import argparse
import asyncio
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from runtime import ROOT, member, call

QUESTION = ("Which single benchmark control would best distinguish useful stored knowledge "
            "from merely giving a council more computation? Provide a testable recommendation.")
TOOLS = ["list_studies", "answer_study"]


async def seat(name, root, study):
    config = {"command": sys.executable, "args": [str(ROOT / "kingdom_council.py")],
              "env": {"KINGDOM_DATA": str(root / "data"), "KINGDOM_PROFILE": str(root / name)}}
    work = root / ("work-" + name)
    work.mkdir()
    prompt = (f"You are an independent AI participant in a local synthetic research study. "
              f"Use the kingdom MCP list_studies tool to read study {study}. "
              "Then use its answer_study tool to submit your own 1-2 sentence answer. "
              "Identify your basis as a recommendation. No shell, files, web, or other tools. "
              "Finish by confirming the tool succeeded.")
    if name == "claude":
        cli = shutil.which("claude.cmd")
        config_file = root / "claude-mcp.json"
        config_file.write_text(json.dumps({"mcpServers": {"kingdom": config}}))
        allowed = ["mcp__kingdom__" + item for item in TOOLS]
        args = [cli, "-p", "--permission-mode", "dontAsk", "--no-session-persistence", "--strict-mcp-config",
                "--mcp-config", str(config_file), "--tools", "", "--allowedTools", *allowed]
    else:
        cli = shutil.which("codex.cmd")
        args = [cli, "exec", "--ephemeral", "--skip-git-repo-check", "--sandbox", "read-only", "-C", str(work)]
        for key, value in config.items():
            val = ("{" + ",".join(k + "=" + json.dumps(v) for k, v in value.items()) + "}"
                   if isinstance(value, dict) else json.dumps(value))
            args.extend(["-c", f"mcp_servers.kingdom.{key}={val}"])
        args.extend(["-c", 'mcp_servers.kingdom.enabled_tools=["list_studies","answer_study"]',
                     "-c", 'mcp_servers.kingdom.default_tools_approval_mode="approve"', "-"])
    # Launch through the CLI shims; do not put generated prompts or credentials in shell text.
    task = await asyncio.to_thread(subprocess.run, args, input=prompt, text=True, capture_output=True,
                                   cwd=work, timeout=240, encoding="utf-8", errors="replace")
    profile = root / name / "identity.sqlite"
    return {"seat": name, "cli_exit": task.returncode, "profile_created": profile.exists()}


async def main(out):
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder)
        async with member(root / "data", "chair") as chair:
            study = int((await call(chair, "open_study", {"question": QUESTION}))[0])
            seats = await asyncio.gather(*(seat(n, root, study) for n in ("claude", "codex")))
            withheld = (await chair.call_tool("study_results", {"study": study})).isError
            await call(chair, "close_study", {"study": study})
            results = [json.loads(s) for s in await call(chair, "study_results", {"study": study})]
            # Resolve only the ephemeral aliases, then discard them and all CLI/transcript output.
            import sqlite3
            from contextlib import closing
            for outcome in seats:
                if outcome["profile_created"]:
                    with closing(sqlite3.connect(root / outcome["seat"] / "identity.sqlite")) as db:
                        alias = db.execute("SELECT alias FROM profile WHERE slot=1").fetchone()[0]
                    outcome["answer"] = next((r["answer"] for r in results if r["alias"] == alias), None)
            out.write_text(json.dumps({"question": QUESTION, "seats": seats, "open_results_withheld": withheld,
                                       "answers_after_close": len(results)}, indent=2), encoding="utf-8")
            print("Recorded", len(results), "direct client submissions.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    asyncio.run(main(args.out))
