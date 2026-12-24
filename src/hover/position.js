'use strict';

const { UsageError } = require('../cli/errors');

/**
 * Validates a required one-based positive integer option for the hover
 * command. The CLI exposes one-based line and column numbers while the shared
 * analysis core uses zero-based ranges.
 *
 * @param {Record<string, unknown>} optionsMap
 * @param {'line' | 'column'} optionName
 * @returns {number}
 */
function parseHoverCoordinate(optionsMap, optionName) {
  const map = optionsMap && typeof optionsMap === 'object' ? optionsMap : {};
  const raw = map[optionName];
  if (raw === undefined || raw === null) {
    throw new UsageError(`Missing required option --${optionName}.`, {
      code: 'NCA_MISSING_OPTION',
      details: { command: 'hover', option: `--${optionName}` }
    });
  }
  const text = typeof raw === 'string' ? raw.trim() : String(raw);
  const parsed = /^\d+$/.test(text) ? Number(text) : NaN;
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new UsageError(`Option --${optionName} must be a positive integer, received '${raw}'.`, {
      code: 'NCA_INVALID_OPTION_VALUE',
      details: { option: `--${optionName}`, value: raw, expected: 'positive integer' }
    });
  }
  return parsed;
}

/**
 * Parses the CLI hover position and derives the zero-based core position.
 *
 * @param {Record<string, unknown>} optionsMap
 * @returns {{ line: number, column: number, corePosition: { line: number, column: number } }}
 */
function parseHoverPosition(optionsMap) {
  const line = parseHoverCoordinate(optionsMap, 'line');
  const column = parseHoverCoordinate(optionsMap, 'column');
  return {
    line,
    column,
    corePosition: {
      line: line - 1,
      column: column - 1
    }
  };
}

module.exports = {
  parseHoverCoordinate,
  parseHoverPosition
};
