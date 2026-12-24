# Roadmap: NCA (Nirqoba Coding Assistance)

This roadmap tracks the planned milestones for NCA. Milestones 0, 1, 2, 3, and 4 are complete; Milestones 5 and 6 are in progress.

## Milestone 0: Foundation & Project Initialization (Complete)

- [x] Establish project identity, agent-first design philosophy, and ecosystem boundaries
- [x] Inspect NDA shared analysis core (`src/index.js`) and document integration strategy
- [x] Preserve `FOR_AGENTS/` as read-only authoritative reference
- [x] Configure `LOCAL_CONTEXT.md` (git-ignored) and `LOCAL_CONTEXT.example.md`
- [x] Establish `AGENTS.md`, `README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `LICENSE`, and `docs/`
- [x] Add minimal `package.json` and offline foundation tests (`tests/foundation.test.js`)

## Milestone 1: CLI Core, Contract & Single-File Analysis (Complete)

- [x] Define CLI entry point, argument parser, and standardized exit-code contract
- [x] Implement NDA shared-core adapter without hardcoding local paths
- [x] Implement single-file analysis and diagnostics command with deterministic `--format json` and human-readable output
- [x] Add unit and failure-case tests for CLI contracts and exit codes
- [x] Add `version`, `doctor`, and `help` commands, the CLI contract document, and spawned-process contract tests

## Milestone 2: Workspace & `Nirqoba.toml` Analysis (Complete)

- [x] Expose NDA's `createWorkspaceAnalyzer` / `analyzeWorkspace` through CLI workspace commands
- [x] Support project-root discovery, module resolution diagnostics, and cross-file visibility reporting
- [x] Add multi-file fixture tests including Windows path normalization

## Milestone 3: Rule Metadata & Safe Fix Automation (Complete)

- [x] Expose `RULE_REGISTRY` metadata and diagnostic explanations via CLI
- [x] Add explicit, opt-in quick-fix application with `--dry-run` / diff preview and edit validation

## Milestone 4: Packaging & Distribution (Complete)

- [x] Extract the shared analysis core into a standalone package so NCA does not depend on the `nirqoba-dev-assist` VS Code extension package
- [x] Verify cross-platform standalone CLI execution and release packaging
- [x] Add build-time packaging modules (`src/packaging/`) for require-graph extraction, output safety, deterministic tarballs, standalone bundling, and bundle verification
- [x] Add packaging scripts (`pack:core`, `pack:standalone`, `verify:standalone`) with structured JSON output and explicit overwrite protection
- [x] Add offline standalone CLI, packaging, script, and opt-in real NDA packaging integration tests
- [x] Add cross-platform CI workflow and packaging and release documentation

## Milestone 5: Agent Workflow Commands (In Progress)

- [ ] Expose the shared core hover surface through `nca hover <file> --line <line> --column <column>` with one-based CLI coordinates and deterministic JSON and text output
- [ ] Expose `Nirqoba.toml` manifest inspection through `nca manifest [path]` using the shared core project-root lookup and manifest parser
- [ ] Report manifest metadata, dependency paths, build and binary configuration, and parser diagnostics without synthesizing manifest data
- [ ] Add offline command, formatting, routing, spawned-process, and failure-case tests plus opt-in real-core hover and manifest coverage
- [ ] Update the CLI contract, README, architecture, development, and changelog documentation

## Milestone 6: Release Automation & Hardening (Planned)

- [ ] Add a deterministic release readiness check covering package metadata, CLI entry points, version consistency, and documentation presence
- [ ] Add npm packaging smoke verification that inspects the published file set without network access
- [ ] Add a tag-driven release workflow that runs the offline suite and release checks without publishing credentials
- [ ] Extend release documentation, changelog, and tests for the release automation layer
