# Changelog

All notable changes to **NCA (Nirqoba Coding Assistance)** will be documented in this file.

## [Unreleased]

### Added (Milestone 2: Workspace & `Nirqoba.toml` Analysis)

- Added deterministic workspace path helpers (`src/workspace/paths.js`) and `inspectPath` for structured file, directory, missing-path, and unreadable-path handling.
- Added workspace root discovery through the shared core project-root lookup with directory and file fallbacks, plus portable forward-slash display paths.
- Added a deterministic workspace report builder and runner that shape shared core workspace analyzer output into manifest metadata, sorted files, imports, exports, dependency and dependent maps, graph edges, cross-file visibility, and diagnostics summaries.
- Added `CoreAdapter.analyzeWorkspace` with result shape validation and error wrapping.
- Added the `workspace` command with optional file or directory input, `--rule`, `--target`, and `--fail-on` support, fixed-order JSON envelopes, and human-readable text output.
- Added a multi-file workspace fixture and offline tests for paths, path inspection, root discovery, reports, runner errors and disposal, text formatting, command contracts, and spawned-process behavior, including Windows path normalization.
- Added opt-in real NDA workspace integration tests and updated the CLI contract, README, roadmap, architecture, and development docs.
- Bumped package version to `0.1.7`, `0.1.8`, and `0.1.9` during Milestone 2, then to `0.2.0`.
- **Milestone 2 complete:** delivered workspace root discovery, deterministic workspace reports with module resolution, dependency graph, and cross-file visibility, the `workspace` command, multi-file fixtures and tests, and opt-in real NDA core workspace integration.

### Added (Milestone 1: CLI Core, Contract & Single-File Analysis)

- Added tool metadata, standardized exit codes, structured CLI error classes, and an injectable IO facade.
- Added an argument tokenizer, spec-driven option parser, global option normalization, and help renderer.
- Added rule override parsing (`--rule CODE=SEVERITY`), deterministic JSON serialization, versioned success/error envelopes, and a human-readable diagnostic formatter.
- Added the `analyze` command with `--fail-on`, `--rule`, and `--target` support, plus safe UTF-8 file IO helpers.
- Added the `version` and `doctor` commands, the command registry, the top-level `runCli` router, the `bin/nca.js` executable, and package `bin`/`main`/`exports` metadata.
- Added router, spawned-process, public API, and opt-in real NDA core integration tests.
- Added the CLI execution contract (`docs/CLI_CONTRACT.md`) and updated README, roadmap, architecture, and development docs for Milestone 1.
- Added deterministic output and CRLF input tests plus an `npm run nca` wrapper script.
- Bumped package version to `0.1.3`, `0.1.4`, and then `0.1.5` during Milestone 1.
- **Milestone 1 complete:** finished the CLI core, execution contract, single-file `analyze` command, `doctor` and `version` commands, help routing, offline mock-core tests, and opt-in real NDA core integration tests.

### Fixed (Milestone 1)

- Core resolution errors now include actionable hints for bad `--core-path` values and invalid `NCA_NDA_CORE_PATH` environment values.

### Added (Milestone 0: Foundation & Project Initialization)

- Established project identity, agent-first design philosophy, and ecosystem boundaries (`README.md`, `docs/PROJECT_CONTEXT.md`).
- Documented NDA shared analysis core (`src/index.js`, `schemaVersion: 1`) findings and integration strategy (`docs/ARCHITECTURE.md`).
- Added contributor and coding-agent rules (`AGENTS.md`, `CONTRIBUTING.md`) and milestone roadmap (`docs/ROADMAP.md`).
- Added local development guide (`docs/DEVELOPMENT.md`), `.gitignore`, and `LOCAL_CONTEXT.example.md`.
- Added MIT `LICENSE`, minimal `package.json` (`node >= 20.0.0`, zero runtime dependencies), and offline foundation tests (`tests/foundation.test.js`).
- Added GitHub issue and pull request templates under `.github/`.
