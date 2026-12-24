# NCA (Nirqoba Coding Assistance)

**NCA (Nirqoba Coding Assistance)** is a standalone, agent-first coding-assistance CLI for the **Nirqoba** programming language (`.nrqba`).

> **Status:** Milestone 4 complete. Single-file analysis, workspace analysis, rule metadata lookup, safe fix automation, the CLI contract, and the `analyze`, `workspace`, `rules`, `fix`, `doctor`, `version`, and `help` commands are implemented. Standalone shared-core extraction, deterministic standalone bundles and release tarballs, bundle verification, and packaging scripts are implemented.
> I really wish, oneday, Nirqoba would become so successful that this cli app will become deprecated. :)

## Purpose and Motivation

Coding agents, AI models, IDE integrations, and automated developer pipelines need deterministic, machine-readable language intelligence for `.nrqba` files and `Nirqoba.toml` projects. NCA exposes Nirqoba static analysis, diagnostics, workspace indexing, and safe fix metadata through a predictable command-line interface designed for programmatic consumption without excluding human developers.

NCA is not a chatbot, an AI agent, or a replacement for the Nirqoba compiler. It is a deterministic CLI interface over Nirqoba language analysis.

## Ecosystem Relationship

| Component | Role |
|---|---|
| **Nirqoba** | The programming language and compiler (`nirqoba`). |
| **NDA (Nirqoba Dev Assist)** | The VS Code extension for Nirqoba, which also hosts the pure-JavaScript **Shared Nirqoba Analysis Core** (`src/index.js`). |
| **NCA (Nirqoba Coding Assistance)** | The standalone, agent-first CLI that consumes NDA's shared analysis core. |

NCA and NDA are separate products that share the same underlying language-analysis engine rather than duplicating parsers or diagnostic rules.

## Core Design Principles

- **Machine-first, not machine-only:** Prioritize programmatic consumers (coding agents, tools, CI) while keeping terminal output readable for humans.
- **Structured output:** Provide consistent JSON output with versioned schemas and predictable field semantics.
- **Deterministic behavior:** Identical inputs and configurations produce consistent results.
- **Clear execution contracts:** Well-defined commands, arguments, exit codes, errors, and stdout/stderr separation.
- **Agent-friendly diagnostics:** Expose rule IDs, severities, source locations, explanations, and safe edit metadata.
- **Context efficiency:** Avoid redundant output and verbose noise in programmatic modes.
- **Safe automation:** Never silently apply destructive edits; keep file modifications explicit and controllable.
- **Offline-first:** Zero network requirements for local analysis.

## Architecture Overview

NCA is built on Node.js (`>= 20.0.0`, CommonJS) with zero unnecessary runtime dependencies. It delegates all Nirqoba language analysis to NDA's pure-JavaScript **Shared Analysis Core** (`src/index.js`, currently `schemaVersion: 1`), which provides:

- Single-file tokenization, structural parsing, and diagnostics (`analyzeFile`, `diagnoseSource`)
- Semantic symbol and scope resolution (`analyzeSemantics`)
- HMMM/CDMM memory and ownership analysis (`analyzeMemory`)
- FFI, calling-convention, and `@repr(C)` analysis (`analyzeFfi`)
- `Nirqoba.toml` workspace discovery and incremental cross-file analysis (`createWorkspaceAnalyzer`, `analyzeWorkspace`)
- Deterministic quick-fix edit generation and rule metadata (`getFixesForDiagnostic`, `getRuleMetadata`, `RULE_REGISTRY`)

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for details and current core limitations.

## CLI Capabilities

Implemented in Milestones 1, 2, and 3:

- Structured single-file analysis and diagnostics via `nca analyze <file> --format json`
- Human-readable diagnostics with locations, source snippets, carets, and summaries
- Rule severity overrides (`--rule CODE=SEVERITY`) and failure thresholds (`--fail-on`)
- Workspace analysis via `nca workspace [path]`, including `Nirqoba.toml` discovery, module resolution, dependency graph, cross-file visibility, and manifest diagnostics
- Rule metadata lookup via `nca rules list` (category and severity filters) and `nca rules show <code>`, read directly from the shared core rule registry
- Safe fix preview and opt-in application via `nca fix <file>`, with deterministic unified diff output, core-validated edits, `--dry-run`, `--apply`, `--code`, and rule overrides
- Environment and core health reporting via `nca doctor`
- Tool metadata via `nca version` and root/command help via `nca help`
- Standardized exit codes (`0` success, `1` diagnostics found, `2` usage, `3` IO, `4` core, `5` internal)
- Deterministic versioned JSON envelopes with fixed key order

