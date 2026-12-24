# Roadmap: NCA (Nirqoba Coding Assistance)

This roadmap tracks the planned milestones for NCA. Milestones 0, 1, 2, and 3 are complete; Milestone 4 is the next planned milestone and is not yet implemented.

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

## Milestone 4: Packaging & Distribution (Next)

- [ ] Extract the shared analysis core into a standalone package so NCA does not depend on the `nirqoba-dev-assist` VS Code extension package
- [ ] Verify cross-platform standalone CLI execution and release packaging
