'use strict';

const path = require('node:path');

const { IoError } = require('../cli/errors');
const { resolveUserPath, inspectPath } = require('../io/files');
const { toDisplayPath } = require('./paths');

/**
 * Resolves the workspace root for a user-supplied path (or the current working
 * directory) using the shared core's project-root discovery. When no
 * `Nirqoba.toml` is found, the supplied directory or the containing directory
 * of a supplied file is used as the effective root.
 *
 * @param {object} adapter Shared core adapter implementing findProjectRoot.
 * @param {string | undefined | null} inputPath
 * @param {{ cwd?: string }} [options]
 * @returns {{
 *   requestedPath: string,
 *   inputPath: string,
 *   inputKind: 'file' | 'directory',
 *   root: string,
 *   displayRoot: string,
 *   projectRootFound: boolean,
 *   manifestPath: string | null
 * }}
 */
function resolveWorkspaceRoot(adapter, inputPath, options = {}) {
  const cwd = options.cwd || process.cwd();
  const requestedPath = typeof inputPath === 'string' && inputPath.length > 0 ? inputPath : '.';
  const absolutePath = resolveUserPath(requestedPath, cwd);
  const info = inspectPath(absolutePath, { displayPath: requestedPath });

  if (!info.isFile && !info.isDirectory) {
    throw new IoError(`Path is not a file or directory: ${info.displayPath}`, {
      code: 'NCA_UNSUPPORTED_PATH',
      details: { path: info.displayPath }
    });
  }

  const found = adapter.findProjectRoot(absolutePath);
  const hasProjectRoot = Boolean(found && typeof found.projectRoot === 'string' && found.projectRoot.length > 0);
  const fallbackRoot = info.isFile ? path.dirname(absolutePath) : absolutePath;
  const root = hasProjectRoot ? path.resolve(found.projectRoot) : path.resolve(fallbackRoot);
  const manifestPath = found && typeof found.manifestPath === 'string' && found.manifestPath.length > 0
    ? path.resolve(found.manifestPath)
    : null;

  return {
    requestedPath,
    inputPath: absolutePath,
    inputKind: info.isFile ? 'file' : 'directory',
    root,
    displayRoot: toDisplayPath(root, cwd),
    projectRootFound: hasProjectRoot,
    manifestPath
  };
}

module.exports = {
  resolveWorkspaceRoot
};
