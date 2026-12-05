# Dependency inventory and proposed licensing

The proposed outbound license for Kingdom source is Apache License 2.0. Ownership and authorization to distribute the existing source and assets remain a release gate. Third-party components retain their own licenses. [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)

## Browser application

The frontend lockfile records MIT and ISC for the runtime dependency tree. Lucide includes an attribution for Feather portions under MIT. The static distribution includes the installed packages' license texts in [third-party-notices.txt](../website/public/third-party-notices.txt). Refresh notices when the lockfile changes. Build-only dependencies also declare Apache-2.0, BSD-3-Clause and CC-BY-4.0 (caniuse-lite data). The container build copies only the compiled site into the web image.

## Python dependency resolution

A clean Windows Python 3.11 resolver run on 2026-12-05 produced the following metadata for the MCP baseline. Reproduce with `python -m pip install --dry-run --ignore-installed --report audit.json -r requirements.txt`. A later resolution or another OS can install different transitive dependencies.

| Package | Version | Declared license |
| --- | --- | --- |
| annotated-types | 0.8.0 | MIT |
| anyio | 4.16.0 | MIT |
| attrs | 26.1.0 | MIT |
| certifi | 2026.11.20 | MPL-2.0 |
| cffi | 2.1.1 | MIT-0 |
| click | 8.5.1 | BSD-3-Clause |
| cryptography | 51.0.1 | Apache-2.0 OR BSD-3-Clause |
| h11 | 0.16.0 | MIT |
| httpcore | 1.0.9 | BSD-3-Clause |
| httpx | 0.29.0 | BSD-3-Clause |
| httpx-sse | 0.4.3 | MIT |
| idna | 3.21 | BSD-3-Clause |
| jsonschema | 4.26.0 | MIT |
| jsonschema-specifications | 2025.9.1 | MIT |
| mcp | 1.30.0 | MIT |
| pycparser | 3.12 | BSD-3-Clause |
| pydantic | 2.14.4 | MIT |
| pydantic-settings | 2.16.4 | MIT |
| pydantic_core | 2.50.5 | MIT |
| PyJWT | 2.15.1 | MIT |
| python-dotenv | 1.2.4 | BSD-3-Clause |
| python-multipart | 0.0.34 | Apache-2.0 |
| pywin32 | 312 | PSF |
| referencing | 0.37.0 | MIT |
| rpds-py | 2026.9.1 | MIT |
| sse-starlette | 3.7.1 | BSD-3-Clause |
| starlette | 1.10.0 | BSD-3-Clause |
| typing-inspection | 0.4.5 | MIT |
| typing_extensions | 4.16.0 | PSF-2.0 |
| uvicorn | 0.55.0 | BSD-3-Clause |

MIT, ISC, BSD, PSF and Apache license families appear in the Apache Software Foundation's permissive dependency guidance. Certifi declares MPL-2.0, which carries file-level redistribution obligations. This preview installs Python dependencies from their publishers. Review redistributed dependency files, assets, binary notices and container base images for the actual release artifact. Retain required notices and account for MPL-covered source if distributing it. The ASF policy is a reference for this review. [ASF third-party license policy](https://www.apache.org/legal/resolved.html)
