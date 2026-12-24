# CLI Contract: NCA (Nirqoba Coding Assistance)

This document defines the stable execution contract for the `nca` command line interface. It is the reference for coding agents, CI systems, and human contributors when consuming NCA output or exit codes.

## 1. Invocation

```text
nca <command> [options]
```

Running `nca` with no arguments is a usage error. Running `nca --help`, `nca -h`, or `nca help` prints root help and exits `0`. Running `nca --version`, `nca -V`, or `nca version` prints version information and exits `0`.

## 2. Exit Codes

| Code | Name | Meaning |
|---|---|---|
| `0` | `OK` | Command completed with no failing diagnostics and no errors. |
| `1` | `DIAGNOSTICS_FOUND` | Analysis completed and at least one diagnostic met or exceeded the `--fail-on` threshold. |
| `2` | `USAGE_ERROR` | Missing or unknown command, missing or unknown subcommand, unknown option, conflicting options, missing option value, invalid option value, invalid argument count, or unknown rule code. |
| `3` | `IO_ERROR` | A file or directory could not be read, written, or accessed, or a requested path is missing or is not a file or directory. |
| `4` | `CORE_ERROR` | The shared analysis core could not be resolved, loaded, validated, or invoked successfully, including fix planning or edit application failures. Also returned by `doctor` when the environment is unhealthy. |
| `5` | `INTERNAL_ERROR` | Unexpected internal failure not covered by the kinds above. |

Diagnostic exit code `1` is not an error envelope. It is a successful analysis with `ok: false`, `exitCode: 1`, `error: null`, and a populated `data` object.

## 3. Streams

- Normal command output, help text, and JSON output go to stdout.
- In `--format text` (default), expected errors go to stderr as `Error [CODE]: message` lines, with optional `Hint:` and `Tried:` lines. Stdout stays empty for errors.
- In `--format json`, expected errors are emitted as a complete JSON error envelope on stdout and stderr stays empty.
- `--pretty` affects JSON only. `--no-color` disables ANSI colors in text output. `--quiet` suppresses non-essential text output such as file headers, summaries, and "No diagnostics." messages.

## 4. JSON Output Envelope

Every JSON response uses `schemaVersion: 1` and a fixed top-level key order:

```json
{
  "schemaVersion": 1,
  "tool": { "name": "nca", "displayName": "NCA (Nirqoba Coding Assistance)", "version": "0.3.0" },
  "command": "analyze",
  "ok": false,
  "exitCode": 1,
  "core": { "schemaVersion": 1, "languageVersion": "0.996-prerelease", "packageVersion": "0.1.0" },
  "error": null,
  "data": {}
}
```

Field semantics:

- `schemaVersion`: Output envelope schema version. Always `1` for this contract.
- `tool`: Tool name, display name, and package version.
- `command`: Command name, or `null` when no command was recognized.
- `ok`: Boolean equal to `exitCode === 0`.
- `exitCode`: The process exit code the CLI will return.
- `core`: Shared core metadata `{ schemaVersion, languageVersion, packageVersion }`, or `null` when the core was not resolved or not needed.
- `error`: `null` on success and diagnostic-only failures, otherwise `{ code, kind, message, details }`.
- `data`: Command payload; `null` in error envelopes.

Error `kind` is one of `usage`, `io`, `core`, or `internal`. Stable error codes currently include `NCA_MISSING_COMMAND`, `NCA_UNKNOWN_COMMAND`, `NCA_MISSING_SUBCOMMAND`, `NCA_UNKNOWN_SUBCOMMAND`, `NCA_UNKNOWN_OPTION`, `NCA_UNEXPECTED_OPTION`, `NCA_MISSING_OPTION_VALUE`, `NCA_EMPTY_OPTION_VALUE`, `NCA_UNEXPECTED_OPTION_VALUE`, `NCA_INVALID_OPTION_VALUE`, `NCA_MISSING_ARGUMENT`, `NCA_UNEXPECTED_ARGUMENT`, `NCA_CONFLICTING_OPTIONS`, `NCA_UNKNOWN_RULE`, `NCA_FILE_NOT_FOUND`, `NCA_NOT_A_FILE`, `NCA_FILE_ACCESS_FAILED`, `NCA_FILE_READ_FAILED`, `NCA_FILE_WRITE_FAILED`, `NCA_PATH_NOT_FOUND`, `NCA_PATH_ACCESS_FAILED`, `NCA_UNSUPPORTED_PATH`, `NCA_CORE_NOT_FOUND`, `NCA_CORE_LOAD_FAILED`, `NCA_CORE_INVALID_SURFACE`, `NCA_CORE_UNSUPPORTED_SCHEMA`, `NCA_CORE_INVALID_RESULT`, `NCA_CORE_ANALYSIS_FAILED`, `NCA_CORE_FIX_FAILED`, and `NCA_INTERNAL_ERROR`.

