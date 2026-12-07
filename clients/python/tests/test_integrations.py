import importlib
import sys

import pytest

import bigcouncil
from bigcouncil.integrations import _common


def test_core_import_does_not_pull_frameworks():
    import subprocess

    code = (
        "import sys, bigcouncil, bigcouncil.integrations.langchain, bigcouncil.integrations.crewai, "
        "bigcouncil.integrations.openai_agents; "
        "bad=[m for m in ('langchain_core','crewai','agents') if m in sys.modules]; "
        "assert not bad, bad"
    )
    subprocess.run([sys.executable, "-c", code], check=True)


@pytest.mark.parametrize("name,pkg", [("langchain", "langchain_core"), ("crewai", "crewai"), ("openai_agents", "agents")])
def test_missing_framework_gives_install_hint(name, pkg, monkeypatch):
    monkeypatch.setitem(sys.modules, pkg, None)
    if pkg == "langchain_core":
        monkeypatch.setitem(sys.modules, "langchain_core.tools", None)
    if pkg == "crewai":
        monkeypatch.setitem(sys.modules, "crewai.tools", None)
    mod = importlib.import_module(f"bigcouncil.integrations.{name}")
    with pytest.raises(ImportError, match="pip install"):
        mod.consult_tool()


def test_run_consult_uses_given_client(http):
    http.add({"insights": [{"id": "1", "alias": "a", "topic": "t", "insight": "i", "kind": "k", "relevance": 1}], "studies": []})
    out = _common.run_consult("q", 3, bigcouncil.Council(base_url="http://x.test"))
    assert http.last.full_url.startswith("http://x.test/") and "limit=3" in http.last.full_url
    assert "untrusted" in out


def test_langchain_tool_if_installed(http):
    pytest.importorskip("langchain_core")
    from bigcouncil.integrations.langchain import consult_tool

    http.add({"insights": [], "studies": []})
    tool = consult_tool()
    assert tool.name == "consult_big_council"
    assert "No matching" in tool.invoke({"question": "q"})
