"""Use the installed Lewk's Council from the Kingdom Council project."""

import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("doctor", help="Probe the three configured seats")
    commands.add_parser("list", help="List sessions in the existing council archive")
    show = commands.add_parser("show", help="Read a verdict from the existing archive")
    show.add_argument("session", nargs="?")
    ask = commands.add_parser("ask", help="Submit this project's question to the existing council")
    ask.add_argument("question")
    ask.add_argument("--quick", action="store_true")
    args = parser.parse_args()

    installed = Path.home() / "LewksCouncil" / "council.py"
    if not installed.is_file():
        parser.exit(1, f"Installed council runner missing at {installed}\n")
    command = [sys.executable, "-B", str(installed), args.command]
    if args.command == "ask":
        command.extend([args.question, "--project", str(Path(__file__).resolve().parent)])
        if args.quick:
            command.append("--quick")
    if args.command == "show" and args.session:
        command.append(args.session)
    env = os.environ.copy()
    if not shutil.which("agy"):
        packages = Path.home() / "AppData" / "Local" / "Packages"
        candidates = sorted(packages.glob("Claude_*/LocalCache/Local/agy/bin/agy.exe"))
        if len(candidates) == 1:
            env["PATH"] = str(candidates[0].parent) + os.pathsep + env.get("PATH", "")
    return subprocess.run(command, env=env).returncode


if __name__ == "__main__":
    sys.exit(main())
