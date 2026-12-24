'use strict';

/**
 * Error type for standalone packaging and release build operations. Packaging
 * failures are build-time failures and are separate from CLI contract errors.
 */
class PackagingError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'PackagingError';
    const opts = options && typeof options === 'object' ? options : {};
    this.code = typeof opts.code === 'string' && opts.code ? opts.code : 'NCA_PACKAGE_ERROR';
    this.details = opts.details === undefined ? null : opts.details;
    if (opts.cause !== undefined) {
      this.cause = opts.cause;
    }
  }

  toJSON() {
    return {
      code: this.code,
      message: this.message,
      details: this.details
    };
  }
}

function isPackagingError(error) {
  return error instanceof PackagingError;
}

module.exports = {
  PackagingError,
  isPackagingError
};