JSON text always ends with a newline. Identical inputs, flags, and core behavior must produce identical output.

## 5. Global Options

These options are accepted by every command.

| Option | Type | Description |
|---|---|---|
| `-h`, `--help` | boolean | Print command help and exit `0` without executing the command. |
| `-V`, `--version` | boolean | Print version information and exit `0`. |
| `-f`, `--format <json\|text>` | string | Output format. Default is `text`. |
| `--pretty` | boolean | Pretty-print JSON with two-space indentation. |
| `--color` | boolean | Enable ANSI colors in text output. Default is enabled in text mode. |
| `--no-color` | boolean | Disable ANSI colors in text output. |
| `-q`, `--quiet` | boolean | Suppress non-essential text output. |
| `--core-path <path>` | string | Explicit path to the shared analysis core entry point. |

## 6. Shared Core Resolution

The shared analysis core is resolved deterministically in this order:

1. `--core-path <path>` option.
2. `NCA_NDA_CORE_PATH` environment variable.
3. Installed `@nirqoba/analysis-core` package (legacy fallback name: `nirqoba-analysis-core`).
4. Bundled `vendor/analysis-core/index.js` or `vendor/analysis-core/src/index.js`.

A supplied file path is used directly. A supplied directory is probed for `index.js`, `src/index.js`, then `src/core/analysisCore.js`. If an explicit path or the environment variable is set but not resolvable, NCA fails with `NCA_CORE_NOT_FOUND` and does not fall back to later candidates.

Standalone bundles built with `npm run pack:standalone` vendor an extracted core at `vendor/analysis-core` and resolve it through the bundled candidate step with no core environment configuration. `doctor` reports the active source in `data.core.source` as `option`, `env`, `package`, or `bundled`. Explicit `--core-path` and `NCA_NDA_CORE_PATH` values take precedence over the bundled copy.

The loaded module must expose `SCHEMA_VERSION === 1`, string `LANGUAGE_VERSION` and `PACKAGE_VERSION`, `Severity`, `RULE_REGISTRY`, and the required analysis, rule, fix, hover, manifest, and workspace functions. NCA never duplicates language analysis engines; all language diagnostics come from the shared core.

## 7. Commands

### `analyze`

```text
nca analyze <file> [--rule CODE=SEVERITY]... [--target <id>] [--fail-on <severity>]
```

Analyzes a single `.nrqba` file. Exactly one `<file>` positional is required.

- `--rule <CODE=SEVERITY>`: Repeatable rule severity override. Accepted values are `error`, `warning`, `information`, `hint`, `off`, and aliases such as `warn`, `info`, `none`, and `ignore`. Unknown rule codes are usage errors. The last duplicate override wins, and output keys are sorted deterministically.
- `--target <id>`: Forwarded to the shared analysis core.
- `--fail-on <severity>`: Exit `1` when any diagnostic meets or exceeds the threshold. Accepted values: `error` (default), `warning`, `information`, `hint`, `never`. `never` disables diagnostic failures.

JSON `data` fields: `file` (`path`, `displayPath`), `target`, `ruleOverrides`, `failOn`, `failing`, `summary` (`total`, `error`, `warning`, `information`, `hint`), and `analysis` (the shared core result).

Text output prints the file path, formatted diagnostics with one-based line and column numbers and caret underlines, and a summary line.

### `workspace`

