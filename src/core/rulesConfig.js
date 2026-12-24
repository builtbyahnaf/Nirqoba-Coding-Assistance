'use strict';

const { UsageError } = require('../cli/errors');

const RULE_SEVERITY_VALUES = Object.freeze(['error', 'warning', 'information', 'hint', 'off']);

const SEVERITY_ALIASES = Object.freeze({
  error: 'error',
  warn: 'warning',
  warning: 'warning',
  info: 'information',
  information: 'information',
  hint: 'hint',
  off: 'off',
  none: 'off',
  false: 'off'
});

/**
 * Parses repeatable `--rule CODE=SEVERITY` overrides into the rule config
 * object consumed by the shared analysis core.
 *
 * @param {Array<string> | undefined | null} entries
 * @param {{ knownCodes?: Iterable<string> | null }} [options]
 * @returns {Record<string, string>}
 */
function parseRuleOverrides(entries, options = {}) {
  if (entries === undefined || entries === null) return {};
  if (!Array.isArray(entries)) {
    throw new TypeError('parseRuleOverrides(entries): entries must be an array');
  }

  let knownCodes = null;
  if (options.knownCodes !== undefined && options.knownCodes !== null) {
    knownCodes = options.knownCodes instanceof Set
      ? options.knownCodes
      : new Set(Array.from(options.knownCodes));
  }

  const raw = {};
  for (const entry of entries) {
    if (typeof entry !== 'string' || entry.length === 0) {
      throw new UsageError('Rule override must use the form CODE=SEVERITY.', {
        code: 'NCA_INVALID_RULE_OVERRIDE',
        details: { value: entry }
      });
    }
    const eqIndex = entry.indexOf('=');
    if (eqIndex <= 0 || eqIndex === entry.length - 1) {
      throw new UsageError(`Invalid rule override '${entry}'. Expected CODE=SEVERITY.`, {
        code: 'NCA_INVALID_RULE_OVERRIDE',
        details: { value: entry, expected: 'CODE=SEVERITY' }
      });
    }
    const code = entry.slice(0, eqIndex).trim();
    const rawSeverity = entry.slice(eqIndex + 1).trim().toLowerCase();
    if (!code) {
      throw new UsageError(`Invalid rule override '${entry}'. Rule code must not be empty.`, {
        code: 'NCA_INVALID_RULE_OVERRIDE',
        details: { value: entry, expected: 'CODE=SEVERITY' }
      });
    }
    const severity = SEVERITY_ALIASES[rawSeverity];
    if (!severity) {
      throw new UsageError(
        `Invalid severity '${rawSeverity}' for rule '${code}'. Expected one of: ${RULE_SEVERITY_VALUES.join(', ')}.`,
        {
          code: 'NCA_INVALID_RULE_SEVERITY',
          details: { value: entry, severity: rawSeverity, choices: RULE_SEVERITY_VALUES.slice() }
        }
      );
    }
    if (knownCodes && !knownCodes.has(code)) {
      throw new UsageError(`Unknown rule code '${code}'. Run 'nca rules list' to see available codes.`, {
        code: 'NCA_UNKNOWN_RULE',
        details: { code }
      });
    }
    raw[code] = severity;
  }

  const result = {};
  for (const code of Object.keys(raw).sort((a, b) => a.localeCompare(b))) {
    result[code] = raw[code];
  }
  return result;
}

module.exports = {
  RULE_SEVERITY_VALUES,
  SEVERITY_ALIASES,
  parseRuleOverrides
};
