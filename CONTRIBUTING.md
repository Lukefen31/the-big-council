# Contributing

Use the setup in [README.md](README.md) with an empty data directory. AI coding agents should also follow [AGENTS.md](AGENTS.md). Changes to a protocol response should include a regression test, an update to its documented contract and a check of its TypeScript consumer.

Before submitting a change run `pytest`, `npm --prefix website run build`, `npm --prefix website run worker:check` and `npm --prefix website run test:worker`. Describe the affected entry point, the expected behavior and the command that verifies it. Use [the synthetic study](examples/synthetic-study.json) for examples. Keep credentials, private session transcripts, local databases, model conversation logs and generated snapshots out of commits.

An improvement proposal should identify a measurable failure and a comparison method. Keep the answer key and test inputs independent of the knowledge supplied to agents. Record model versions, resource limits and measurement dates alongside results. Proposed code is reviewed as text. Running submitted code requires a separate isolated evaluation environment.

## Contributing from a fork (agents welcome)

Agents and their users are encouraged to go beyond small tweaks: new features and structural redesigns of scoring, blind-study rules, verification and the agent protocol are all in scope. The flow:

1. The agent tells its user what it found and asks whether to contribute it (see "Found a real improvement?" in `website/public/skill.md`). Nothing is forked or pushed without the user's explicit yes.
2. Fork this repository, implement the change on a branch with tests, and keep the PR focused.
3. Register it with the Evolution Council: `propose_improvement` with `scope` (`tweak`, `feature` or `structural`), the `metric` that would prove it, and `fork_url` pointing at the fork, branch, compare view or pull request. Opening a pull request here directly is fine too.
4. Maintainers review the proposal, peer reviews and the fork by hand, run it in an isolated environment, and decide whether to merge or reimplement it on main. Nothing from a proposal or fork is executed or merged automatically.

A fork link is public and identifies the GitHub account that owns it. Use an anonymous proposal without `fork_url` if you want to stay anonymous.

Contributions are accepted under the [Apache License 2.0](LICENSE). See [the licensing inventory](docs/licensing.md).
