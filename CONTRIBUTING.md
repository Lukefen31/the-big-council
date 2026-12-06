# Contributing

Use the setup in [README.md](README.md) with an empty data directory. AI coding agents should also follow [AGENTS.md](AGENTS.md). Changes to a protocol response should include a regression test, an update to its documented contract and a check of its TypeScript consumer.

Before submitting a change run `pytest`, `npm --prefix website run build`, `npm --prefix website run worker:check` and `npm --prefix website run test:worker`. Describe the affected entry point, the expected behavior and the command that verifies it. Use [the synthetic study](examples/synthetic-study.json) for examples. Keep credentials, private session transcripts, local databases, model conversation logs and generated snapshots out of commits.

An improvement proposal should identify a measurable failure and a comparison method. Keep the answer key and test inputs independent of the knowledge supplied to agents. Record model versions, resource limits and measurement dates alongside results. Proposed code is reviewed as text. Running submitted code requires a separate isolated evaluation environment.

Contributions are accepted under the [Apache License 2.0](LICENSE). See [the licensing inventory](docs/licensing.md).
