'use strict';

const path = require('node:path');

const { UsageError } = require('../cli/errors');
const { EXIT_CODES } = require('../cli/exitCodes');
const { normalizeFailOn, computeAnalysisExitCode } = require('../cli/failPolicy');
const { createCoreAdapter } = require('../core/adapter');
const { parseRuleOverrides } = require('../core/rulesConfig');
const { buildSuccessEnvelope } = require('../format/envelope');
const { writeJson } = require('../format/json');
const {
  summarizeDiagnostics,
  formatDiagnosticCounts,
  formatDiagnostics
} = require('../format/diagnosticsText');
const { resolveUserPath, readTextFile } = require('../io/files');

const name = 'analyze';
const summary = 'Analyze one Nirqoba source file and report diagnostics.';
const usage = 'nca analyze <file> [options]';
const description = 'Runs the shared analysis core on a single .nrqba file and emits deterministic JSON or human-readable diagnostics. Exit code 1 indicates diagnostics met the --fail-on threshold.';
const argumentsList = [
  { name: '<file>', description: 'Path to the Nirqoba source file to analyze.' }
];
const options = [
  { name: 'rule', type: 'multi', valueName: '<CODE=SEVERITY>', description: 'Override a rule severity (error, warning, information, hint, off). Repeatable.' },
  { name: 'target', type: 'string', valueName: '<target>', description: 'Forward a target platform identifier to the shared analysis core.' },
  { name: 'fail-on', type: 'string', valueName: '<severity>', description: 'Exit 1 when diagnostics reach this severity: error (default), warning, information, hint, never.' },
  { name: 'core-path', type: 'string', valueName: '<path>', description: 'Explicit path to the shared analysis core entry point.' }
];
const examples = [
  'nca analyze src/main.nrqba',
  'nca analyze src/main.nrqba --format json --pretty',
  'nca analyze src/main.nrqba --fail-on warning --rule NDA_CONV_DEPRECATED_TYPE_ALIAS=error'
];

function buildTextOutput(data, global) {
  const lines = [];
  if (!global.quiet) {
    lines.push(data.file.path);
  }
  if (data.analysis.diagnostics.length > 0) {
    lines.push(formatDiagnostics(data.analysis.diagnostics, {
      filePath: data.file.path,
      color: global.color,
      showContext: true
    }));
  } else if (!global.quiet) {
    lines.push('No diagnostics.');
  }
  if (!global.quiet) {
    lines.push(`Summary: ${formatDiagnosticCounts(data.summary)}`);
  }
  return lines.join('\n') + '\n';
}

/**
 * Executes the single-file analyze command.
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

  const failOn = normalizeFailOn(optionsMap['fail-on'], 'error');
  const target = typeof optionsMap.target === 'string' ? optionsMap.target : null;
  const absolutePath = resolveUserPath(positionals[0], cwd);
  const source = readTextFile(absolutePath, { displayPath: positionals[0] });

  const adapter = createCoreAdapter({
    corePath: global.corePath || null,
    env,
    cwd
  });

  const knownCodes = adapter.listRules().map((entry) => entry.code);
  const rules = parseRuleOverrides(optionsMap.rule, { knownCodes });
  const analysis = adapter.analyzeFile(source, {
    filePath: absolutePath,
    target,
    rules
  });

  const counts = summarizeDiagnostics(analysis.diagnostics);
  const exitCode = computeAnalysisExitCode(analysis.diagnostics, failOn);
  const data = {
    file: {
      path: absolutePath,
      displayPath: path.relative(cwd, absolutePath) || path.basename(absolutePath)
    },
    target,
    ruleOverrides: rules,
    failOn,
    failing: exitCode === EXIT_CODES.DIAGNOSTICS_FOUND,
    summary: counts,
    analysis
  };

  if (global.format === 'json') {
    const envelope = buildSuccessEnvelope({
      command: name,
      data,
      core: adapter.metadata(),
      exitCode
    });
    writeJson(io, envelope, { pretty: global.pretty });
  } else {
    io.writeOut(buildTextOutput(data, global));
  }

  return { exitCode };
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
