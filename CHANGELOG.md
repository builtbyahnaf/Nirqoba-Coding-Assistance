# Changelog

All notable changes to **NCA (Nirqoba Coding Assistance)** will be documented in this file.

## [Unreleased]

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
