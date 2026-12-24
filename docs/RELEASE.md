# Packaging and Release Guide: NCA (Nirqoba Coding Assistance)

This guide explains how to prepare a standalone NCA package and release bundle from a local checkout of **NCA** and a local checkout of **Nirqoba Dev Assist (NDA)**. Packaging runs offline, uses only Node.js built-ins, and never commits shared-core source code into the NCA repository.

## 1. Why Packaging Exists

NCA consumes the pure-JavaScript **Shared Nirqoba Analysis Core** hosted in NDA at `src/index.js`. Shipping NCA as a standalone tool must not require installing the `nirqoba-dev-assist` VS Code extension package or having NDA available on the end user's machine.

At build time, NCA:

1. Traces the shared core's relative `require` graph from the supplied core entry point.
2. Extracts only that reachable pure-JavaScript closure into a standalone core package (`@nirqoba/analysis-core` by default) with regenerated `package.json`, a content manifest, and an optional entry shim.
3. Rejects `vscode` imports, missing relative dependencies, dependencies outside the core package root, and external package dependencies.
4. Builds a standalone CLI bundle that vendors the extracted core under `vendor/analysis-core` and records every bundled file with a SHA-256 hash.
5. Optionally writes a deterministic release tarball and verifies the result, including a bundled `doctor` run with core path overrides removed.

Generated output goes into git-ignored build directories (`dist/` and `/vendor/`). No NDA source files, local paths, or generated artifacts are committed.

## 2. Prerequisites

- **Node.js** `>= 20.0.0`
- **Git**
- A local **NCA** checkout
- A local **NDA** checkout with `package.json`, a readable shared core entry (`src/index.js`), and a license file if present

Packaging scripts require the shared core location at run time from either `--core-path <path>` or the `NCA_NDA_CORE_PATH` environment variable. The option takes precedence over the environment. Scripts never embed machine-specific paths and do not hardcode a default NDA location.

```powershell
$env:NCA_NDA_CORE_PATH = "path\to\Nirqoba Dev Assist\src\index.js"
```

The path may point to the core entry file or to the directory/package root that contains it. NCA resolves files directly and probes directories for `index.js`, `src/index.js`, then `src/core/analysisCore.js`.

## 3. Packaging Commands

All packaging scripts share the same conventions:

- Long options only: `--flag value` or `--flag=value`.
- Boolean flags accept no value (true) or `--flag=true` / `--flag=false`.
- Positional arguments are rejected.
- `--help` / `-h` prints usage and exits `0`.
- `--json` prints `{ "ok": true, "script": "<name>", "data": { ... } }` or `{ "ok": false, "script": "<name>", "error": { "code", "message", "details" } }` on stdout.
- Human output goes to stdout; human errors go to stderr.
- Exit codes: `0` success, `1` packaging failure, `2` usage error (including a missing core path source).

### 3.1 Extract the Shared Core (`pack-core`)

```powershell
npm run pack:core -- --core-path "path\to\Nirqoba Dev Assist\src\index.js"
npm run pack:core -- --out dist\analysis-core --tarball dist\analysis-core.tgz --json
```

| Option | Description |
|---|---|
| `--core-path <path>` | Shared core entry file or package root. Defaults to `NCA_NDA_CORE_PATH`. |
| `--out <dir>` | Output package directory. Default: `dist/analysis-core`. |
| `--tarball <path>` | Also write a deterministic release tarball (format follows npm package tarballs: top-level `package/` prefix). |
| `--force` | Replace an existing output directory. Without it, an existing output fails with `NCA_PACKAGE_OUTPUT_EXISTS` and is left untouched. |
| `--json` | Print structured JSON output. |
| `--help`, `-h` | Print usage and exit `0`. |

Core package layout:

```text
dist/analysis-core/
  package.json              # Generated name, version, license, main, engines
  nca-core-manifest.json    # schemaVersion, name, version, entry, coreEntry, sourcePackage, files[]
  index.js                  # Generated shim when the core entry is not index.js or src/index.js
  <reachable core source>   # Relative require closure, preserving original paths
  LICENSE                   # Copied from the source package when present
```

`package.json` is regenerated deterministically with the package name defaulting to `@nirqoba/analysis-core`, the source package version, the source license (or `UNLICENSED`), the resolved `main`, and a `node` engines range. The source `package.json` itself, extension code, tests, and `node_modules` are never copied.

`nca-core-manifest.json` records every file in the output package with its byte length and SHA-256 hash, sorted by path. If the core reads its own `package.json` at runtime, `requiresSourcePackageJson` is `true` and the generated `package.json` is included in the manifest.

### 3.2 Build the Standalone Bundle (`pack-standalone`)