Implemented packaging and distribution capabilities in Milestone 4 (build-time scripts, not CLI commands):

- Standalone shared-core extraction with relative require-graph tracing, `vscode` and external runtime dependency rejection, deterministic regenerated `package.json`, entry shim when needed, license copy, and SHA-256 content manifest
- Standalone CLI bundling that copies the package runtime, vendors the extracted core under `vendor/analysis-core`, and records every file with a SHA-256 bundle manifest
- Deterministic release tarballs with sorted ustar entries, fixed metadata, safe path validation, and executable modes for shebang files
- Bundle verification covering exact file sets, hashes, package metadata, core manifest consistency, and an optional bundled `doctor` run with core path overrides removed
- `npm run pack:core`, `npm run pack:standalone`, and `npm run verify:standalone` scripts with `--help`, `--json`, explicit `--force` overwrite protection, and consistent exit codes

See [docs/CLI_CONTRACT.md](docs/CLI_CONTRACT.md) for the execution contract, [docs/RELEASE.md](docs/RELEASE.md) for packaging and release steps, and [docs/ROADMAP.md](docs/ROADMAP.md) for the milestone plan.

## Quick Start

NCA runs directly from the repository with Node.js `>= 20.0.0`:

```powershell
node bin/nca.js --help
node bin/nca.js doctor --format json --pretty
node bin/nca.js analyze path\to\file.nrqba --format json --core-path path\to\Nirqoba Dev Assist\src\index.js
node bin/nca.js analyze path\to\file.nrqba --fail-on warning --rule NDA_CONV_DEPRECATED_TYPE_ALIAS=error
node bin/nca.js workspace path\to\workspace --format json --pretty --core-path path\to\Nirqoba Dev Assist\src\index.js
node bin/nca.js workspace path\to\workspace --fail-on warning
node bin/nca.js rules list --core-path path\to\Nirqoba Dev Assist\src\index.js
node bin/nca.js rules list --category convention --severity warning --core-path path\to\Nirqoba Dev Assist\src\index.js
node bin/nca.js rules show NDA_CONV_DEPRECATED_TYPE_ALIAS --core-path path\to\Nirqoba Dev Assist\src\index.js
node bin/nca.js fix path\to\file.nrqba --core-path path\to\Nirqoba Dev Assist\src\index.js
node bin/nca.js fix path\to\file.nrqba --apply --code NDA_CONV_DEPRECATED_TYPE_ALIAS --core-path path\to\Nirqoba Dev Assist\src\index.js
```

`fix` previews a deterministic unified diff and never writes unless `--apply` is passed; combine `--dry-run` with other options when you want to guarantee a preview.

Or set `NCA_NDA_CORE_PATH` once instead of passing `--core-path` on every command:

```powershell
$env:NCA_NDA_CORE_PATH = "path\to\Nirqoba Dev Assist\src\index.js"
node bin/nca.js doctor
node bin/nca.js analyze path\to\file.nrqba --format json
node bin/nca.js workspace . --format json
node bin/nca.js rules list --format json
node bin/nca.js fix path\to\file.nrqba --dry-run
```

Build a standalone bundle and deterministic release tarball that run without NDA or core environment configuration:

```powershell
npm run pack:standalone -- --core-path "path\to\Nirqoba Dev Assist\src\index.js" --tarball dist\nirqoba-coding-assistance.tgz --json
npm run verify:standalone -- --dir dist\nirqoba-coding-assistance --doctor --json
node dist\nirqoba-coding-assistance\bin\nca.js doctor --format json
```

See [docs/RELEASE.md](docs/RELEASE.md) for extraction, verification, and release details.

## Installation and Setup Status

NCA has not been published to npm or distributed as a prebuilt binary yet. You can run it directly from a local checkout with `node bin/nca.js`, or build a standalone bundle with the packaging scripts and run the bundled `bin/nca.js` without a local NDA checkout. Generated `dist/` and `/vendor/` build outputs are git-ignored and never committed.

## Development Prerequisites

- **Node.js** `>= 20.0.0`
- **Git**
- A local checkout of **Nirqoba Dev Assist (NDA)** for shared-core integration (configured privately in `LOCAL_CONTEXT.md`, which is git-ignored)

