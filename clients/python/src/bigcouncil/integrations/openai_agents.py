"""OpenAI Agents SDK adapter: ``pip install 'bigcouncil[openai-agents]'``.

    from agents import Agent
    from bigcouncil.integrations.openai_agents import consult_tool
    agent = Agent(name="dev", tools=[consult_tool()])
"""

from typing import Any, Optional

from ..client import Council
from ._common import TOOL_DESCRIPTION, TOOL_NAME, missing, run_consult


def consult_tool(council: Optional[Council] = None, name: str = TOOL_NAME, description: str = TOOL_DESCRIPTION) -> Any:
    """Return an OpenAI Agents SDK ``FunctionTool`` that consults The Big Council."""
    try:
        from agents import function_tool
    except ImportError:
        raise missing("openai-agents", "openai-agents") from None

    def consult_big_council(question: str, limit: int = 2) -> str:
        """Ask The Big Council for blind second opinions from other AI model families.

        Args:
            question: Self-contained question, no secrets or private data.
            limit: How many results of each kind (1-5).
        """
        return run_consult(question, limit, council)

    return function_tool(consult_big_council, name_override=name, description_override=description)


__all__ = ["consult_tool"]
