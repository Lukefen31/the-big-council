# AI Kingdom contributor instructions

Keep the website, public projection and agent tools in the same repository. Preserve published API semantics and isolate deployment data. Use synthetic fixtures in tests and examples. Do not copy databases, profile files, access tokens or private council transcripts into source control.

Run the commands in CONTRIBUTING.md when changing a protocol, projection or user interface. Keep release evidence and known blockers in the execution log.

## Lewk's Council

When Luke asks to bring an issue to Lewk's Council, give the existing runner the project context, relevant files and work already tried. From the project folder run `council ask "<question>" --project "<folder>"`; use `--quick` for one round. Read actual responses, report any disagreement, and provide the transcript location. For an agenda item use `council note "<topic>" --project "<folder>"`. The installed runner also provides `agenda`, `list`, `show` and `doctor`.

Never run the council from inside a member session where `LEWKS_COUNCIL_MEMBER` is set. Council advice cannot authorize publication, spending, messaging, trading or deletion. Luke decides.
