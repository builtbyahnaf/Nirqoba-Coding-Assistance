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

## Running the CLI Locally

Run commands directly from the repository without installing:

```powershell
node bin/nca.js --help
node bin/nca.js doctor --format json --pretty
node bin/nca.js analyze src\main.nrqba --core-path "path\to\Nirqoba Dev Assist\src\index.js"
node bin/nca.js workspace . --format json --pretty --core-path "path\to\Nirqoba Dev Assist\src\index.js"
node bin/nca.js rules list --format json --pretty --core-path "path\to\Nirqoba Dev Assist\src\index.js"
node bin/nca.js fix src\main.nrqba --dry-run --core-path "path\to\Nirqoba Dev Assist\src\index.js"
```

Offline tests use `tests/fixtures/mock-core.js` through `--core-path` or `NCA_NDA_CORE_PATH`, so no local NDA checkout is required to run the default suite.

## Running Tests

Run the offline test suite (real-core tests skip when `NCA_NDA_CORE_PATH` is unset):

```powershell
npm test
```

To include the local NDA shared-core integration tests (`tests/foundation.test.js` and `tests/nda-integration.test.js`, which cover `doctor`, single-file analysis, workspace analysis, rule metadata and filtering, and fix preview, filtering, apply, Fix-All, and register-order paths against the real core, plus `tests/nda-packaging-integration.test.js`, which covers real core extraction, standalone bundle verification, bundled doctor execution, and release tarball contents), set `NCA_NDA_CORE_PATH` in your PowerShell session:

```powershell
$env:NCA_NDA_CORE_PATH = "path\to\Nirqoba Dev Assist\src\index.js"
npm test
```

Run a focused test file while iterating:

```powershell
node --test tests/run-cli.test.js
```

Test layout: `tests/args.test.js`, `tests/global-options.test.js`, and `tests/help.test.js` cover parsing and help; `tests/exit-codes.test.js` and `tests/errors-io.test.js` cover the error and IO contract; `tests/core-resolve.test.js` and `tests/core-adapter.test.js` cover shared-core loading; `tests/rules-config.test.js` and `tests/format.test.js` cover overrides and output; `tests/analyze-command.test.js`, `tests/version-doctor.test.js`, `tests/run-cli.test.js`, `tests/cli-spawn.test.js`, and `tests/public-api.test.js` cover commands, routing, process behavior, and package metadata. Workspace tests: `tests/workspace-paths.test.js`, `tests/io-inspect-path.test.js`, and `tests/workspace-root.test.js` cover path normalization and root resolution; `tests/workspace-report.test.js`, `tests/workspace-run.test.js`, and `tests/workspace-text.test.js` cover report shaping, runner failures and disposal, and text formatting; `tests/workspace-command*.test.js` and `tests/workspace-spawn*.test.js` cover the workspace command, routing, help, errors, and spawned-process behavior using the multi-file fixture under `tests/fixtures/workspace/`. Rule tests: `tests/rules-metadata.test.js`, `tests/rules-command.test.js`, `tests/rules-command-errors.test.js`, `tests/rules-cli.test.js`, `tests/rules-text.test.js`, and `tests/rules-spawn.test.js` cover metadata normalization, filtering, command validation, payloads, routing, text output, and spawned behavior. Fix tests: `tests/fix-diff.test.js`, `tests/fix-plan.test.js`, `tests/fix-plan-errors.test.js`, `tests/core-adapter-fixes.test.js`, `tests/io-write-file.test.js`, `tests/fix-command.test.js`, `tests/fix-command-errors.test.js`, `tests/fix-cli.test.js`, `tests/fix-apply-filters.test.js`, `tests/fix-line-endings.test.js`, `tests/fix-unfixable-command.test.js`, `tests/fix-text.test.js`, and `tests/fix-spawn.test.js` cover deterministic diffs, safe fix selection, core edit validation and application, file write failures, option conflicts, code-filtered applies, CRLF and missing final newline handling, text states, and spawned-process behavior. Packaging tests: `tests/packaging-util.test.js`, `tests/packaging-require-graph.test.js`, `tests/packaging-output.test.js`, `tests/packaging-core-extract.test.js`, `tests/packaging-archive.test.js`, `tests/packaging-bundle.test.js`, and `tests/packaging-verify.test.js` cover packaging errors and helpers, require-graph closure and dependency rejection, output safety and overwrite protection, core extraction and manifests, deterministic tarballs, standalone bundling, and bundle verification; `tests/scripts-cli.test.js`, `tests/scripts-pack-core.test.js`, `tests/scripts-package-standalone.test.js`, and `tests/scripts-verify-standalone.test.js` cover the packaging scripts; `tests/standalone-cli.test.js` spawns the bundled CLI offline; and `tests/nda-packaging-integration.test.js` is the opt-in real-core packaging test.

## Packaging and Release Builds

Packaging scripts run offline against a local NDA checkout supplied through `--core-path` or `NCA_NDA_CORE_PATH` and write only to git-ignored build output:

```powershell
npm run pack:core -- --core-path "path\to\Nirqoba Dev Assist\src\index.js"
npm run pack:standalone -- --core-path "path\to\Nirqoba Dev Assist\src\index.js" --tarball dist\nirqoba-coding-assistance.tgz
npm run verify:standalone -- --dir dist\nirqoba-coding-assistance --doctor --json
```

All three scripts support `--help`, `--json`, and long `--flag value` or `--flag=value` options, exit `0` on success, `1` on packaging failure, and `2` on usage errors. Pass `--force` to replace an existing non-empty output directory. See [RELEASE.md](RELEASE.md) for the full packaging and release workflow, bundle layout, deterministic tarball behavior, safety rules, and error codes.

Continuous integration (`.github/workflows/ci.yml`) runs the offline suite on Ubuntu and Windows with Node.js 20 and 22, plus a mock-core `doctor` smoke check.

## Engineering Conventions

- **Zero runtime dependencies:** Prefer Node.js built-ins. Do not add `dependencies` without clear justification.
- **Windows compatibility:** Use `node:path` rather than hardcoded `/` or `\` separators. Test on Windows PowerShell.
- **Test failure cases:** Verify invalid inputs, missing files, and error exit paths as well as success cases.
- **Keep `FOR_AGENTS/` untouched:** Treat `FOR_AGENTS/` as strictly read-only.
- **Git hygiene:** Use conventional commits (`feat:`, `docs:`, `test:`, `chore:`) and never add AI co-author trailers.
