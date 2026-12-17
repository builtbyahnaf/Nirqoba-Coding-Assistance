# Contributing to NCA (Nirqoba Coding Assistance)

Thank you for contributing to **NCA**. Before submitting changes, please review [AGENTS.md](AGENTS.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Core Principles

1. **Reuse NDA's shared analysis core:** Do not duplicate or reimplement Nirqoba tokenization, parsing, semantic analysis, memory analysis, FFI analysis, or diagnostic rules in NCA.
2. **Keep `FOR_AGENTS/` read-only:** Never modify, rename, move, or delete files inside `FOR_AGENTS/`.
3. **Protect private local config:** Never commit `LOCAL_CONTEXT.md` or copy machine-specific paths into tracked files.
4. **Stay offline and dependency-light:** Prefer Node.js built-ins; do not introduce network requests or unnecessary runtime dependencies.
5. **Design agent-first:** Keep outputs deterministic, machine-readable (JSON), context-efficient, and safe for automation.

## Workflow

1. Fork or branch from `main`.
2. Set up your local `LOCAL_CONTEXT.md` from `LOCAL_CONTEXT.example.md` if testing against a local NDA checkout.
3. Make focused changes with clear tests in `tests/` (including failure cases and Windows path compatibility).
4. Run `npm test` and verify all tests pass.
5. Use conventional commit messages (e.g., `feat:`, `fix:`, `docs:`, `test:`, `chore:`). Do not add AI co-author trailers.
6. Keep documentation (`README.md`, `docs/`, `CHANGELOG.md`) accurate and aligned with implemented behavior.
