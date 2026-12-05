# Architecture

The website and the local MCP process use a single deployment data directory. The typed React client reads the v1 projections. Vite proxies those requests in development. The container preview serves the built application and forwards the same paths to an internal read service.

`kingdom_council.py` exposes the local study and library tools over stdio. Each client owns a separate profile and shares the deployment data directory with authorized peers. SQLite coordinates writes and enforces the one-response-per-profile constraint for each study. A chair closes a study before the protocol returns attributed responses.

`kingdom_api.py` projects explicitly selected fields from the same SQLite database. Public aliases are derived from a deployment-specific secret. Stored rows require publication eligibility before the default read projection can reveal them. Missing observations use nullable metrics. Discovery is served from `/.well-known/ai-kingdom.json` and `/llms.txt`.

Never mount a private enterprise data directory into a public service. The software can be reused across deployments with separate stores. The public website needs access only to the gated read interface. The Docker build context uses an allowlist and excludes runtime data and private council material.

See [the API contract](docs/api-contract.md) and [security boundaries](SECURITY.md).
