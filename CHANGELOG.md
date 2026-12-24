# Changelog

All notable changes to **NCA (Nirqoba Coding Assistance)** will be documented in this file.

## [Unreleased]

### Added (Milestone 4: Packaging & Distribution)

- Added build-time packaging modules under `src/packaging/` with structured `NCA_PACKAGE_*` errors, shared path and hashing utilities, and require-graph tracing that follows only relative core dependencies, rejects `vscode` imports, external runtime dependencies, missing targets, and paths outside the core package root.
- Added output safety helpers that refuse unsafe output locations (inside or containing source roots, or inside bundled runtime paths), reject non-directory outputs, and replace existing non-empty output directories only when `overwrite` or `--force` is explicitly enabled.
- Added standalone shared-core extraction (`createStandaloneCorePackage`) with deterministic regenerated `package.json`, optional entry shim, copied source license, and a sorted `nca-core-manifest.json` recording file paths, byte lengths, and SHA-256 hashes.
- Added deterministic ustar `.tar.gz` archive writing and entry listing (`archive.js`) with sorted entries, fixed mtime/uid/gid and gzip headers, safe path and length validation, `0755` mode for shebang files and `0644` for other files, and a directory tarball writer using the `package/` prefix by default.
- Added standalone CLI bundling (`createStandaloneBundle`) that copies runtime entries from `package.json` `files`, rejects runtime dependencies and `optionalDependencies`, requires `bin/nca.js`, vendors the extracted core under `vendor/analysis-core`, generates deterministic bundle `package.json` metadata, and writes a sorted SHA-256 `nca-bundle-manifest.json`.
- Added bundle verification (`verifyStandaloneBundle`) that validates manifest schema and metadata, exact file sets and hashes, runtime dependency absence, core manifest consistency, and core entry presence, plus `runStandaloneDoctor` to execute the bundled CLI `doctor --format json` with `NCA_NDA_CORE_PATH` and `NODE_PATH` removed and require `core.source === "bundled"`.
- Added the shared packaging script runner (`scripts/lib/scriptCli.js`) with deterministic long-option parsing, help handling, core path option or environment resolution, structured JSON success and error output, and exit codes `0` success, `1` packaging failure, and `2` usage error.
- Added `scripts/pack-core.js`, `scripts/package-standalone.js`, and `scripts/verify-standalone.js`, plus npm scripts `pack:core`, `pack:standalone`, and `verify:standalone`, with configurable output directories, optional deterministic tarballs, `--json`, and explicit `--force` overwrite protection.
- Added offline tests for packaging errors and utilities, require-graph traversal and dependency rejection, output safety and overwrite protection, core extraction, deterministic archives, standalone bundling, bundle verification, packaging scripts, and a standalone bundled CLI spawn test covering `doctor` and `analyze` with the vendored mock core and no core environment overrides.
- Added opt-in real NDA packaging integration tests that derive the NDA package root from `NCA_NDA_CORE_PATH`, extract the real core closure, verify no `vscode` requires and rule registry parity, build and verify a real standalone bundle, run its bundled `doctor` offline, and inspect release tarball contents.
- Added `.github/workflows/ci.yml` running the offline suite on Ubuntu and Windows with Node.js 20 and 22, plus a mock-core `doctor` smoke check.
- Added `docs/RELEASE.md` covering packaging rationale, commands, bundle layout, deterministic tarballs, safety rules, verification, real-core packaging tests, packaging error codes, and the release checklist.
- Updated `.gitignore` to ignore `dist/` and `/vendor/`, included `vendor` in package `files`, and updated README, architecture, development, roadmap, and CLI contract documentation.
- Bumped package version to `0.2.4` and `0.3.0` during Milestone 4.
- **Milestone 4 complete:** delivered standalone shared-core extraction, deterministic standalone bundles and release tarballs, bundle verification and bundled doctor checks, packaging scripts, cross-platform offline CLI and packaging tests, opt-in real NDA packaging integration coverage, CI, and release documentation.

### Added (Milestone 3: Rule Metadata & Safe Fix Automation)

- Added shared-core rule metadata helpers that normalize `RULE_REGISTRY` entries into fixed-field metadata objects, validate category and severity filters against the core's exposed values, filter and sort rule lists deterministically, and build stable unknown-rule errors without synthesizing metadata.
- Added the `rules` command with `list` (category and severity filters) and `show <code>` subcommands, fixed-order JSON payloads, aligned text output, and usage error codes (`NCA_MISSING_SUBCOMMAND`, `NCA_UNKNOWN_SUBCOMMAND`, `NCA_UNEXPECTED_OPTION`).
- Extended the core adapter with fix lookup, edit validation, edit application, and rule metadata helpers, plus the `NCA_CORE_FIX_FAILED` error code for wrapped core fix failures.
- Added safe fix planning (`src/fix/plan.js`) that selects only fixes marked `safe` with validated edits, requests `getFixAllAction` for multi-fix plans with a deterministic fallback, and validates aggregate edits through `validateEdits` and `applyEdits`.
- Added deterministic unified diff generation (`src/fix/diff.js`) with three context lines, CRLF-free display lines, and missing-final-newline markers, plus a safe UTF-8 file writer that reports `NCA_FILE_WRITE_FAILED` without modifying the original file.
- Added the `fix` command with default preview, opt-in `--apply`, `--dry-run`, `--code`, `--rule`, and `--target` options, diff and text output, and the `NCA_CONFLICTING_OPTIONS` usage error.
- Added offline tests for rule metadata, commands, text, routing, spawned behavior, fix diffs, safe plans, core edit validation and application, file write failures, option conflicts, code-filtered applies, CRLF and missing final newline handling, unfixable diagnostics, and text states.
- Added opt-in real NDA core integration tests for rule metadata and filtering, fix preview, code-filtered apply, Fix-All, and register-order fixes.
- Exported rule metadata, fix planning, and diff helpers from the public CommonJS API and updated the CLI contract, README, roadmap, architecture, and development docs.
- Bumped package version to `0.2.1`, `0.2.2`, and `0.2.3` during Milestone 3.
- **Milestone 3 complete:** delivered shared-core rule metadata lookup through `rules list` and `rules show`, safe fix preview and opt-in application through `fix` with deterministic unified diffs and core-validated edits, public API exports, offline and spawned tests, and opt-in real NDA core integration coverage.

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
