'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { IoError } = require('../cli/errors');

/**
 * Resolves a user-supplied path against the current working directory.
 *
 * @param {string} inputPath
 * @param {string} [cwd]
 * @returns {string}
 */
function resolveUserPath(inputPath, cwd = process.cwd()) {
  return path.resolve(cwd, inputPath);
}

/**
 * Reads a UTF-8 text file, converting filesystem failures into structured
 * IoError instances with the original OS error code preserved.
 *
 * @param {string} absolutePath
 * @param {{ displayPath?: string | null }} [options]
 * @returns {string}
 */
function readTextFile(absolutePath, options = {}) {
  const displayPath = options.displayPath || absolutePath;
  let stats;
  try {
    stats = fs.statSync(absolutePath);
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      throw new IoError(`File not found: ${displayPath}`, {
        code: 'NCA_FILE_NOT_FOUND',
        details: { path: displayPath, osCode: 'ENOENT' },
        cause: error
      });
    }
    throw new IoError(`Unable to access file: ${displayPath} (${error.code || 'error'})`, {
      code: 'NCA_FILE_ACCESS_FAILED',
      details: { path: displayPath, osCode: error && error.code ? error.code : null },
      cause: error
    });
  }

  if (!stats.isFile()) {
    throw new IoError(`Path is not a file: ${displayPath}`, {
      code: 'NCA_NOT_A_FILE',
      details: { path: displayPath }
    });
  }

  try {
    return fs.readFileSync(absolutePath, 'utf8');
  } catch (error) {
    throw new IoError(`Unable to read file: ${displayPath} (${error.code || 'error'})`, {
      code: 'NCA_FILE_READ_FAILED',
      details: { path: displayPath, osCode: error && error.code ? error.code : null },
      cause: error
    });
  }
}

/**
 * Inspects a path and returns whether it is a file or directory. Missing paths
 * and filesystem access failures are converted into structured IoError values.
 *
 * @param {string} absolutePath
 * @param {{ displayPath?: string | null }} [options]
 * @returns {{ path: string, displayPath: string, isFile: boolean, isDirectory: boolean }}
 */
function inspectPath(absolutePath, options = {}) {
  const displayPath = options.displayPath || absolutePath;
  let stats;
  try {
    stats = fs.statSync(absolutePath);
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      throw new IoError(`Path not found: ${displayPath}`, {
        code: 'NCA_PATH_NOT_FOUND',
        details: { path: displayPath, osCode: 'ENOENT' },
        cause: error
      });
    }
    throw new IoError(`Unable to access path: ${displayPath} (${error.code || 'error'})`, {
      code: 'NCA_PATH_ACCESS_FAILED',
      details: { path: displayPath, osCode: error && error.code ? error.code : null },
      cause: error
    });
  }
  return {
    path: absolutePath,
    displayPath,
    isFile: stats.isFile(),
    isDirectory: stats.isDirectory()
  };
}

/**
 * Checks whether a path exists as a regular file.
 *
 * @param {string} targetPath
 * @returns {boolean}
 */
function isRegularFile(targetPath) {
  try {
    return fs.statSync(targetPath).isFile();
  } catch {
    return false;
  }
}

/**
 * Checks whether a path exists as a directory.
 *
 * @param {string} targetPath
 * @returns {boolean}
 */
function isDirectory(targetPath) {
  try {
    return fs.statSync(targetPath).isDirectory();
  } catch {
    return false;
  }
}

module.exports = {
  resolveUserPath,
  readTextFile,
  inspectPath,
  isRegularFile,
  isDirectory
};
