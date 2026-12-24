'use strict';

const path = require('node:path');

/**
 * Converts platform separators into forward slashes for deterministic,
 * cross-platform report output.
 *
 * @param {string} value
 * @returns {string}
 */
function toPosixPath(value) {
  return String(value).split(path.sep).join('/');
}

/**
 * Returns a path relative to `root` using forward slashes when the target is
 * inside the root. Paths outside the root fall back to a normalized absolute
 * path so reports never collapse unrelated files.
 *
 * @param {string} filePath
 * @param {string} root
 * @returns {string}
 */
function toDisplayPath(filePath, root) {
  const absoluteRoot = path.resolve(root);
  const absoluteTarget = path.resolve(absoluteRoot, filePath);
  const relative = path.relative(absoluteRoot, absoluteTarget);
  const outside = relative === '..'
    || relative.startsWith(`..${path.sep}`)
    || path.isAbsolute(relative);
  if (relative.length === 0) {
    return '.';
  }
  if (!outside) {
    return toPosixPath(relative);
  }
  return toPosixPath(absoluteTarget);
}

/**
 * Locale-independent string comparison for stable ordering.
 *
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function compareText(a, b) {
  const left = String(a);
  const right = String(b);
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

/**
 * Path comparison that sorts case-insensitively first (matching Windows path
 * normalization) with an original-case tie-break for determinism on POSIX.
 *
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function comparePaths(a, b) {
  const folded = compareText(String(a).toLowerCase(), String(b).toLowerCase());
  return folded !== 0 ? folded : compareText(a, b);
}

module.exports = {
  toPosixPath,
  toDisplayPath,
  compareText,
  comparePaths
};
