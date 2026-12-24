'use strict';

const { UsageError } = require('../cli/errors');
const { createCoreAdapter } = require('../core/adapter');
const {
  listRuleMetadata,
  getRuleMetadata,
  listRuleCategories,
  normalizeSeverityFilter,
  normalizeCategoryFilter,
  validateCategoryFilter,
  filterRuleMetadata,
  createUnknownRuleError
} = require('../core/rulesMetadata');
const { buildSuccessEnvelope } = require('../format/envelope');
const { writeJson } = require('../format/json');
const { formatRulesListText, formatRuleShowText } = require('../format/rulesText');

const name = 'rules';
const summary = 'List rule metadata or show details for one rule.';
const usage = 'nca rules <list|show> [options]';
const description = 'Reads rule metadata from the shared analysis core. Use "nca rules list" to browse and filter rules by category or default severity, or "nca rules show <code>" for one rule definition. Metadata is reported exactly as exposed by the shared core.';
const argumentsList = [
  { name: '<list|show>', description: 'Subcommand to run.' },
  { name: '[code]', description: 'Rule code for "nca rules show".' }
];
const options = [
  { name: 'category', type: 'string', valueName: '<category>', description: 'Filter listed rules by category (list only).' },
  { name: 'severity', type: 'string', valueName: '<severity>', description: 'Filter listed rules by default severity: error, warning, information, hint (list only).' }
];
const examples = [
  'nca rules list',
  'nca rules list --category memory --severity error --format json --pretty',
  'nca rules show NDA_CONV_DEPRECATED_TYPE_ALIAS'
];

const SUBCOMMANDS = Object.freeze(['list', 'show']);

function rejectShowFilters(optionsMap) {
  for (const option of ['category', 'severity']) {
    if (optionsMap[option] !== undefined) {
      throw new UsageError(`Option '--${option}' is not supported by 'nca rules show'.`, {
        code: 'NCA_UNEXPECTED_OPTION',
        details: { option: `--${option}`, command: 'rules show' }
      });
    }
  }
}

function readShowCode(positionals) {
  if (positionals.length < 2 || String(positionals[1]).trim().length === 0) {
    throw new UsageError('Missing required argument <code> for nca rules show.', {
      code: 'NCA_MISSING_ARGUMENT',
      details: { command: name, argument: '<code>' }
    });
  }
  if (positionals.length > 2) {
    throw new UsageError(`Unexpected extra argument '${positionals[2]}'.`, {
      code: 'NCA_UNEXPECTED_ARGUMENT',
      details: { command: name, argument: positionals[2] }
    });
  }
  return positionals[1].trim();
}

/**
 * Executes the rules command (`list` or `show`).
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

  if (
    !Array.isArray(positionals)
    || positionals.length === 0
    || typeof positionals[0] !== 'string'
    || positionals[0].trim().length === 0
  ) {
    throw new UsageError("Missing subcommand. Expected 'list' or 'show'.", {
      code: 'NCA_MISSING_SUBCOMMAND',
      details: { command: name, available: SUBCOMMANDS.slice() }
    });
  }

  const subcommand = positionals[0];
  if (!SUBCOMMANDS.includes(subcommand)) {
    throw new UsageError(`Unknown subcommand '${subcommand}'. Expected 'list' or 'show'.`, {
      code: 'NCA_UNKNOWN_SUBCOMMAND',
      details: { command: name, subcommand, available: SUBCOMMANDS.slice() }
    });
  }

  if (subcommand === 'show') {
    rejectShowFilters(optionsMap);
    const code = readShowCode(positionals);
    const adapter = createCoreAdapter({
      corePath: global.corePath || null,
      env,
      cwd
    });
    const rule = getRuleMetadata(adapter, code);
    if (!rule) throw createUnknownRuleError(code);

    const data = {
      subcommand: 'show',
      rule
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
      io.writeOut(formatRuleShowText(data, global));
    }
    return { exitCode: 0 };
  }

  if (positionals.length > 1) {
    throw new UsageError(`Unexpected extra argument '${positionals[1]}'.`, {
      code: 'NCA_UNEXPECTED_ARGUMENT',
      details: { command: name, argument: positionals[1] }
    });
  }

  const severity = normalizeSeverityFilter(optionsMap.severity);
  const category = normalizeCategoryFilter(optionsMap.category);

  const adapter = createCoreAdapter({
    corePath: global.corePath || null,
    env,
    cwd
  });
  const allRules = listRuleMetadata(adapter);
  const categories = listRuleCategories(allRules);
  validateCategoryFilter(category, categories);
  const rules = filterRuleMetadata(allRules, { category, severity });

  const data = {
    subcommand: 'list',
    filters: { category, severity },
    totalRules: allRules.length,
    count: rules.length,
    categories,
    rules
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
    io.writeOut(formatRulesListText(data, global));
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
