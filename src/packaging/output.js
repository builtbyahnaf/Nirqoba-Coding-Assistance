'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { PackagingError } = require('./errors');
const { isPathWithin } = require('./util');

function statOrNull(targetPath) {
  try {
    return fs.statSync(targetPath);
  } catch {
    return null;
  }
}

/**
 * Prepares a clean output directory for packaging. Existing non-empty
 * directories are only replaced when overwrite is explicitly true, and an
 * output directory may never equal or contain the source root.
 *
 * @param {string} outDir
 * @param {{ cwd?: string, sourceRoot?: string | null, overwrite?: boolean }} [options]
 * @returns {string} resolved output directory
 */
function prepareOutputDir(outDir, options = {}) {
  if (typeof outDir !== 'string' || outDir.trim().length === 0) {
    throw new TypeError('prepareOutputDir(outDir): outDir must be a non-empty string');
  }
  const cwd = typeof options.cwd === 'string' && options.cwd.length > 0 ? options.cwd : process.cwd();
  const resolvedOut = path.resolve(cwd, outDir);
  if (typeof options.sourceRoot === 'string' && options.sourceRoot.length > 0) {
    const resolvedSource = path.resolve(options.sourceRoot);
    if (resolvedOut === resolvedSource || isPathWithin(resolvedOut, resolvedSource)) {
      throw new PackagingError(
        `Refusing to use ${resolvedOut} as packaging output because it contains the source root ${resolvedSource}.`,
        {
          code: 'NCA_PACKAGE_OUTPUT_INVALID',
          details: {
            outDir: resolvedOut,
            sourceRoot: resolvedSource,
            reason: 'output-contains-source'
          }
        }
      );
    }
  }

  const stats = statOrNull(resolvedOut);
  if (stats && !stats.isDirectory()) {
    throw new PackagingError(`Packaging output path exists and is not a directory: ${resolvedOut}`, {
      code: 'NCA_PACKAGE_OUTPUT_INVALID',
      details: {
        outDir: resolvedOut,
        reason: 'output-not-directory'
      }
    });
  }
  if (stats && stats.isDirectory()) {
    const entries = fs.readdirSync(resolvedOut);
    if (entries.length > 0) {
      if (options.overwrite !== true) {
        throw new PackagingError(`Packaging output directory is not empty: ${resolvedOut}`, {
          code: 'NCA_PACKAGE_OUTPUT_EXISTS',
          details: {
            outDir: resolvedOut,
            hint: 'Pass --force or set overwrite to replace an existing packaging output directory.'
          }
        });
      }
      fs.rmSync(resolvedOut, { recursive: true, force: true });
    }
  }
  fs.mkdirSync(resolvedOut, { recursive: true });
  return resolvedOut;
}

module.exports = {
  prepareOutputDir
};