```powershell
npm run pack:standalone -- --core-path "path\to\Nirqoba Dev Assist\src\index.js"
npm run pack:standalone -- --out dist\nirqoba-coding-assistance --tarball dist\nirqoba-coding-assistance-0.3.0.tgz --json
```

| Option | Description |
|---|---|
| `--core-path <path>` | Shared core entry file or package root. Defaults to `NCA_NDA_CORE_PATH`. |
| `--out <dir>` | Output bundle directory. Default: `dist/nirqoba-coding-assistance`. |
| `--tarball <path>` | Also write a deterministic release tarball. |
| `--force` | Replace an existing output directory. |
| `--json` | Print structured JSON output. |
| `--help`, `-h` | Print usage and exit `0`. |

Bundle layout:

```text
dist/nirqoba-coding-assistance/
  package.json                  # Generated: no scripts or devDependencies, adds "vendor" to files
  nca-bundle-manifest.json      # schemaVersion, name, version, entry, core summary, files[]
  bin/nca.js                    # Executable CLI entry
  src/                          # CLI runtime copied from package.json "files"
  README.md, CHANGELOG.md, LICENSE
  vendor/analysis-core/         # Extracted standalone core package
    package.json
    nca-core-manifest.json
    index.js (when shimmed) or src/index.js
```

The bundler copies only the CLI runtime entries listed in NCA's `package.json` `files` array. It skips `package.json`, the bundle manifest, and `vendor`, rejects runtime `dependencies` and `optionalDependencies`, requires `bin/nca.js` in the copied runtime, and writes a deterministic bundle `package.json` that adds `vendor` to `files`. The CLI resolves the vendored core automatically through its built-in bundled candidates (`vendor/analysis-core/index.js` and `vendor/analysis-core/src/index.js`).

`nca-bundle-manifest.json` records every bundle file except the manifest itself with sorted paths, byte lengths, and SHA-256 hashes, plus the core summary fields (`name`, `version`, `path`, `entry`, `coreEntry`, `sourcePackage`, `requiresSourcePackageJson`, `licenseFile`, `manifest`).

### 3.3 Verify a Bundle (`verify-standalone`)

```powershell
npm run verify:standalone -- --dir dist\nirqoba-coding-assistance
npm run verify:standalone -- --dir dist\nirqoba-coding-assistance --doctor --json
```

| Option | Description |
|---|---|
| `--dir <dir>` | Standalone bundle directory to verify. Default: `dist/nirqoba-coding-assistance`. |
| `--doctor` | Also spawn the bundled CLI `doctor --format json` with `NCA_NDA_CORE_PATH` and `NODE_PATH` removed. |
| `--json` | Print structured JSON output. |
| `--help`, `-h` | Print usage and exit `0`. |

Verification confirms:

- The directory exists and contains a valid `nca-bundle-manifest.json` with the expected schema version, package name, version, entry, and core summary.
- The actual file set matches the manifest exactly, with no missing files, extra files, symlinks, or hash mismatches.
- `package.json` metadata agrees with the bundle manifest, runtime dependencies are absent, and the declared `bin` entry exists.
- The core manifest at `vendor/analysis-core/nca-core-manifest.json` matches the core summary and lists the same hashed files.
- With `--doctor`, the bundled CLI exits `0`, reports healthy, and resolves the shared core with `source: "bundled"`.

Tampering with any bundled file, missing files, or extra files fail with `NCA_PACKAGE_VERIFY_FAILED` and exit code `1`.

## 4. Running the Standalone Bundle

No installation or `NCA_NDA_CORE_PATH` is required once a bundle is built:

```powershell
node dist\nirqoba-coding-assistance\bin\nca.js doctor --format json --pretty
node dist\nirqoba-coding-assistance\bin\nca.js analyze path\to\file.nrqba --format json
node dist\nirqoba-coding-assistance\bin\nca.js workspace . --format json
```

When installed as a package, the bundle's `bin` entry is available as `nca`. If an explicit `--core-path` or `NCA_NDA_CORE_PATH` value is set, NCA still honors the documented resolution precedence and uses that core instead of the bundled copy. `doctor` reports `core.source` as `bundled`, `package`, `env`, or `option` so the active source is explicit.

## 5. Deterministic Tarballs

Tarballs produced by `--tarball` and `writePackageTarball` are deterministic ustar archives compressed with gzip:

- Entries are sorted by path and prefixed with `package/` by default.
- File mtime, uid, gid, and gzip header mtime are fixed; gzip OS byte is fixed.
- Files with a `#!` shebang receive mode `0755`; other files receive `0644`.
- Entry paths are validated as safe relative paths and checked against portable ustar name limits.

Building the same inputs twice produces byte-identical tarballs and manifests. The JSON summary reports the tarball path, byte count, SHA-256 hash, and file count.

## 6. Safety Rules

