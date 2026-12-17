# Project Context: NCA (Nirqoba Coding Assistance)

## Identity

- **Project Name:** NCA (Nirqoba Coding Assistance)
- **Project Type:** Standalone command-line developer tool
- **Language Ecosystem:** Nirqoba (`.nrqba`, targeting `1.0-stable`)
- **Primary Audience:** Coding agents, AI models, IDE/tool integrations, CI pipelines, and human developers
- **Licensing:** MIT License for NCA software; Nirqoba brand assets (`FOR_AGENTS/logo/`) are under copyright (no replication).

## Ecosystem Boundaries

- **Nirqoba:** The programming language and native compiler (`nirqoba`).
- **NDA (Nirqoba Dev Assist):** The VS Code extension for Nirqoba, which hosts the pure-JavaScript **Shared Nirqoba Analysis Core** (`src/index.js`).
- **NCA (Nirqoba Coding Assistance):** The standalone CLI that exposes NDA's shared analysis core for programmatic and terminal workflows.

NCA does not replace the Nirqoba compiler or the NDA VS Code extension, and it is not an AI chatbot or autonomous coding agent itself.

## Agent-First Design Philosophy

NCA is built for machines to consume, agents to orchestrate, and humans to benefit:

1. **Machine-first, not machine-only:** Programmatic consumers are the primary target, while human terminal ergonomics remain clean and practical.
2. **Structured, versioned JSON:** Commands should emit predictable JSON schemas with stable field names and semantics.
3. **Deterministic execution:** Identical inputs and options produce consistent outputs.
4. **Clear execution contracts:** Commands, flags, stdout, stderr, and exit codes must be explicit and documented.
5. **Agent-friendly diagnostics:** Expose rule IDs, severity, source ranges, explanations, and safe fix edits.
6. **Context efficiency:** Avoid noisy banners or verbose filler in machine-readable output.
7. **Safe automation:** Never silently mutate files or run destructive operations without explicit opt-in.

## Brand & Copy Rules

Per `FOR_AGENTS/DESIGN.md`:

- Always write `Nirqoba` or `NIRQOBA` in plain text, code, URLs, and documentation (never use the Greek Lambda character in plain text).
- Do not use em dashes in Nirqoba copy; use commas, colons, periods, or parentheses.
- Never invent unsupported language features, commands, or benchmarks.
