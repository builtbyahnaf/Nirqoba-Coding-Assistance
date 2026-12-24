'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { CoreError } = require('../cli/errors');

const CORE_ENV_VAR = 'NCA_NDA_CORE_PATH';
const CORE_PACKAGE_NAMES = Object.freeze(['@nirqoba/analysis-core', 'nirqoba-analysis-core']);

function statOrNull(targetPath) {
  try {
    return fs.statSync(targetPath);
  } catch {
    return null;
  }
}

function resolveEntryFromPath(inputPath, cwd) {
  const absolute = path.resolve(cwd, inputPath);
  const stats = statOrNull(absolute);
  if (!stats) return null;
  if (stats.isFile()) return absolute;
  if (stats.isDirectory()) {
    const candidates = [
      path.join(absolute, 'index.js'),
      path.join(absolute, 'src', 'index.js'),
      path.join(absolute, 'src', 'core', 'analysisCore.js')
    ];
    for (const candidate of candidates) {
      const candidateStats = statOrNull(candidate);
      if (candidateStats && candidateStats.isFile()) return candidate;
    }
  }
  return null;
}

function tryResolvePackage(packageName, cwd) {
  const searchPaths = [cwd, __dirname, path.resolve(__dirname, '..', '..')];
  for (const base of searchPaths) {
    try {
      const resolved = require.resolve(packageName, { paths: [base] });
      if (statOrNull(resolved)) return resolved;
    } catch {
      // Try the next search path.
    }
  }
  return null;
}

/**
 * Resolves the shared analysis core entry point without hardcoding any
 * machine-specific path. Precedence is deterministic:
 *   1. explicit option (--core-path)
 *   2. NCA_NDA_CORE_PATH environment variable
 *   3. installed @nirqoba/analysis-core package (legacy nirqoba-analysis-core)
 *   4. vendor/analysis-core bundled with the CLI
 *
 * @param {{
 *   explicitPath?: string | null,
 *   env?: Record<string, string | undefined>,
 *   cwd?: string,
 *   packageNames?: Array<string>
 * }} [options]
 * @returns {{ entryPath: string, source: 'option' | 'env' | 'package' | 'bundled', tried: Array<{ source: string, target: string, resolved: string | null }> }}
 */
function resolveCorePath(options = {}) {
  const env = options.env || process.env;
  const cwd = options.cwd || process.cwd();
  const packageNames = Array.isArray(options.packageNames) ? options.packageNames : CORE_PACKAGE_NAMES;
  const tried = [];

  if (typeof options.explicitPath === 'string' && options.explicitPath.length > 0) {
    const resolved = resolveEntryFromPath(options.explicitPath, cwd);
    tried.push({ source: 'option', target: options.explicitPath, resolved });
    if (!resolved) {
      throw new CoreError(`Shared analysis core was not found at the path supplied with --core-path: ${options.explicitPath}`, {
        code: 'NCA_CORE_NOT_FOUND',
        details: {
          tried,
          envVar: CORE_ENV_VAR,
          packageNames: packageNames.slice(),
          hint: 'Pass --core-path with a valid shared analysis core entry point if the requested path is wrong.'
        }
      });
    }
    return { entryPath: resolved, source: 'option', tried };
  }

  const envValue = env[CORE_ENV_VAR];
  if (typeof envValue === 'string' && envValue.trim().length > 0) {
    const resolved = resolveEntryFromPath(envValue, cwd);
    tried.push({ source: 'env', target: envValue, resolved });
    if (!resolved) {
      throw new CoreError(`${CORE_ENV_VAR} is set but does not point to a readable shared analysis core entry point: ${envValue}`, {
        code: 'NCA_CORE_NOT_FOUND',
        details: {
          tried,
          envVar: CORE_ENV_VAR,
          packageNames: packageNames.slice(),
          hint: `Update ${CORE_ENV_VAR} to point to a valid shared analysis core entry point, or unset it.`
        }
      });
    }
    return { entryPath: resolved, source: 'env', tried };
  }

  for (const packageName of packageNames) {
    const resolved = tryResolvePackage(packageName, cwd);
    tried.push({ source: 'package', target: packageName, resolved });
    if (resolved) {
      return { entryPath: resolved, source: 'package', tried };
    }
  }

  const bundledCandidates = [
    path.resolve(__dirname, '..', '..', 'vendor', 'analysis-core', 'index.js'),
    path.resolve(__dirname, '..', '..', 'vendor', 'analysis-core', 'src', 'index.js')
  ];
  for (const candidate of bundledCandidates) {
    const resolved = resolveEntryFromPath(candidate, cwd);
    tried.push({ source: 'bundled', target: candidate, resolved });
    if (resolved) {
      return { entryPath: resolved, source: 'bundled', tried };
    }
  }

  throw new CoreError(
    `Unable to resolve the Shared Nirqoba Analysis Core. Set ${CORE_ENV_VAR}, pass --core-path <path>, or install @nirqoba/analysis-core.`,
    {
      code: 'NCA_CORE_NOT_FOUND',
      details: {
        tried,
        envVar: CORE_ENV_VAR,
        packageNames: packageNames.slice(),
        hint: `Set ${CORE_ENV_VAR} to the NDA src/index.js path or install the standalone @nirqoba/analysis-core package.`
      }
    }
  );
}

module.exports = {
  CORE_ENV_VAR,
  CORE_PACKAGE_NAMES,
  resolveEntryFromPath,
  resolveCorePath
};