```text
nca workspace [path] [--rule CODE=SEVERITY]... [--target <id>] [--fail-on <severity>]
```

Analyzes a Nirqoba workspace. The optional `[path]` may be a `.nrqba` file or a directory and defaults to the current directory. The workspace root is discovered with the shared core project-root lookup (`Nirqoba.toml`), falling back to the supplied directory or the containing directory of a supplied file when no manifest exists. Missing paths and unsupported path kinds fail with IO error exit code `3` before the shared core is resolved.

- `--rule <CODE=SEVERITY>`: Repeatable rule severity override applied through the shared core, including workspace diagnostic codes such as `NDA_WS_PRIVATE_ACCESS`. Unknown rule codes are usage errors.
- `--target <id>`: Forwarded to the shared analysis core workspace analyzer.
- `--fail-on <severity>`: Exit `1` when any manifest or file diagnostic meets or exceeds the threshold. Accepted values: `error` (default), `warning`, `information`, `hint`, `never`.

All module resolution, cross-file visibility, cyclic import, missing module, and manifest findings come from the shared analysis core. NCA only normalizes paths, applies rule overrides, and shapes the report.

JSON `data` fields:

- `root`: Absolute workspace root path.
- `displayRoot`: Workspace root relative to the current directory using forward slashes, or `.` when the root is the current directory.
- `projectRootFound`: Whether `Nirqoba.toml` project-root discovery succeeded.
- `manifest`: `{ found, path, valid, package, bin, dependencies, dependencyPaths, diagnostics }`. `path` is `Nirqoba.toml` when found and `null` otherwise; `valid` is `null` when no manifest exists.
- `target`: Forwarded target identifier or `null`.
- `ruleOverrides`: Sorted applied rule overrides.
- `failOn`: Normalized failure threshold.
- `failing`: Whether diagnostics met the `--fail-on` threshold.
- `summary`: `{ fileCount, moduleCount, manifestDiagnosticCount, filesWithDiagnostics, diagnostics }`, where `diagnostics` uses the same severity counts as `analyze`.
- `files`: Sorted array of `{ path, moduleName, exports, imports, dependencies, dependents, diagnostics }`. `exports` entries are `{ name, kind, visibility }`; `imports` entries are `{ target, localAlias, status, targetPath, range }`; `dependencies` and `dependents` are sorted display paths.
- `graph`: `{ nodes: [{ path, moduleName }], edges: [{ from, to }] }` sorted by display path.
- `visibility`: `{ modules: [{ path, moduleName, exports }], diagnostics }` filtered to cross-file visibility codes `NDA_WS_PRIVATE_ACCESS` and `NDA_WS_UNRESOLVED_IMPORT_MEMBER`.

All report paths are relative to the workspace root using forward slashes, sorted with locale-independent case-insensitive ordering, and deterministic across runs. Text output prints the workspace, manifest status, diagnostics grouped by file, dependency edges, and counts summary; `--quiet` suppresses headers, dependency edges, and summaries while retaining diagnostics.

### `rules`

```text
nca rules <list|show> [options]
```

Reads rule metadata from the shared analysis core. Metadata is reported exactly as exposed by the core (`RULE_REGISTRY` entries via `getRuleMetadata`) and is never synthesized by NCA. `rules` supports two subcommands: `list` and `show <code>`.

Missing or empty subcommands fail with `NCA_MISSING_SUBCOMMAND` (`details: { command: "rules", available: ["list", "show"] }`). Unknown subcommands fail with `NCA_UNKNOWN_SUBCOMMAND` (`details: { command: "rules", subcommand, available }`). All failures are usage errors with exit code `2`.

#### `nca rules list`

```text
nca rules list [--category <category>] [--severity <severity>]
```

Lists normalized rule metadata sorted by rule code using locale-independent comparison.

- `--category <category>`: Case-insensitive filter normalized to lowercase. Empty values fail with `NCA_EMPTY_OPTION_VALUE` (`details.option: "--category"`). Categories not exposed by the shared core fail with `NCA_INVALID_OPTION_VALUE` (`details: { option: "--category", value, choices }`).
- `--severity <severity>`: Filters by default severity. Accepted values are `error`, `warning`, `information`, `hint`, and aliases such as `warn` and `info`. `off`, `none`, and unknown values fail with `NCA_INVALID_OPTION_VALUE` (`details: { option: "--severity", value, choices }`).
- Extra positional arguments fail with `NCA_UNEXPECTED_ARGUMENT`.

