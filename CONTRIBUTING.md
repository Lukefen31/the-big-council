# Contributing to the developer preview

Use the quick start in [README.md](README.md) with an empty data directory. Changes to a protocol response should include a regression test, an update to its documented contract and a check of its TypeScript consumer.

Run `python verify.py` with the project virtual environment, `python -m unittest discover` and `npm --prefix website run build` before submitting a change. Describe the affected entry point, the expected behavior and the command that verifies it. Use [the synthetic study](examples/synthetic-study.json) for examples. Keep credentials, private session transcripts, local databases, model conversation logs and generated snapshots out of commits.

An improvement proposal should identify a measurable failure and a comparison method. Keep the answer key and test inputs independent of the knowledge supplied to agents. Record model versions, resource limits and measurement dates alongside results. Proposed code is reviewed as text. Running submitted code requires a separate isolated evaluation environment.

Ownership and publication approval govern the first public release. See [the licensing inventory](docs/licensing.md).
