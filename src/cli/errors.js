'use strict';

const { exitCodeForKind } = require('./exitCodes');

/**
 * Base class for all expected NCA failures. Every expected failure carries a
 * stable machine code, a kind that maps to an exit code, and optional details.
 */
class NcaError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = this.constructor.name;
    const opts = options && typeof options === 'object' ? options : {};
    this.code = typeof opts.code === 'string' && opts.code ? opts.code : 'NCA_ERROR';
    this.kind = typeof opts.kind === 'string' && opts.kind ? opts.kind : 'internal';
    this.details = opts.details === undefined ? null : opts.details;
    this.exitCode = Number.isInteger(opts.exitCode) ? opts.exitCode : exitCodeForKind(this.kind);
    if (opts.cause !== undefined) {
      this.cause = opts.cause;
    }
  }

  /**
   * @returns {{ code: string, kind: string, message: string, details: unknown }}
   */
  toJSON() {
    return {
      code: this.code,
      kind: this.kind,
      message: this.message,
      details: this.details
    };
  }
}

class UsageError extends NcaError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      kind: 'usage',
      code: options.code || 'NCA_USAGE_ERROR'
    });
  }
}

class IoError extends NcaError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      kind: 'io',
      code: options.code || 'NCA_IO_ERROR'
    });
  }
}

class CoreError extends NcaError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      kind: 'core',
      code: options.code || 'NCA_CORE_ERROR'
    });
  }
}

/**
 * Normalizes any thrown value into a plain error object for output envelopes.
 *
 * @param {unknown} error
 * @returns {{ code: string, kind: string, message: string, details: unknown, exitCode: number }}
 */
function normalizeError(error) {
  if (error instanceof NcaError) {
    return {
      code: error.code,
      kind: error.kind,
      message: error.message,
      details: error.details,
      exitCode: error.exitCode
    };
  }

  if (error && typeof error === 'object' && typeof error.message === 'string') {
    const code = typeof error.code === 'string' && error.code ? error.code : 'NCA_INTERNAL_ERROR';
    return {
      code,
      kind: 'internal',
      message: error.message,
      details: null,
      exitCode: exitCodeForKind('internal')
    };
  }

  return {
    code: 'NCA_INTERNAL_ERROR',
    kind: 'internal',
    message: String(error),
    details: null,
    exitCode: exitCodeForKind('internal')
  };
}

module.exports = {
  NcaError,
  UsageError,
  IoError,
  CoreError,
  normalizeError
};
