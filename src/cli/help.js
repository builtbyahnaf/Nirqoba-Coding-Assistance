'use strict';

const { TOOL_DISPLAY_NAME, TOOL_VERSION } = require('../version');

function optionLeft(option) {
  const parts = [];
  if (option.short) parts.push(`-${option.short}`);
  parts.push(`--${option.name}`);
  if (option.type === 'string' || option.type === 'multi') {
    parts.push(option.valueName || '<value>');
  }
  return parts.join(' ');
}

/**
 * Renders a deterministic two-column option list.
 *
 * @param {Array<object>} options
 * @returns {Array<string>}
 */
function formatOptionsList(options) {
  if (!Array.isArray(options) || options.length === 0) return [];
  const rows = options.map((option) => [optionLeft(option), option.description || '']);
  const width = rows.reduce((max, row) => Math.max(max, row[0].length), 0);
  return rows.map(([left, right]) => `  ${left.padEnd(width)}  ${right}`.trimEnd());
}

function commandUsageLine(command) {
  const usage = command.usage || `nca ${command.name}`;
  return `Usage: ${usage}`;
}

/**
 * Renders help for a single command definition.
 *
 * @param {object} command
 * @param {Array<object>} [globalOptions]
 * @returns {string}
 */
function renderCommandHelp(command, globalOptions = []) {
  const lines = [];
  lines.push(commandUsageLine(command));
  lines.push('');
  if (command.summary) {
    lines.push(command.summary);
  }
  if (command.description) {
    lines.push('');
    lines.push(command.description);
  }
  if (command.arguments && command.arguments.length > 0) {
    lines.push('');
    lines.push('Arguments:');
    for (const arg of command.arguments) {
      lines.push(`  ${arg.name.padEnd(18)}  ${arg.description || ''}`.trimEnd());
    }
  }
  const own = Array.isArray(command.options) ? command.options : [];
  const combined = [...own, ...globalOptions];
  if (combined.length > 0) {
    lines.push('');
    lines.push('Options:');
    lines.push(...formatOptionsList(combined));
  }
  if (Array.isArray(command.examples) && command.examples.length > 0) {
    lines.push('');
    lines.push('Examples:');
    for (const example of command.examples) {
      lines.push(`  ${example}`);
    }
  }
  lines.push('');
  return lines.join('\n');
}

/**
 * Renders root help text.
 *
 * @param {Array<object>} commands
 * @param {object} [meta]
 * @returns {string}
 */
function renderRootHelp(commands = [], meta = {}) {
  const lines = [];
  lines.push(`${TOOL_DISPLAY_NAME} ${TOOL_VERSION}`);
  lines.push('Standalone, agent-first coding-assistance CLI for Nirqoba (.nrqba).');
  lines.push('');
  lines.push('Usage: nca <command> [options]');
  lines.push('');
  lines.push('Commands:');
  const rows = commands.map((cmd) => [cmd.name, cmd.summary || '']);
  const width = rows.reduce((max, row) => Math.max(max, row[0].length), 0);
  for (const [name, summary] of rows) {
    lines.push(`  ${name.padEnd(width)}  ${summary}`.trimEnd());
  }
  if (Array.isArray(meta.globalOptions) && meta.globalOptions.length > 0) {
    lines.push('');
    lines.push('Global options:');
    lines.push(...formatOptionsList(meta.globalOptions));
  }
  if (Array.isArray(meta.exitCodes) && meta.exitCodes.length > 0) {
    lines.push('');
    lines.push('Exit codes:');
    for (const entry of meta.exitCodes) {
      lines.push(`  ${String(entry.code).padEnd(4)}  ${entry.description}`);
    }
  }
  lines.push('');
  lines.push("Run 'nca help <command>' for command-specific help.");
  lines.push('');
  return lines.join('\n');
}

module.exports = {
  optionLeft,
  formatOptionsList,
  commandUsageLine,
  renderCommandHelp,
  renderRootHelp
};
