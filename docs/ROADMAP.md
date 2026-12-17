# Roadmap: NCA (Nirqoba Coding Assistance)

This roadmap tracks the planned milestones for NCA. Only Milestone 0 is currently complete; later milestones are planned and not yet implemented.

## Milestone 0: Foundation & Project Initialization (Current)

- [x] Establish project identity, agent-first design philosophy, and ecosystem boundaries
- [x] Inspect NDA shared analysis core (`src/index.js`) and document integration strategy
- [x] Preserve `FOR_AGENTS/` as read-only authoritative reference
- [x] Configure `LOCAL_CONTEXT.md` (git-ignored) and `LOCAL_CONTEXT.example.md`
- [x] Establish `AGENTS.md`, `README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `LICENSE`, and `docs/`
- [x] Add minimal `package.json` and offline foundation tests (`tests/foundation.test.js`)

## Milestone 1: CLI Core, Contract & Single-File Analysis (Planned)

- [ ] Define CLI entry point, argument parser, and standardized exit-code contract
- [ ] Implement NDA shared-core adapter without hardcoding local paths
- [ ] Implement single-file analysis and diagnostics command with deterministic `--format json` and human-readable output
- [ ] Add unit and failure-case tests for CLI contracts and exit codes

## Milestone 2: Workspace & `Nirqoba.toml` Analysis (Planned)

- [ ] Expose NDA's `createWorkspaceAnalyzer` / `analyzeWorkspace` through CLI workspace commands
- [ ] Support project-root discovery, module resolution diagnostics, and cross-file visibility reporting
- [ ] Add multi-file fixture tests including Windows path normalization

## Milestone 3: Rule Metadata & Safe Fix Automation (Planned)

- [ ] Expose `RULE_REGISTRY` metadata and diagnostic explanations via CLI
- [ ] Add explicit, opt-in quick-fix application with `--dry-run` / diff preview and edit validation

## Milestone 4: Packaging & Distribution (Planned)

- [ ] Extract the shared analysis core into a standalone package so NCA does not depend on the `nirqoba-dev-assist` VS Code extension package
- [ ] Verify cross-platform standalone CLI execution and release packaging