- **No accidental overwrite:** Existing non-empty output directories fail with `NCA_PACKAGE_OUTPUT_EXISTS` unless `--force` is passed. Without it, NCA fails before removing or writing anything.
- **No unsafe output locations:** The extractor and bundler refuse to write output inside or equal to the core source package root, at an ancestor of the core source package root, inside or equal to the NCA package root for standalone output, or inside bundled runtime paths such as `bin`, `src`, or `vendor`.
- **No external runtime dependencies:** Core extraction accepts only relative `require` calls that stay inside the core package root. Non-relative requires other than Node.js built-ins fail with `NCA_PACKAGE_UNSUPPORTED_DEPENDENCY`. The bundle rejects `dependencies` and `optionalDependencies`.
- **No VS Code coupling:** The shared core closure must not require `vscode`; extraction rejects any `vscode` require with `NCA_PACKAGE_UNSUPPORTED_DEPENDENCY`.
- **No silent mutation:** Verification never modifies a bundle. Packaging writes only when executed explicitly.

## 7. Real NDA Integration Tests

Offline tests use the mock core at `tests/fixtures/mock-core.js` and temporary fake core packages. Real NDA packaging integration tests are opt-in and skip when `NCA_NDA_CORE_PATH` is unset:

```powershell
$env:NCA_NDA_CORE_PATH = "path\to\Nirqoba Dev Assist\src\index.js"
node --test tests/nda-packaging-integration.test.js
```

These tests derive the NDA package root from the configured entry point, extract the real shared core closure, assert that no extracted JavaScript file requires `vscode`, compare core metadata and rule registry keys with the source core, build and verify a real standalone bundle, run its bundled `doctor` with a clean environment, and inspect the release tarball contents.

Run the complete test suite with and without the real core:

```powershell
npm test
$env:NCA_NDA_CORE_PATH = "path\to\Nirqoba Dev Assist\src\index.js"
npm test
```

## 8. Packaging Error Codes

Packaging scripts reuse the CLI error envelope conventions where relevant, but packaging failures use `NCA_PACKAGE_*` codes rather than CLI command error kinds:

| Code | Meaning |
|---|---|
| `NCA_PACKAGE_ERROR` | Generic packaging failure. |
| `NCA_PACKAGE_ENTRY_NOT_FOUND` | The configured core entry point does not exist. |
| `NCA_PACKAGE_CORE_NOT_FOUND` | The core entry point could not be resolved from the supplied path. |
| `NCA_PACKAGE_READ_FAILED` | A source file could not be read. |
| `NCA_PACKAGE_DEPENDENCY_NOT_FOUND` | A relative `require` target does not exist. |
| `NCA_PACKAGE_DEPENDENCY_OUTSIDE_ROOT` | A relative `require` escapes the core package root. |
| `NCA_PACKAGE_UNSUPPORTED_DEPENDENCY` | A non-built-in external dependency or `vscode` import was found. |
| `NCA_PACKAGE_SOURCE_INVALID` | `package.json`, CLI `files`, or source metadata is invalid or incomplete. |
| `NCA_PACKAGE_OUTPUT_INVALID` | The requested output location is unsafe or unavailable. |
| `NCA_PACKAGE_OUTPUT_EXISTS` | The output directory exists and `--force` was not supplied. |
| `NCA_PACKAGE_WRITE_FAILED` | Writing a packaged file or tarball failed. |
| `NCA_PACKAGE_DIRECTORY_NOT_FOUND` | A directory to archive does not exist. |
| `NCA_PACKAGE_ARCHIVE_INVALID` | Archive input or structure is unsafe or malformed. |
| `NCA_PACKAGE_VERIFY_FAILED` | Bundle or doctor verification failed. |
| `NCA_SCRIPT_USAGE` | Invalid script flags or missing core path source. |
| `NCA_SCRIPT_ERROR` | Unexpected script error without a structured code. |

## 9. Release Checklist

1. Confirm `npm test` passes offline.
2. Set `NCA_NDA_CORE_PATH` to your local NDA `src/index.js` and confirm `npm test` passes with real-core tests enabled.
3. Choose the release version in `package.json` and `CHANGELOG.md`.
4. Build the standalone bundle and tarball:
   ```powershell
   npm run pack:standalone -- --out dist\nirqoba-coding-assistance --tarball dist\nirqoba-coding-assistance-<version>.tgz --force --json
   ```
5. Verify the bundle including the bundled doctor:
   ```powershell
   npm run verify:standalone -- --dir dist\nirqoba-coding-assistance --doctor --json
   ```
6. Run the bundle from outside the repository with no core environment variables and confirm `doctor` reports `source: "bundled"`.
7. Record the tarball SHA-256 hash from the `pack:standalone` JSON output alongside the release.
8. Confirm `git status` contains no generated `dist/` or `vendor/` artifacts and no private files.
