'use strict';

const crypto = require('node:crypto');
const path = require('node:path');

/**
 * Converts a platform path into forward-slash form for portable manifests,
 * archives, and display output.
 *
 * @param {string} targetPath
 * @returns {string}
 */
function toPosixPath(targetPath) {
  return String(targetPath).replace(/\\/g, '/');
}

/**
 * Locale-independent code unit comparison for deterministic sorting.
 *
 * @param {string} left
 * @param {string} right
 * @returns {number}
 */
function compareText(left, right) {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

/**
 * Returns true when targetPath is rootPath itself or resolves inside it.
 *
 * @param {string} rootPath
 * @param {string} targetPath
 * @returns {boolean}
 */
function isPathWithin(rootPath, targetPath) {
  const relative = path.relative(path.resolve(rootPath), path.resolve(targetPath));
  if (relative === '') return true;
  if (path.isAbsolute(relative)) return false;
  return relative !== '..' && !relative.startsWith(`..${path.sep}`);
}

/**
 * Returns the SHA-256 hex digest of a Buffer or string.
 *
 * @param {Buffer | string} content
 * @returns {string}
 */
function hashContent(content) {
  return crypto.createHash('sha256').update(content).digest('hex');
}

module.exports = {
  toPosixPath,
  compareText,
  isPathWithin,
  hashContent
};
