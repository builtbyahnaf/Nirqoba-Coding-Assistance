'use strict';

const path = require('node:path');

const { UsageError } = require('../cli/errors');
const { createCoreAdapter } = require('../core/adapter');
const { parseRuleOverrides } = require('../core/rulesConfig');
const { buildSuccessEnvelope } = require('../format/envelope');
const { writeJson } = require('../format/json');
const { formatHoverText } = require('../format/hoverText');
const { parseHoverPosition } = require('../hover/position');
const { resolveUserPath, readTextFile } = require('../io/files');

const name = 'hover';
const summary = 'Explain diagnostics at a source position using shared-core hover information.';
const usage = 'nca hover <file> --line <line> --column <column> [options]';
const description = 'Analyzes one .nrqba file and requests hover explanations from the shared analysis core at a one-based line and column. Emits deterministic JSON or human-readable markdown. Exits 0 even when no hover information is available at the requested position.';
const argumentsList = [
  { name: '<file>', description: 'Path to the Nirqoba source file to inspect.' }
];
const options = [
  { name: 'line', type: 'string', valueName: '<line>', description: 'One-based line number of the hover position (required).' },
  { name: 'column', type: 'string', valueName: '<column>', description: 'One-based column number of the hover position (required).' },
  { name: 'rule', type: 'multi', valueName: '<CODE=SEVERITY>', description: 'Override a rule severity (error, warning, information, hint, off). Repeatable.' },
  { name: 'target', type: 'string', valueName: '<target>', description: 'Forward a target platform identifier to the shared analysis core.' }
];
const examples = [
  'nca hover src/main.nrqba --line 1 --column 9',
  'nca hover src/main.nrqba --line 1 --column 9 --format json --pretty',
  'nca hover src/main.nrqba --line 1 --column 9 --rule NDA_CONV_DEPRECATED_TYPE_ALIAS=warning'
];

/**
 * Executes the hover command.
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

  const position = parseHoverPosition(optionsMap);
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
  const hovers = adapter.getHoversAtPosition(analysis.diagnostics, position.corePosition);

  const data = {
    file: {
      path: absolutePath,
      displayPath: path.relative(cwd, absolutePath) || path.basename(absolutePath)
    },
    target,
    ruleOverrides: rules,
    position: {
      line: position.line,
      column: position.column
    },
    corePosition: position.corePosition,
    hoverCount: hovers.length,
    hovers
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
    io.writeOut(formatHoverText(data, global));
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