## Development Instructions

1. Clone this repository.
2. Copy `LOCAL_CONTEXT.example.md` to `LOCAL_CONTEXT.md` and set your local NDA repository path.
3. Read `AGENTS.md`, `docs/DEVELOPMENT.md`, and `FOR_AGENTS/CODING_AGENTS.md` before making changes.

## Testing Instructions

Run the foundation test suite using Node's built-in test runner:

```powershell
npm test
```

To also run the opt-in real NDA shared-core and packaging integration tests, set `NCA_NDA_CORE_PATH` to your local NDA `src/index.js` path before running `npm test`:

```powershell
$env:NCA_NDA_CORE_PATH = "path\to\Nirqoba Dev Assist\src\index.js"
npm test
```

CI runs the offline suite on Ubuntu and Windows with Node.js 20 and 22.

## Project Structure

```text
NCA/
├── bin/nca.js                # Executable CLI entry point
├── .github/
│   └── workflows/ci.yml      # Cross-platform Node 20 and 22 offline CI
├── docs/
│   ├── ARCHITECTURE.md       # System boundaries, shared-core integration, and packaging layer
│   ├── CLI_CONTRACT.md       # Stable exit codes, envelopes, options, and commands
│   ├── DEVELOPMENT.md        # Local setup, testing, packaging, and Windows workflow
│   ├── PROJECT_CONTEXT.md    # Identity, philosophy, and ecosystem context
│   ├── RELEASE.md            # Packaging, bundle verification, and release guide
│   └── ROADMAP.md            # Planned milestones and current status
├── FOR_AGENTS/               # Read-only Nirqoba language & brand references
├── scripts/
│   ├── lib/scriptCli.js      # Shared packaging script parsing, help, JSON, and exit codes
│   ├── pack-core.js          # Standalone shared-core extraction script
│   ├── package-standalone.js # Standalone NCA bundle and tarball script
│   └── verify-standalone.js  # Bundle and bundled doctor verification script
├── src/
│   ├── cli/                  # Router, argument parser, options, help, IO, errors
│   ├── commands/             # analyze, workspace, rules, fix, doctor, and version commands
│   ├── core/                 # Shared-core resolver, adapter, rule overrides, rule metadata
│   ├── fix/                  # Safe fix planning, edit application, and unified diffs
│   ├── format/               # JSON serializer, envelopes, diagnostic, workspace, rules, and fix text
│   ├── io/                   # Safe UTF-8 file reading and writing plus path inspection helpers
│   ├── packaging/            # Build-time core extraction, require graph, archive, bundle, verify
│   ├── workspace/            # Root discovery, report builder, and analysis runner
│   ├── index.js              # Public CommonJS API
│   └── version.js            # Tool metadata
├── tests/
│   ├── fixtures/mock-core.js # Offline shared-core test double
│   ├── fixtures/workspace/   # Multi-file workspace fixture
│   ├── helpers/io.js         # In-memory IO helper
│   ├── helpers/packaging-fixtures.js # Packaging test helpers
│   └── *.test.js             # Offline contract, packaging, and opt-in integration tests
├── .gitignore
├── AGENTS.md                 # Mandatory rules for coding agents and contributors
├── CHANGELOG.md
├── CONTRIBUTING.md
├── LICENSE                   # MIT License
├── LOCAL_CONTEXT.example.md  # Public template for private local configuration
├── package.json
└── README.md
```

## Documentation References

- [AGENTS.md](AGENTS.md): Rules for coding agents and contributors
- [docs/PROJECT_CONTEXT.md](docs/PROJECT_CONTEXT.md): Ecosystem context and agent-first philosophy
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): Architecture and NDA shared-core integration
- [docs/CLI_CONTRACT.md](docs/CLI_CONTRACT.md): CLI exit codes, JSON envelopes, options, and commands
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md): Development, testing, and packaging build guide
- [docs/RELEASE.md](docs/RELEASE.md): Packaging, verification, and release guide
- [docs/ROADMAP.md](docs/ROADMAP.md): Milestone roadmap
- [CONTRIBUTING.md](CONTRIBUTING.md): Contribution guidelines
- [CHANGELOG.md](CHANGELOG.md): Release and milestone history

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md) before opening an issue or pull request.

## License

MIT License for NCA software. See [LICENSE](LICENSE).

Nirqoba brand assets in `FOR_AGENTS/logo/` are under copyright; no replication is permitted.
