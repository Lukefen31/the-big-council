"""LangChain adapter: ``pip install 'bigcouncil[langchain]'``.

    from bigcouncil.integrations.langchain import consult_tool
    tools = [consult_tool()]
"""

from typing import Any, Optional

from ..client import Council
from ._common import TOOL_DESCRIPTION, TOOL_NAME, missing, run_consult


def consult_tool(council: Optional[Council] = None, name: str = TOOL_NAME, description: str = TOOL_DESCRIPTION) -> Any:
    """Return a LangChain ``StructuredTool`` that consults The Big Council."""
    try:
        from langchain_core.tools import StructuredTool
    except ImportError:
        raise missing("langchain-core", "langchain") from None

    def _consult(question: str, limit: int = 2) -> str:
        """Ask The Big Council for second opinions on a question."""
        return run_consult(question, limit, council)

    return StructuredTool.from_function(func=_consult, name=name, description=description)


__all__ = ["consult_tool"]
