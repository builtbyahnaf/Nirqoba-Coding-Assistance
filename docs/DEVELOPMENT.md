# Development Guide

## Prerequisites

- **Node.js:** `>= 20.0.0` (CommonJS `'use strict'`, built-in `node:test` runner)
- **Git:** For version control and ignore verification
- **Local NDA checkout:** Required when running shared-core integration checks

## Local Environment Setup

1. Clone the NCA repository.
2. Copy `LOCAL_CONTEXT.example.md` to `LOCAL_CONTEXT.md`:
   ```powershell
   Copy-Item LOCAL_CONTEXT.example.md LOCAL_CONTEXT.md
   ```
3. Edit `LOCAL_CONTEXT.md` with your local path to **Nirqoba Dev Assist (NDA)**.
4. Verify Git ignores `LOCAL_CONTEXT.md`:
   ```powershell
   git check-ignore -v LOCAL_CONTEXT.md
   ```
   Never force-add `LOCAL_CONTEXT.md` or copy its paths into committed files.

## Running Tests

Run the offline foundation test suite:

```powershell
npm test
```

To include the local NDA shared-core integration smoke test, set `NCA_NDA_CORE_PATH` in your PowerShell session:

```powershell
$env:NCA_NDA_CORE_PATH = "path\to\Nirqoba Dev Assist\src\index.js"
npm test
```

## Engineering Conventions

- **Zero runtime dependencies:** Prefer Node.js built-ins. Do not add `dependencies` without clear justification.
- **Windows compatibility:** Use `node:path` rather than hardcoded `/` or `\` separators. Test on Windows PowerShell.
- **Test failure cases:** Verify invalid inputs, missing files, and error exit paths as well as success cases.
- **Keep `FOR_AGENTS/` untouched:** Treat `FOR_AGENTS/` as strictly read-only.
- **Git hygiene:** Use conventional commits (`feat:`, `docs:`, `test:`, `chore:`) and never add AI co-author trailers.
