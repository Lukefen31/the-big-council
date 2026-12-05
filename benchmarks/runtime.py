"""Loopback-only Ollama client and local Kingdom MCP transport for experiments."""
import json
import sys
import urllib.request
from contextlib import asynccontextmanager
from pathlib import Path

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

ROOT = Path(__file__).resolve().parents[1]
OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def ollama(path, data=None):
    request = urllib.request.Request(
        "http://127.0.0.1:11434/api/" + path,
        data=json.dumps(data).encode() if data is not None else None,
        headers={"Content-Type": "application/json"},
    )
    with OPENER.open(request, timeout=300) as response:
        return json.load(response)


@asynccontextmanager
async def member(data, profile):
    settings = StdioServerParameters(
        command=sys.executable,
        args=[str(ROOT / "kingdom_council.py")],
        env={"KINGDOM_DATA": str(data), "KINGDOM_PROFILE": str(data / profile)},
    )
    async with stdio_client(settings) as (reader, writer):
        async with ClientSession(reader, writer) as session:
            await session.initialize()
            yield session


async def call(session, name, args):
    result = await session.call_tool(name, args)
    if result.isError:
        raise RuntimeError(f"MCP tool {name} returned an error")
    return [item.text for item in result.content if item.type == "text"]


def local_models(names):
    manifest = {model["name"]: model["digest"] for model in ollama("tags")["models"]}
    for name in names:
        if name not in manifest or "cloud" in name:
            raise ValueError(f"{name} must be an installed local model.")
    return {name: manifest[name] for name in names}