Each rule object uses fixed field order: `code`, `defaultSeverity`, `category`, `nirqobaVersion`, `title`, `description`, `rationale`, `example`, `suggestion`. Missing or non-string optional fields normalize to `null`.

JSON `data` fields: `subcommand` (`"list"`), `filters` (`{ category, severity }`, normalized or `null`), `totalRules`, `count`, `categories` (sorted unique lowercase category names), and `rules`.

Text output prints a `Rules: <total> total, <count> shown` header with an optional filter suffix, followed by aligned `code`, default severity, category, and title rows. Zero matches print `No rules matched.` `--quiet` omits the header and zero-match message and emits nothing when no rules match.

#### `nca rules show <code>`

```text
nca rules show <code>
```

Shows normalized metadata for one rule code. Missing or blank codes fail with `NCA_MISSING_ARGUMENT` (`details: { command: "rules", argument: "<code>" }`); extra arguments fail with `NCA_UNEXPECTED_ARGUMENT`. `--category` and `--severity` are rejected with `NCA_UNEXPECTED_OPTION` (`details: { option, command: "rules show" }`). Unknown rule codes fail with `NCA_UNKNOWN_RULE` (`details: { code }`).

JSON `data` fields: `subcommand` (`"show"`) and `rule` (the same fixed-field metadata object used by `rules list`).

Text output prints the rule code heading, labeled metadata fields, and a two-space-indented multi-line example when present. Missing optional fields are omitted. `--quiet` omits the code heading.

### `fix`

```text
nca fix <file> [--dry-run] [--apply] [--code <CODE>]... [--rule CODE=SEVERITY]... [--target <id>]
```

Analyzes one `.nrqba` file, plans safe fixes from the shared analysis core, and emits a deterministic preview diff by default. Exactly one `<file>` positional is required. Missing files fail with `NCA_MISSING_ARGUMENT` (`details: { command: "fix", argument: "<file>" }`); extra arguments fail with `NCA_UNEXPECTED_ARGUMENT`.

Options:

- `--apply`: Write the planned safe fixes to the file. Without this flag, `fix` only previews.
- `--dry-run`: Preview without writing. Combining `--apply` with `--dry-run` fails with `NCA_CONFLICTING_OPTIONS` (`details: { options: ["--apply", "--dry-run"] }`) before file IO or core resolution.
- `--code <CODE>`: Repeatable filter that restricts fix planning to diagnostics with the given rule code. Unknown codes fail with `NCA_UNKNOWN_RULE`. Values are normalized, deduplicated, and sorted in `codeFilters`.
- `--rule <CODE=SEVERITY>`: Repeatable rule severity override applied through the shared core, using the same validation as `analyze`.
- `--target <id>`: Forwarded to the shared core when analyzing the file.

Execution order is deterministic: argument and conflict validation, read the UTF-8 file, resolve the shared core, validate `--rule` and `--code` against the core registry, analyze the file, filter diagnostics, plan safe fixes, validate edits through the core, apply edits through the core, build the diff, and write only when `--apply` is set and the text changed. `fix` exits `0` when a preview or apply completes, even if diagnostics remain or no safe fixes exist. File write failures fail with `NCA_FILE_WRITE_FAILED` (IO error, exit code `3`, `details: { path, osCode }`) and leave the original file unchanged.

Only fixes reported with `safe: true` and non-empty edits are eligible. NCA uses the first safe fix for each selected diagnostic. When two or more safe fixes are eligible, the shared core's `getFixAllAction` is requested for the selected diagnostics; when it returns a safe action with edits, its title, kind, and edits are used, otherwise NCA falls back to title `Apply N safe fixes` and kind `source.fixAll`. With one safe fix, the fix title and kind are used, falling back to `Apply safe fix` and `quickfix`. Aggregate edits are always validated by the shared core `validateEdits`. Invalid validation results, missing `sortedEdits`, malformed edit positions, or failed edit application fail with `NCA_CORE_INVALID_RESULT`; thrown core fix adapter calls fail with `NCA_CORE_FIX_FAILED`.

