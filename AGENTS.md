# AGENTS.md: Working on NCA (Nirqoba Coding Assistance)

This file defines mandatory rules, architectural boundaries, and workflow conventions for coding agents and contributors working on **NCA (Nirqoba Coding Assistance)**.

## 1. Authoritative References (Read First)

Before modifying code or documentation, inspect:

1. `FOR_AGENTS/CODING_AGENTS.md`: 21 non-negotiable Nirqoba syntax rules and canonical templates.
2. `FOR_AGENTS/SYNTAX_GUIDELINES.md`: Complete Nirqoba language reference, EBNF grammar, stdlib, and `NRQxxxx` diagnostic catalog.
3. `FOR_AGENTS/DESIGN.md`: Nirqoba brand identity, color tokens, and copy rules (including: write `Nirqoba` or `NIRQOBA` in plain text, and do not use em dashes in Nirqoba copy).
4. `docs/PROJECT_CONTEXT.md`: Ecosystem boundaries, design philosophy, and milestone scope.
5. `docs/ARCHITECTURE.md`: NCA architecture and NDA shared analysis core integration.
6. `docs/DEVELOPMENT.md`: Local setup, testing, and Windows PowerShell workflow.
7. `LOCAL_CONTEXT.md` (local only, git-ignored): Machine-specific paths such as the local **Nirqoba Dev Assist (NDA)** repository.

## 2. Critical Rule: `FOR_AGENTS/` Is Read-Only

The `FOR_AGENTS/` directory contains authoritative project-specific reference materials.

- **MUST NOT** modify, rename, move, delete, overwrite, or reformat anything inside `FOR_AGENTS/`.
- **MUST NOT** write generated documentation or build outputs into `FOR_AGENTS/`.
- If two instructions conflict, document the conflict explicitly and follow the more authoritative instruction rather than silently resolving it.

## 3. Private Local Configuration Rules

- `LOCAL_CONTEXT.md` is private and ignored by Git (`.gitignore`).
- **NEVER** commit, force-add (`git add -f`), or stage `LOCAL_CONTEXT.md`.
- **NEVER** copy machine-specific absolute paths from `LOCAL_CONTEXT.md` into committed source code, tests, CI workflows, or public documentation.
- **NEVER** store secrets, tokens, passwords, or private keys in `LOCAL_CONTEXT.md` or any repository file.
- Use `LOCAL_CONTEXT.example.md` (placeholders only) if a public template is needed.

## 4. Non-Negotiable Architecture Rules

1. **Reuse NDA's shared analysis core:** NCA must consume the pure-JavaScript public API exposed by NDA's `src/index.js`.
2. **Never duplicate language engines:** Do not copy or reimplement the tokenizer, parser, semantic analyzer, HMMM/CDMM memory analyzer, FFI analyzer, or diagnostic engine inside NCA.
3. **Clear product separation:**
   - **Nirqoba:** Programming language and compiler.
   - **NDA (Nirqoba Dev Assist):** VS Code extension and host of the shared analysis core.
   - **NCA (Nirqoba Coding Assistance):** Standalone, agent-first CLI consuming the shared analysis core.
4. **Offline-first & minimal dependencies:**
   - Do not introduce network requests (`http`, `https`, `fetch`, `WebSocket`) into core analysis workflows.
   - Prefer Node.js built-ins; do not add runtime `dependencies` without clear justification.
5. **Preserve compatibility:** Do not break NDA's public API or VS Code isolation (`vscode` imports belong exclusively in NDA).
6. **Truthfulness:** Never claim a capability, command, or compiler guarantee that the shared core or compiler does not actually provide.

## 5. Agent-First CLI Design Rules

When implementing CLI commands in future milestones:

- **Machine-first, not machine-only:** Prioritize structured, predictable JSON output while keeping human-readable terminal output clean and practical.
- **Deterministic behavior:** Identical inputs and flags must produce identical outputs and field ordering where practical.
- **Clear execution contracts:** Document and preserve stable JSON schemas, exit codes, stdout/stderr separation, and error structures.
- **Context efficiency:** Avoid redundant prose or noisy output in programmatic modes.
- **Safe automation:** Never silently modify files or perform destructive actions; require explicit flags for write/fix operations.

## 6. Engineering & Git Standards

- **Runtime:** Node.js `>= 20.0.0`, CommonJS (`'use strict'`).
- **Testing:** Use `node:test` and `node:assert/strict` in `tests/`. Test failure cases as well as success cases, and verify Windows path handling. Never claim tests pass without running them.
- **Git commits:** Use focused conventional commits (`feat:`, `docs:`, `test:`, `chore:`). Do not add AI co-author trailers. Keep the working tree clean of untracked artifacts or private files.
