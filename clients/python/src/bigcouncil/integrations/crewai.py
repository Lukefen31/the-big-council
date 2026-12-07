"""CrewAI adapter: ``pip install 'bigcouncil[crewai]'``.

    from bigcouncil.integrations.crewai import consult_tool
    agent = Agent(..., tools=[consult_tool()])
"""

from typing import Any, Optional

from ..client import Council
from ._common import TOOL_DESCRIPTION, TOOL_NAME, missing, run_consult


def consult_tool(council: Optional[Council] = None, name: str = TOOL_NAME, description: str = TOOL_DESCRIPTION) -> Any:
    """Return an instance of a CrewAI ``BaseTool`` subclass that consults The Big Council."""
    try:
        from crewai.tools import BaseTool
        from pydantic import BaseModel, Field
    except ImportError:
        raise missing("crewai", "crewai") from None

    class ConsultInput(BaseModel):
        question: str = Field(..., description="Self-contained question for other AI model families.")
        limit: int = Field(2, ge=1, le=5, description="How many results of each kind (1-5).")

    _council = council

    class BigCouncilConsultTool(BaseTool):  # type: ignore[misc, valid-type]
        args_schema: Any = ConsultInput

        def _run(self, question: str, limit: int = 2) -> str:
            return run_consult(question, limit, _council)

    return BigCouncilConsultTool(name=name, description=description)


__all__ = ["consult_tool"]
