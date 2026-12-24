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

1. **Local development (current milestone):** Reference the local NDA checkout privately in `LOCAL_CONTEXT.md` (git-ignored) and pass its entry point via the `NCA_NDA_CORE_PATH` environment variable (or local `npm link` when developing locally).
2. **Future CLI & distribution milestones:** Keep NCA standalone rather than depending on the `nirqoba-dev-assist` VS Code extension package directly. Extract the shared analysis core into a standalone package consumed by both NDA and NCA, with explicit error reporting if the core cannot be resolved.

## 4. NCA Layering (Milestones 1 and 2 Implemented)

NCA stays thin and modular around the shared core:

- **CLI entry & command router (`bin/nca.js`, `src/cli/`):** Tokenizes arguments, parses options from explicit specs, renders help, routes commands, enforces stdout/stderr separation, and maps outcomes to stable exit codes.
- **Core resolver & adapter (`src/core/`):** Resolves the shared core with deterministic precedence (`--core-path`, `NCA_NDA_CORE_PATH`, installed package, bundled vendor copy), validates its exported surface and schema version, and wraps calls with structured core errors. No local machine path is hardcoded.
- **Commands (`src/commands/`):** `analyze` performs single-file analysis with rule overrides and `--fail-on`; `workspace` performs workspace analysis with root discovery, module resolution, dependency graph, cross-file visibility reporting, and `--fail-on`; `doctor` reports core resolution and capability health; `version` reports tool and runtime metadata.
- **Output formatters (`src/format/`):** Emit versioned, fixed-order JSON envelopes for programmatic consumers and concise human-readable text for terminal users, including grouped workspace diagnostics and dependency summaries.
- **Safe edit runner (planned for Milestone 3):** Apply `applyEdits` / `validateEdits` only when explicitly requested, with dry-run and diff preview support.
- **Workspace layer (`src/workspace/`):** Resolves workspace roots with the shared core's `findProjectRoot`, runs `createWorkspaceAnalyzer` / `indexWorkspace` through the adapter, and builds deterministic reports covering manifest metadata, sorted files and imports, dependency graph edges, cross-file visibility, and diagnostics summaries. Display paths are normalized to forward slashes for Windows-safe output.

The detailed command, exit-code, and JSON envelope contract lives in [CLI_CONTRACT.md](CLI_CONTRACT.md).
