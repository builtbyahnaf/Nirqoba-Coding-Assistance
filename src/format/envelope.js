'use strict';

const { getToolInfo } = require('../version');
const { normalizeError } = require('../cli/errors');
const { EXIT_CODES } = require('../cli/exitCodes');

const OUTPUT_SCHEMA_VERSION = 1;

/**
 * Builds a successful machine-readable envelope. Field order is fixed so JSON
 * output is byte-for-byte deterministic for identical inputs.
 *
 * @param {{ command: string, data: unknown, core?: object | null, exitCode?: number }} params
 * @returns {object}
 */
function buildSuccessEnvelope({ command, data, core = null, exitCode = EXIT_CODES.OK }) {
  return {
    schemaVersion: OUTPUT_SCHEMA_VERSION,
    tool: getToolInfo(),
    command,
    ok: exitCode === EXIT_CODES.OK,
    exitCode,
    core: core || null,
    error: null,
    data
  };
}

/**
 * Builds a failure envelope for expected and unexpected errors.
 *
 * @param {{ command?: string | null, error: unknown, core?: object | null, exitCode?: number }} params
 * @returns {object}
 */
function buildErrorEnvelope({ command = null, error, core = null, exitCode = null }) {
  const normalized = normalizeError(error);
  const effectiveExitCode = Number.isInteger(exitCode) ? exitCode : normalized.exitCode;
  return {
    schemaVersion: OUTPUT_SCHEMA_VERSION,
    tool: getToolInfo(),
    command: command || null,
    ok: false,
    exitCode: effectiveExitCode,
    core: core || null,
    error: {
      code: normalized.code,
      kind: normalized.kind,
      message: normalized.message,
      details: normalized.details
    },
    data: null
  };
}

module.exports = {
  OUTPUT_SCHEMA_VERSION,
  buildSuccessEnvelope,
  buildErrorEnvelope
};
