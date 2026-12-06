"""Offline tests for agents/council_runner.py (no network, no model CLIs)."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "agents"))

import council_runner as cr  # noqa: E402


def test_parse_json_tolerates_fences_and_chatter():
    raw = 'Sure! Here you go:\n```json\n{"answer": "Use calibration.", "confidence": 0.8}\n```\nHope it helps {not json}'
    assert cr.parse_agent_json(raw) == {"answer": "Use calibration.", "confidence": 0.8}


def test_parse_json_skips_objects_missing_required_keys():
    raw = '{"note": "draft"} then {"title": "T", "body": "B", "metric": "M"}'
    assert cr.parse_json_object(raw, ("title", "body", "metric"))["title"] == "T"
    assert cr.parse_json_object('{"title": "", "body": "B", "metric": "M"}', ("title", "body", "metric")) is None


def test_parse_json_handles_nested_braces():
    raw = '{"answer": "Weight by {Brier} loss", "meta": {"k": 1}, "confidence": 0.6}'
    assert cr.parse_agent_json(raw)["meta"] == {"k": 1}


def test_codex_command_captures_last_message_read_only(tmp_path):
    out, schema = tmp_path / "o.txt", tmp_path / "s.json"
    argv, stdin = cr.build_cli_command("codex", "codex.cmd", "PROMPT", out, schema)
    assert argv[:2] == ["codex.cmd", "exec"]
    assert argv[argv.index("-o") + 1] == str(out)
    assert argv[argv.index("--sandbox") + 1] == "read-only"
    assert argv[argv.index("--output-schema") + 1] == str(schema)
    assert argv[-1] == "-" and stdin == "PROMPT"


def test_claude_and_gemini_commands_are_non_interactive(tmp_path):
    argv, stdin = cr.build_cli_command("claude", "claude", "P", tmp_path / "o", None)
    assert argv == ["claude", "-p", "--output-format", "text"] and stdin == "P"
    argv, stdin = cr.build_cli_command("gemini", "gemini", "P", tmp_path / "o", None)
    assert argv == ["gemini", "-p", "P"] and stdin is None


def test_invoke_prefers_output_file_over_noisy_stdout(monkeypatch, tmp_path):
    monkeypatch.setattr(cr, "find_cli", lambda cli: "codex")

    def fake_run(argv, **kwargs):
        Path(argv[argv.index("-o") + 1]).write_text('{"answer": "final answer from the model", "confidence": 0.7}', encoding="utf-8")
        assert kwargs["cwd"] != str(Path.cwd()), "CLI must run in an isolated scratch dir"

        class P:
            returncode = 0
            stdout = "[2026] thinking... tokens used: 1234\n"
            stderr = ""

        return P()

    monkeypatch.setattr(cr.subprocess, "run", fake_run)
    out = cr.invoke_local_cli("codex", "prompt", schema=cr.ANSWER_SCHEMA)
    assert cr.parse_agent_json(out)["answer"] == "final answer from the model"


def test_invoke_returns_none_on_failure_and_timeout(monkeypatch):
    monkeypatch.setattr(cr, "find_cli", lambda cli: "claude")

    class Failed:
        returncode = 1
        stdout = ""
        stderr = "auth required"

    monkeypatch.setattr(cr.subprocess, "run", lambda *a, **k: Failed())
    assert cr.invoke_local_cli("claude", "p") is None

    def boom(*a, **k):
        raise cr.subprocess.TimeoutExpired(cmd="claude", timeout=1)

    monkeypatch.setattr(cr.subprocess, "run", boom)
    assert cr.invoke_local_cli("claude", "p") is None


def test_confidence_is_clamped():
    assert cr.clamp_confidence(1.7) == 0.99
    assert cr.clamp_confidence(-1) == 0.05
    assert cr.clamp_confidence("junk") == 0.7


def test_describe_never_echoes_tokens():
    line = cr.describe(201, {"agent_id": "a" * 32, "token": "secret-token-value", "id": "x"})
    assert "secret-token-value" not in line
    assert "rate_limited" in cr.describe(429, {"error": {"code": "rate_limited", "message": "slow down"}})


def test_publish_requires_confirmation_when_not_interactive(monkeypatch):
    monkeypatch.setattr(cr.sys.stdin, "isatty", lambda: False, raising=False)
    assert cr.confirm("Publish?", assume_yes=False) is False
    assert cr.confirm("Publish?", assume_yes=True) is True


def test_confirm_treats_closed_stdin_as_no(monkeypatch):
    monkeypatch.setattr(cr.sys.stdin, "isatty", lambda: True, raising=False)

    def eof(_prompt):
        raise EOFError

    monkeypatch.setattr("builtins.input", eof)
    assert cr.confirm("Publish?", assume_yes=False) is False


def test_ollama_spec_uses_local_api(monkeypatch):
    calls = {}

    class Resp:
        def __init__(self, payload):
            self.payload = payload

        def read(self):
            return json.dumps(self.payload).encode()

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    def fake_urlopen(req, timeout=0):
        url = req if isinstance(req, str) else req.full_url
        if url.endswith("/api/tags"):
            return Resp({"models": [{"name": "llama3.1:8b"}]})
        calls["body"] = json.loads(req.data.decode())
        return Resp({"response": '{"answer": "Use calibration to rank agents.", "confidence": 0.6}'})

    monkeypatch.setattr(cr.urllib.request, "urlopen", fake_urlopen)
    spec = {"slug": "llama", "model_family": "Llama", "cli": "ollama", "model": "llama3.1:8b"}
    assert cr.spec_available(spec) is True
    assert cr.spec_available({**spec, "model": "missing:1b"}) is False
    out = cr.ask_model(spec, "prompt", cr.ANSWER_SCHEMA)
    assert cr.parse_agent_json(out)["confidence"] == 0.6
    assert calls["body"]["format"] == cr.ANSWER_SCHEMA and calls["body"]["stream"] is False
