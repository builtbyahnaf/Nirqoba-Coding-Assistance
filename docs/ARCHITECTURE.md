# Architecture: NCA (Nirqoba Coding Assistance)

## 1. Architectural Principle

NCA is a standalone, offline-first CLI that **consumes** the pure-JavaScript **Shared Nirqoba Analysis Core** hosted in **Nirqoba Dev Assist (NDA)** via `src/index.js`.

Non-negotiable boundaries:

1. **No duplicated language engine:** NCA must never copy or reimplement NDA's tokenizer, parser, semantic analyzer, HMMM/CDMM memory analyzer, FFI analyzer, or diagnostic engine.
2. **VS Code isolation:** All `vscode` API usage stays inside NDA (`src/extension.js` and provider adapters). NCA only imports NDA's pure-JS `src/index.js` surface.
3. **CLI behavior isolation:** Argument parsing, exit codes, stdout/stderr formatting, and CLI-specific workflows live exclusively inside NCA.
4. **Offline & minimal dependencies:** Prefer Node.js built-ins (`node:fs`, `node:path`, `node:test`). Do not introduce network calls into core analysis.

## 2. Verified NDA Shared Core API (`src/index.js`)

Inspection of NDA's `src/index.js` (`src/core/analysisCore.js` + `src/workspace/index.js`) confirms a pure CommonJS (`'use strict'`) API with zero runtime dependencies and zero `vscode` imports:

- **Metadata:** `SCHEMA_VERSION` (`1`), `LANGUAGE_VERSION` (`'0.996-prerelease'`), `PACKAGE_VERSION`
- **Single-file analysis:** `analyzeFile(source, options)`, `diagnoseSource(source, options)`, `analyzeSemantics`, `analyzeMemory`, `analyzeFfi`
- **Diagnostics & rules:** `Severity`, `RULE_REGISTRY`, `getRuleMetadata`
- **Quick fixes & hover:** `getFixesForDiagnostic`, `getFixAllAction`, `applyEdits`, `validateEdits`, `formatHoverForDiagnostic`, `getHoversAtPosition`
- **Workspace & `Nirqoba.toml`:** `parseNirqobaToml`, `IGNORED_DIRS`, `findProjectRoot`, `discoverNirqobaFiles`, `STDLIB_MODULES`, `normalizePath`, `computeModuleIdentity`, `WorkspaceAnalyzer`, `createWorkspaceAnalyzer`, `analyzeWorkspace`

### Current Core Constraints & Limitations

- NCA targets Nirqoba `1.0-stable` (per `FOR_AGENTS/CODING_AGENTS.md` and `FOR_AGENTS/SYNTAX_GUIDELINES.md`). However, NDA's `analysisCore.js` currently reports `LANGUAGE_VERSION: '0.996-prerelease'`. Until NDA's shared core is updated to `1.0-stable`, NCA must report the core's actual `languageVersion` and not claim `1.0-stable` parity beyond what the core implements.
- Single-file `analyzeFile` does not resolve external module symbols without workspace indexing.
- Full type-compatibility checking, definite-assignment (`NRQ3020`), CFG borrow-lifetime checking (`NRQ3033`), and target ABI byte-offset layout (`--emit=layout`) are deferred to the Nirqoba compiler.

## 3. Shared-Core Integration Strategy

To avoid copying NDA source files or committing machine-specific paths:

1. **Local development:** Reference the local NDA checkout privately in `LOCAL_CONTEXT.md` (git-ignored) and pass its entry point via the `NCA_NDA_CORE_PATH` environment variable or `--core-path` option.
2. **Build-time standalone packaging:** Extract the pure-JavaScript shared core from a supplied local NDA checkout into a standalone package during packaging, without committing NDA source into the NCA repository. The extractor follows only the core's relative `require` closure, rejects `vscode` and external runtime dependencies, regenerates deterministic package metadata, and records content hashes in `nca-core-manifest.json`. The standalone bundler vendors that extracted core under `vendor/analysis-core` and records every bundle file in `nca-bundle-manifest.json`.
3. **Runtime resolution:** At runtime NCA resolves the shared core deterministically: `--core-path`, `NCA_NDA_CORE_PATH`, installed `@nirqoba/analysis-core` (legacy `nirqoba-analysis-core`), then the bundled vendor copy. Explicit paths never fall back to later candidates, and `doctor` reports which source was used (`option`, `env`, `package`, or `bundled`). Built standalone bundles therefore run offline with zero core environment configuration and no dependency on the `nirqoba-dev-assist` VS Code extension package.

