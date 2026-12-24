'use strict';

const { UsageError, IoError } = require('../cli/errors');
const { EXIT_CODES } = require('../cli/exitCodes');
const { normalizeFailOn, computeAnalysisExitCode } = require('../cli/failPolicy');
const { createCoreAdapter } = require('../core/adapter');
const { parseRuleOverrides } = require('../core/rulesConfig');
const { buildSuccessEnvelope } = require('../format/envelope');
const { writeJson } = require('../format/json');
const { formatWorkspaceText } = require('../format/workspaceText');
const { resolveUserPath, inspectPath } = require('../io/files');
const { resolveWorkspaceRoot } = require('../workspace/root');
const { runWorkspaceAnalysis } = require('../workspace/run');

const name = 'workspace';
const summary = 'Analyze a Nirqoba workspace and report modules, graph edges, visibility, and diagnostics.';
const usage = 'nca workspace [path] [options]';
const description = 'Discovers the project root from Nirqoba.toml (or the supplied directory), indexes all .nrqba files through the shared analysis core, and emits a deterministic report with module resolution, dependency graph, cross-file visibility, and diagnostics. Exit code 1 indicates diagnostics met the --fail-on threshold.';
const argumentsList = [
  { name: '[path]', description: 'Optional file or directory inside the workspace (default: current directory).' }
];
const options = [
  { name: 'rule', type: 'multi', valueName: '<CODE=SEVERITY>', description: 'Override a rule severity (error, warning, information, hint, off). Repeatable.' },
  { name: 'target', type: 'string', valueName: '<target>', description: 'Forward a target platform identifier to the shared analysis core.' },
  { name: 'fail-on', type: 'string', valueName: '<severity>', description: 'Exit 1 when diagnostics reach this severity: error (default), warning, information, hint, never.' }
];
const examples = [
  'nca workspace',
  'nca workspace . --format json --pretty',
  'nca workspace src/main.nrqba --fail-on warning'
];

/**
 * Executes the workspace analysis command.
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

  if (positionals.length > 1) {
    throw new UsageError(`Unexpected extra argument '${positionals[1]}'.`, {
      code: 'NCA_UNEXPECTED_ARGUMENT',
      details: { command: name, argument: positionals[1] }
    });
  }

  const failOn = normalizeFailOn(optionsMap['fail-on'], 'error');
  const target = typeof optionsMap.target === 'string' ? optionsMap.target : null;

  const requestedPath = positionals.length === 1 ? positionals[0] : '.';
  const absoluteInput = resolveUserPath(requestedPath, cwd);
  const inputInfo = inspectPath(absoluteInput, { displayPath: requestedPath });
  if (!inputInfo.isFile && !inputInfo.isDirectory) {
    throw new IoError(`Path is not a file or directory: ${requestedPath}`, {
      code: 'NCA_UNSUPPORTED_PATH',
      details: { path: requestedPath }
    });
  }

  const adapter = createCoreAdapter({
    corePath: global.corePath || null,
    env,
    cwd
  });

  const rootInfo = resolveWorkspaceRoot(adapter, requestedPath, { cwd });
  const knownCodes = adapter.listRules().map((entry) => entry.code);
  const rules = parseRuleOverrides(optionsMap.rule, { knownCodes });
  const report = runWorkspaceAnalysis(adapter, rootInfo.root, {
    displayRoot: rootInfo.displayRoot,
    target,
    rules
  });

  const allDiagnostics = [
    ...report.manifest.diagnostics,
    ...report.files.flatMap((file) => file.diagnostics)
  ];
  const exitCode = computeAnalysisExitCode(allDiagnostics, failOn);
  const data = {
    root: report.root,
    displayRoot: report.displayRoot,
    projectRootFound: rootInfo.projectRootFound,
    manifest: report.manifest,
    target,
    ruleOverrides: rules,
    failOn,
    failing: exitCode === EXIT_CODES.DIAGNOSTICS_FOUND,
    summary: report.summary,
    files: report.files,
    graph: report.graph,
    visibility: report.visibility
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
    io.writeOut(formatWorkspaceText(data, global));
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
