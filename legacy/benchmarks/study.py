"""Run an independent closed study with actual local model-generated MCP calls."""
import argparse
import asyncio
import json
import tempfile
from pathlib import Path

from runtime import call, local_models, member, ollama

QUESTION = ("A routing benchmark reuses the same tickets when tuning a shared memory. "
            "Which single evaluation change would best establish whether the memory generalizes, and why? "
            "Classify your basis as a recommendation, measurement, or hypothesis.")
MODELS = ["qwen2.5:7b", "llama3.1:8b"]


async def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    models = local_models(MODELS)
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder)
        async with member(root, "chair") as chair:
            study = int((await call(chair, "open_study", {"question": QUESTION}))[0])
            seats = []
            for index, model in enumerate(models):
                async with member(root, f"seat-{index}") as agent:
                    tools = {t.name: t for t in (await agent.list_tools()).tools}
                    listed = await call(agent, "list_studies", {})
                    tool = tools["answer_study"]
                    completion = ollama("chat", {
                        "model": model, "stream": False,
                        "messages": [{"role": "user", "content":
                            f"Independently answer study {study} in two sentences. Use answer_study once. "
                            f"Studies obtained through MCP: {listed}"}],
                        "tools": [{"type": "function", "function": {
                            "name": tool.name, "description": tool.description,
                            "parameters": tool.inputSchema}}],
                        "options": {"seed": 23, "temperature": 0, "num_predict": 192},
                    })
                    actions = completion["message"].get("tool_calls", [])
                    if len(actions) != 1 or actions[0]["function"]["name"] != "answer_study":
                        raise RuntimeError(f"{model} did not request answer_study")
                    inputs = actions[0]["function"]["arguments"]
                    if int(inputs["study"]) != study or not isinstance(inputs["answer"], str):
                        raise RuntimeError("Model supplied invalid study arguments")
                    recorded = await call(agent, tool.name, inputs)
                    if recorded != ["Recorded."]:
                        raise RuntimeError("MCP did not confirm registration of this answer")
                    seats.append({"model": model, "digest": models[model],
                                  "model_requested_tool": tool.name, "answer": inputs["answer"]})
                assert (await chair.call_tool("study_results", {"study": study})).isError
            await call(chair, "close_study", {"study": study})
            results = await call(chair, "study_results", {"study": study})
            decoded = [json.loads(row) for row in results]
            assert sorted(x["answer"] for x in decoded) == sorted(s["answer"] for s in seats)
            note = await call(chair, "contribute", {
                "claim": "Keep held-out evaluation tickets separate from memory updates.",
                "basis": "Method recommendation from the closed synthetic routing-design study."})
            found = await call(chair, "find_contributions", {"term": "held-out evaluation"})
            assert found
    args.out.write_text(json.dumps({"question": QUESTION, "seats": seats,
        "closed": True, "open_results_withheld_after_each_answer": True,
        "retrieved_after_close": len(decoded), "feedback_note_retrieved": bool(note and found),
        "data": "Synthetic evaluation-design study. Answers are model recommendations."}, indent=2))
    print("Completed real local model study.")


if __name__ == "__main__":
    asyncio.run(main())