Packaging output goes only to git-ignored build directories (`dist/`, `/vendor/`). Existing output is never replaced without `--force`, and unsafe output locations (inside or containing source roots, or inside bundled runtime paths) are rejected. Release tarballs are deterministic ustar archives with fixed metadata and hashes. See [RELEASE.md](RELEASE.md) for the packaging contract.

## 4. NCA Layering (Milestones 1, 2, 3, and 4 Implemented)

NCA stays thin and modular around the shared core:

- **CLI entry & command router (`bin/nca.js`, `src/cli/`):** Tokenizes arguments, parses options from explicit specs, renders help, routes commands, enforces stdout/stderr separation, and maps outcomes to stable exit codes.
- **Core resolver & adapter (`src/core/`):** Resolves the shared core with deterministic precedence (`--core-path`, `NCA_NDA_CORE_PATH`, installed package, bundled vendor copy), validates its exported surface and schema version, and wraps calls with structured core errors. No local machine path is hardcoded. The adapter exposes fix lookup, edit validation, edit application, and rule metadata helpers, and resolves the core's rule registry for metadata and code validation.
- **Commands (`src/commands/`):** `analyze` performs single-file analysis with rule overrides and `--fail-on`; `workspace` performs workspace analysis with root discovery, module resolution, dependency graph, cross-file visibility reporting, and `--fail-on`; `rules` exposes `list` (category and severity filters) and `show <code>` metadata read directly from the shared core registry; `fix` previews or applies safe fixes with `--dry-run`, `--apply`, `--code`, `--rule`, and `--target`; `doctor` reports core resolution and capability health; `version` reports tool and runtime metadata.
- **Output formatters (`src/format/`):** Emit versioned, fixed-order JSON envelopes for programmatic consumers and concise human-readable text for terminal users, including grouped workspace diagnostics, dependency summaries, aligned rule metadata rows, fix plans, and readable diffs.
- **Rule metadata helpers (`src/core/rulesMetadata.js`):** Normalize core `RULE_REGISTRY` entries into fixed-field metadata objects, validate category and severity filters against the core's exposed values, filter and sort rule lists deterministically, and build stable unknown-rule errors without synthesizing metadata.
- **Safe edit runner and fix planner (`src/fix/`):** Collects only fixes marked `safe` with validated edits, requests the core's `getFixAllAction` for multi-fix plans with a deterministic fallback, validates aggregate edits through `validateEdits`, applies changes through `applyEdits`, and produces deterministic unified diffs. Writes are explicit (`--apply` only) and use a safe UTF-8 file writer that reports structured `NCA_FILE_WRITE_FAILED` errors.
- **Workspace layer (`src/workspace/`):** Resolves workspace roots with the shared core's `findProjectRoot`, runs `createWorkspaceAnalyzer` / `indexWorkspace` through the adapter, and builds deterministic reports covering manifest metadata, sorted files and imports, dependency graph edges, cross-file visibility, and diagnostics summaries. Display paths are normalized to forward slashes for Windows-safe output.
- **Packaging layer (`src/packaging/`, `scripts/`):** A build-time module set (not CLI commands) that extracts the standalone shared core (`extractCore.js`), scans relative require graphs with dependency rejection (`requireGraph.js`), guards output locations and explicit overwrite (`output.js`), writes deterministic tarballs and reads archive entries (`archive.js`), bundles the CLI runtime with the vendored core (`bundle.js`), and verifies bundle manifests, hashes, and bundled doctor execution (`verify.js`). Shared script argument handling, help, JSON output, and exit codes live in `scripts/lib/scriptCli.js`; user-facing build entries are `scripts/pack-core.js`, `scripts/package-standalone.js`, and `scripts/verify-standalone.js`.

The detailed command, exit-code, and JSON envelope contract lives in [CLI_CONTRACT.md](CLI_CONTRACT.md). The packaging and release workflow lives in [RELEASE.md](RELEASE.md).
