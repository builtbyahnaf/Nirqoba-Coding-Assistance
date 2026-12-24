'use strict';

/**
 * Standardized NCA process exit codes. These values are part of the public
 * CLI contract and must remain stable across releases.
 */
const EXIT_CODES = Object.freeze({
  OK: 0,
  DIAGNOSTICS_FOUND: 1,
  USAGE_ERROR: 2,
  IO_ERROR: 3,
  CORE_ERROR: 4,
  INTERNAL_ERROR: 5
});

const EXIT_CODE_DESCRIPTIONS = Object.freeze({
  [EXIT_CODES.OK]: 'Success; no failing diagnostics or errors.',
  [EXIT_CODES.DIAGNOSTICS_FOUND]: 'Analysis completed and reported diagnostics at or above the failure threshold.',
  [EXIT_CODES.USAGE_ERROR]: 'Invalid command line usage, arguments, or option values.',
  [EXIT_CODES.IO_ERROR]: 'Input/output failure reading or writing a file or directory.',
  [EXIT_CODES.CORE_ERROR]: 'Shared analysis core could not be resolved, loaded, or used.',
  [EXIT_CODES.INTERNAL_ERROR]: 'Unexpected internal error in NCA.'
});

const ERROR_KIND_TO_EXIT_CODE = Object.freeze({
  usage: EXIT_CODES.USAGE_ERROR,
  io: EXIT_CODES.IO_ERROR,
  core: EXIT_CODES.CORE_ERROR,
  internal: EXIT_CODES.INTERNAL_ERROR
});

/**
 * Maps a structured error kind to its contract exit code.
 *
 * @param {string | null | undefined} kind
 * @returns {number}
 */
function exitCodeForKind(kind) {
  if (typeof kind === 'string' && Object.prototype.hasOwnProperty.call(ERROR_KIND_TO_EXIT_CODE, kind)) {
    return ERROR_KIND_TO_EXIT_CODE[kind];
  }
  return EXIT_CODES.INTERNAL_ERROR;
}

module.exports = {
  EXIT_CODES,
  EXIT_CODE_DESCRIPTIONS,
  ERROR_KIND_TO_EXIT_CODE,
  exitCodeForKind
};
