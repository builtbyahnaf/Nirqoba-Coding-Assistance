'use strict';

const { UsageError } = require('./errors');
const { EXIT_CODES } = require('./exitCodes');

const FAIL_ON_VALUES = Object.freeze(['error', 'warning', 'information', 'hint', 'never']);

const SEVERITY_RANK = Object.freeze({
  hint: 0,
  information: 1,
  warning: 2,
  error: 3
});

/**
 * Validates the `--fail-on` threshold value.
 *
 * @param {string | undefined | null} value
 * @param {string} [defaultValue]
 * @returns {'error' | 'warning' | 'information' | 'hint' | 'never'}
 */
function normalizeFailOn(value, defaultValue = 'error') {
  if (value === undefined || value === null) return defaultValue;
  if (typeof value !== 'string' || !FAIL_ON_VALUES.includes(value)) {
    throw new UsageError(
      `Invalid value '${String(value)}' for --fail-on. Expected one of: ${FAIL_ON_VALUES.join(', ')}.`,
      {
        code: 'NCA_INVALID_OPTION_VALUE',
        details: { option: '--fail-on', value, choices: FAIL_ON_VALUES.slice() }
      }
    );
  }
  return value;
}

/**
 * Returns true when any diagnostic meets or exceeds the failure threshold.
 *
 * @param {Array<object>} diagnostics
 * @param {string} failOn
 * @returns {boolean}
 */
function hasFailingDiagnostic(diagnostics, failOn) {
  if (failOn === 'never') return false;
  const threshold = SEVERITY_RANK[failOn];
  if (threshold === undefined) return false;
  for (const diag of diagnostics || []) {
    const rank = SEVERITY_RANK[diag && diag.severity];
    if (rank !== undefined && rank >= threshold) return true;
  }
  return false;
}

/**
 * Computes the exit code for an analysis result under the given threshold.
 *
 * @param {Array<object>} diagnostics
 * @param {string} failOn
 * @returns {number}
 */
function computeAnalysisExitCode(diagnostics, failOn) {
  return hasFailingDiagnostic(diagnostics, failOn) ? EXIT_CODES.DIAGNOSTICS_FOUND : EXIT_CODES.OK;
}

module.exports = {
  FAIL_ON_VALUES,
  SEVERITY_RANK,
  normalizeFailOn,
  hasFailingDiagnostic,
  computeAnalysisExitCode
};
