'use strict';

const path = require('node:path');

const { UsageError } = require('../cli/errors');
const { createCoreAdapter } = require('../core/adapter');
const { parseRuleOverrides } = require('../core/rulesConfig');
const { buildUnifiedDiff } = require('../fix/diff');
const {
  normalizeCodeFilters,
  filterDiagnosticsByCode,
  buildFixPlan,
  applyFixPlan
} = require('../fix/plan');
const { buildSuccessEnvelope } = require('../format/envelope');
const { writeJson } = require('../format/json');
const { summarizeDiagnostics } = require('../format/diagnosticsText');
const { formatFixText } = require('../format/fixText');
const { resolveUserPath, readTextFile, writeTextFile } = require('../io/files');

const name = 'fix';
const summary = 'Preview or apply safe quick fixes for one Nirqoba source file.';
const usage = 'nca fix <file> [options]';
const description = 'Analyzes a single .nrqba file, plans safe fixes from the shared analysis core, and emits a deterministic preview diff by default. Writes require the explicit --apply flag; --apply cannot be combined with --dry-run. Exits 0 when a preview or apply completes, even if diagnostics remain.';
const argumentsList = [
  { name: '<file>', description: 'Path to the Nirqoba source file to fix.' }
];
const options = [
  { name: 'apply', type: 'boolean', description: 'Write the planned safe fixes to the file. Without this flag, fix only previews the diff.' },
  { name: 'dry-run', type: 'boolean', description: 'Preview the planned changes without writing. Cannot be combined with --apply.' },
  { name: 'code', type: 'multi', valueName: '<CODE>', description: 'Only consider diagnostics with this rule code. Repeatable.' },
  { name: 'rule', type: 'multi', valueName: '<CODE=SEVERITY>', description: 'Override a rule severity while planning fixes (error, warning, information, hint, off). Repeatable.' },
  { name: 'target', type: 'string', valueName: '<target>', description: 'Forward a target platform identifier to the shared analysis core.' }
];
const examples = [
  'nca fix src/main.nrqba',
  'nca fix src/main.nrqba --dry-run --format json --pretty',
  'nca fix src/main.nrqba --apply --code NDA_CONV_DEPRECATED_TYPE_ALIAS'
];

/**
 * Converts an absolute path into a forward-slash path relative to `cwd`, which
 * is also used as the unified diff label.
 *
 * @param {string} cwd
 * @param {string} absolutePath
 * @returns {string}
 */
function toDisplayPath(cwd, absolutePath) {
  const relative = path.relative(cwd, absolutePath) || path.basename(absolutePath);
  return relative.replace(/\\/g, '/');
}

/**
 * Executes the fix command.
 *
 * @param {{
 *   options: Record<string, unknown>,
 *   positionals: Array<string>,
 *   global: { format: string, pretty: boolean, color: boolean, quiet: boolean, corePath: string | null },
 *   io: object,
 *   cwd?: string,
 *   env?: Record<string, string | undefined>
 * }} context
 * @returns {{ exitCode: number }}
 */
function execute(context) {
  const { options: rawOptions, positionals, global, io } = context;
  const cwd = context.cwd || process.cwd();
  const env = context.env || process.env;
  const optionsMap = rawOptions || {};

  if (positionals.length === 0) {
    throw new UsageError('Missing required argument <file>.', {
      code: 'NCA_MISSING_ARGUMENT',
      details: { command: name, argument: '<file>' }
    });
  }
  if (positionals.length > 1) {
    throw new UsageError(`Unexpected extra argument '${positionals[1]}'.`, {
      code: 'NCA_UNEXPECTED_ARGUMENT',
      details: { command: name, argument: positionals[1] }
    });
  }

  const applyRequested = optionsMap.apply === true;
  const dryRun = optionsMap['dry-run'] === true;
  if (applyRequested && dryRun) {
    throw new UsageError("Options '--apply' and '--dry-run' cannot be used together.", {
      code: 'NCA_CONFLICTING_OPTIONS',
      details: { options: ['--apply', '--dry-run'] }
    });
  }

  const target = typeof optionsMap.target === 'string' ? optionsMap.target : null;
  const absolutePath = resolveUserPath(positionals[0], cwd);
  const displayPath = toDisplayPath(cwd, absolutePath);
  const source = readTextFile(absolutePath, { displayPath: positionals[0] });

  const adapter = createCoreAdapter({
    corePath: global.corePath || null,
    env,
    cwd
  });

  const knownCodes = adapter.listRules().map((entry) => entry.code);
  const rules = parseRuleOverrides(optionsMap.rule, { knownCodes });
  const codeFilters = normalizeCodeFilters(optionsMap.code, knownCodes);

  const analysis = adapter.analyzeFile(source, {
    filePath: absolutePath,
    target,
    rules
  });

  const selectedDiagnostics = filterDiagnosticsByCode(analysis.diagnostics, codeFilters);
  const planResult = buildFixPlan(adapter, source, selectedDiagnostics);
  const application = applyFixPlan(adapter, source, planResult.sortedEdits);
  const diff = application.changed
    ? buildUnifiedDiff(source, application.text, { label: displayPath })
    : '';

  let applied = false;
  if (applyRequested && application.changed) {
    writeTextFile(absolutePath, application.text, { displayPath });
    applied = true;
  }

  const data = {
    file: {
      path: absolutePath,
      displayPath
    },
    target,
    ruleOverrides: rules,
    mode: applyRequested ? 'apply' : 'preview',
    dryRun,
    codeFilters,
    summary: summarizeDiagnostics(selectedDiagnostics),
    selectedDiagnosticCount: selectedDiagnostics.length,
    fixableDiagnosticCount: planResult.fixableDiagnosticCount,
    fixes: planResult.fixes,
    plan: planResult.plan,
    diff,
    changed: application.changed,
    applied
  };

  if (global.format === 'json') {
    const envelope = buildSuccessEnvelope({
      command: name,
      data,
      core: adapter.metadata(),
      exitCode: 0
    });
    writeJson(io, envelope, { pretty: global.pretty });
  } else {
    io.writeOut(formatFixText(data, global));
  }

  return { exitCode: 0 };
}

module.exports = {
  name,
  summary,
  usage,
  description,
  arguments: argumentsList,
  options,
  examples,
  execute
};
