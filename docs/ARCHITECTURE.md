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

## 4. Planned NCA Layering (Future Milestones)

When CLI implementation begins, NCA should remain thin and modular:

- **CLI entry & command router:** Parse arguments deterministically, validate flags, and map results to stable exit codes.
- **Core adapter:** Load NDA's `src/index.js`, invoke single-file or workspace analysis, and normalize any adapter-level error handling.
- **Output formatters:** Emit versioned, deterministic JSON for programmatic consumers (primary) and concise human-readable text for terminal users.
- **Safe edit runner:** Apply `applyEdits` / `validateEdits` only when explicitly requested by the user/agent, with dry-run support.