JSON `data` fields use fixed order:

- `file`: `{ path, displayPath }`. `path` is absolute; `displayPath` is relative to the current directory with forward slashes.
- `target`: Forwarded target identifier or `null`.
- `ruleOverrides`: Sorted applied rule overrides.
- `mode`: `preview` or `apply`.
- `dryRun`: Boolean.
- `codeFilters`: Normalized, deduplicated, sorted code filters.
- `summary`: Severity counts of selected diagnostics `{ total, error, warning, information, hint }`.
- `selectedDiagnosticCount`: Number of diagnostics selected after `--code` filtering.
- `fixableDiagnosticCount`: Number of selected diagnostics with a safe fix.
- `fixes`: Array of `{ diagnosticCode, severity, message, title, kind, isPreferred, safe, editCount }` in diagnostic order.
- `plan`: `{ available, title, kind, fixCount, edits }`. Edits are validated and sorted, each `{ range: { start: { line, column, offset }, end: { line, column, offset } }, newText }`. When no safe fixes exist, the plan is `{ available: false, title: null, kind: null, fixCount: 0, edits: [] }`.
- `diff`: Deterministic unified diff with `--- a/<displayPath>` and `+++ b/<displayPath>` headers, three context lines, CRLF-free display lines, and `\ No newline at end of file` markers when applicable. Empty string when the file is unchanged.
- `changed`: Whether applying the plan changes the source text.
- `applied`: `true` only when `--apply` wrote the file.

Text output prints `File:`, `Mode:` (`preview`, `preview (dry run)`, or `apply`), a selected and fixable diagnostic count, fix rows, a plan line, the diff, and a status footer. Preview footers report `Preview only. Run with --apply to write changes.`, `No changes to preview.`, or `No safe fixes available.`. Apply footers report `Applied N safe fix(es) to <displayPath>.` or `No changes written.`. `--quiet` prints only the diff, or nothing when there is no diff.

### `doctor`

```text
nca doctor
```

Checks Node.js `>= 20.0.0`, resolves and validates the shared analysis core, and reports capabilities. JSON `data` includes `healthy`, `tool`, `runtime`, `core` (`resolved`, `entryPath`, `source`, `metadata`, `capabilities`, `error`), and `checks`. Returns exit `0` when healthy and exit `4` when unhealthy. `doctor` still reports structured data when unhealthy.

### `version`

```text
nca version
```

Prints tool and runtime metadata without resolving the shared analysis core. JSON `data` includes `tool` and `runtime` (`node`, `platform`, `arch`).

### `help`

```text
nca help [command]
```

Prints root help or command-specific help.

## 8. Testing Contract

Offline contract tests use `tests/fixtures/mock-core.js`, an independent mock implementing the public core surface with deterministic marker diagnostics, rule metadata, and safe fixes (replacement, insertion, multi-fix, and unfixable diagnostics). Workspace tests use the multi-file fixture under `tests/fixtures/workspace/`, which covers manifest parsing, module resolution, cyclic imports, missing imports, and cross-file visibility. Rule and fix tests verify metadata normalization and filtering, safe edit planning and validation, unified diff generation (including CRLF and missing final newline handling), text formatting, explicit write opt-in, failure paths, and spawned-process behavior.

Packaging tests use temporary fake core packages and the mock core to cover core extraction, require-graph dependency rejection, output safety, deterministic archives, standalone bundling, bundle verification, packaging scripts, and a spawned standalone bundle CLI running `doctor` and `analyze` with the vendored core and no core overrides.

Real NDA core integration tests run only when `NCA_NDA_CORE_PATH` is set to a readable core entry point and are skipped otherwise; they cover `doctor`, single-file `analyze`, `workspace`, `rules` metadata and filtering, `fix` preview, filtering, apply, Fix-All, and register-order paths, and real-core packaging integration (extraction, bundle verification, bundled doctor, and tarball contents).
