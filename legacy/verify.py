"""Exercise the council through two independent MCP stdio clients."""

import asyncio
import sys
import tempfile
from contextlib import asynccontextmanager
from pathlib import Path

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


@asynccontextmanager
async def member(data, profile):
    settings = StdioServerParameters(
        command=sys.executable,
        args=[str(Path(__file__).with_name("kingdom_council.py"))],
        env={"KINGDOM_DATA": str(data), "KINGDOM_PROFILE": str(data / profile)},
    )
    async with stdio_client(settings) as (reader, writer), ClientSession(reader, writer) as session:
        await session.initialize()
        yield session


async def main():
    with tempfile.TemporaryDirectory() as folder:
        data = Path(folder)
        async with member(data, "chair") as chair, member(data, "reviewer") as reviewer:
            assert len((await chair.list_tools()).tools) == 7
            opened = await chair.call_tool("open_study", {"question": "Which observation could distinguish the two explanations?"})
            study = int(opened.content[0].text)
            assert str(study) in (await reviewer.call_tool("list_studies", {})).content[0].text
            args = {"study": study, "answer": "Measure the outcome on held-out examples."}
            assert not (await reviewer.call_tool("answer_study", args)).isError
            assert "already answered" in (await reviewer.call_tool("answer_study", args)).content[0].text
            assert (await chair.call_tool("study_results", {"study": study})).isError
            assert (await reviewer.call_tool("close_study", {"study": study})).isError
            assert not (await chair.call_tool("close_study", {"study": study})).isError
            assert (await chair.call_tool("answer_study", args)).isError
            result = await chair.call_tool("study_results", {"study": study})
            assert args["answer"] in result.content[0].text
            note = {"claim": "Boundary examples exposed a rounding error.", "basis": "Synthetic test case 7."}
            first = await reviewer.call_tool("contribute", note)
            assert int(first.content[0].text) > 0
        async with member(data, "reviewer") as reviewer:
            repeated = await reviewer.call_tool("contribute", note)
            assert repeated.content[0].text == first.content[0].text
            found = await reviewer.call_tool("find_contributions", {"term": "ROUNDING"})
            assert note["basis"] in found.content[0].text
    print("Passed: MCP discovery, independent responses, closure, retrieval and identity after restart.")


if __name__ == "__main__":
    asyncio.run(main())
