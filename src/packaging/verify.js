'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const {
  BUNDLE_MANIFEST_FILE,
  BUNDLE_MANIFEST_SCHEMA_VERSION,
  BUNDLED_CORE_DIR,
  RUNTIME_ENTRY
} = require('./bundle');
const { collectDirectoryFiles } = require('./archive');
const { CORE_MANIFEST_FILE, CORE_MANIFEST_SCHEMA_VERSION } = require('./extractCore');
const { PackagingError } = require('./errors');
const { compareText, hashContent } = require('./util');

const SHA256_PATTERN = /^[0-9a-f]{64}$/;

function verifyError(message, details = {}, cause) {
  return new PackagingError(message, {
    code: 'NCA_PACKAGE_VERIFY_FAILED',
    details,
    cause
  });
}

function statOrNull(targetPath) {
  try {
    return fs.statSync(targetPath);
  } catch {
    return null;
  }
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isSafeManifestPath(value) {
  if (!isNonEmptyString(value)) return false;
  if (value.includes('\\') || value.includes('\0')) return false;
  if (value.startsWith('/') || /^[A-Za-z]:/.test(value)) return false;
  const segments = value.split('/');
  if (segments.some((segment) => segment.length === 0 || segment === '.' || segment === '..')) return false;
  return true;
}

function readJsonFile(targetPath, label, details, invalidReason) {
  const stats = statOrNull(targetPath);
  if (!stats || !stats.isFile()) {
    throw verifyError(`${label} was not found: ${targetPath}`, { ...details, reason: 'manifest-missing' });
  }
  let raw;
  try {
    raw = fs.readFileSync(targetPath, 'utf8');
  } catch (error) {
    throw verifyError(`Failed to read ${label}: ${error.message}`, {
      ...details,
      reason: 'manifest-unreadable',
      osCode: error && typeof error.code === 'string' ? error.code : null
    }, error);
  }
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw verifyError(`${label} is not valid JSON: ${error.message}`, {
      ...details,
      reason: invalidReason
    }, error);
  }
}

function validateManifest(manifest, manifestPath) {
  function invalid(field, problem) {
    return verifyError(`Standalone bundle manifest has an invalid ${field} field.`, {
      manifestPath,
      reason: 'manifest-invalid',
      field,
      problem: problem || null
    });
  }
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw verifyError('Standalone bundle manifest must contain a JSON object.', {
      manifestPath,
      reason: 'manifest-invalid',
      field: null,
      problem: 'not-an-object'
    });
  }
  if (manifest.schemaVersion !== BUNDLE_MANIFEST_SCHEMA_VERSION) {
    throw invalid('schemaVersion', `expected-${BUNDLE_MANIFEST_SCHEMA_VERSION}`);
  }
  if (!isNonEmptyString(manifest.name)) throw invalid('name', 'missing');
  if (!isNonEmptyString(manifest.version)) throw invalid('version', 'missing');
  if (manifest.entry !== RUNTIME_ENTRY) throw invalid('entry', `expected-${RUNTIME_ENTRY}`);

  if (!manifest.core || typeof manifest.core !== 'object' || Array.isArray(manifest.core)) {
    throw invalid('core', 'missing');
  }
  const core = manifest.core;
  if (!isNonEmptyString(core.name)) throw invalid('core.name', 'missing');
  if (!isNonEmptyString(core.version)) throw invalid('core.version', 'missing');
  if (core.path !== BUNDLED_CORE_DIR) throw invalid('core.path', `expected-${BUNDLED_CORE_DIR}`);
  if (!isSafeManifestPath(core.entry) || !core.entry.startsWith(`${BUNDLED_CORE_DIR}/`)) {
    throw invalid('core.entry', 'unsafe-or-outside-core');
  }
  if (!isSafeManifestPath(core.coreEntry) || !core.coreEntry.startsWith(`${BUNDLED_CORE_DIR}/`)) {
    throw invalid('core.coreEntry', 'unsafe-or-outside-core');
  }
  if (core.sourcePackage !== null && !isNonEmptyString(core.sourcePackage)) {
    throw invalid('core.sourcePackage', 'invalid');
  }
  if (typeof core.requiresSourcePackageJson !== 'boolean') {
    throw invalid('core.requiresSourcePackageJson', 'not-boolean');
  }
  if (core.licenseFile !== null && (!isSafeManifestPath(core.licenseFile) || !core.licenseFile.startsWith(`${BUNDLED_CORE_DIR}/`))) {
    throw invalid('core.licenseFile', 'unsafe-or-outside-core');
  }
  if (core.manifest !== `${BUNDLED_CORE_DIR}/${CORE_MANIFEST_FILE}`) {
    throw invalid('core.manifest', `expected-${BUNDLED_CORE_DIR}/${CORE_MANIFEST_FILE}`);
  }

  if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
    throw invalid('files', 'empty-or-not-an-array');
  }
  const seen = new Set();
  let previousPath = null;
  for (const record of manifest.files) {
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      throw invalid('files', 'entry-not-an-object');
    }
    if (!isSafeManifestPath(record.path)) throw invalid('files.path', 'invalid-path');
    if (record.path === BUNDLE_MANIFEST_FILE) {
      throw invalid('files.path', 'lists-manifest-itself');
    }
    if (seen.has(record.path)) {
      throw invalid('files.path', 'duplicate-path');
    }
    seen.add(record.path);
    if (!Number.isInteger(record.bytes) || record.bytes < 0) {
      throw invalid('files.bytes', 'invalid-size');
    }
    if (typeof record.sha256 !== 'string' || !SHA256_PATTERN.test(record.sha256)) {
      throw invalid('files.sha256', 'invalid-digest');
    }
    if (previousPath !== null && compareText(previousPath, record.path) > 0) {
      throw invalid('files', 'not-sorted');
    }
    previousPath = record.path;
  }
  return manifest;
}

function validateCoreManifest(coreManifest, manifest, coreManifestPath) {
  function mismatch(field) {
    return verifyError(`Bundled core manifest does not match the bundle manifest at ${field}.`, {
      coreManifestPath,
      reason: 'core-manifest-mismatch',
      field
    });
  }
  if (!coreManifest || typeof coreManifest !== 'object' || Array.isArray(coreManifest)) {
    throw verifyError('Bundled core manifest must contain a JSON object.', {
      coreManifestPath,
      reason: 'core-manifest-invalid',
      field: null
    });
  }
  if (coreManifest.schemaVersion !== CORE_MANIFEST_SCHEMA_VERSION) {
    throw verifyError(`Bundled core manifest schemaVersion must be ${CORE_MANIFEST_SCHEMA_VERSION}.`, {
      coreManifestPath,
      reason: 'core-manifest-invalid',
      field: 'schemaVersion'
    });
  }
  if (!isNonEmptyString(coreManifest.name)) {
    throw verifyError('Bundled core manifest is missing a valid name.', {
      coreManifestPath,
      reason: 'core-manifest-invalid',
      field: 'name'
    });
  }
  if (!isNonEmptyString(coreManifest.version)) {
    throw verifyError('Bundled core manifest is missing a valid version.', {
      coreManifestPath,
      reason: 'core-manifest-invalid',
      field: 'version'
    });
  }
  if (!isNonEmptyString(coreManifest.entry)) {
    throw verifyError('Bundled core manifest is missing a valid entry.', {
      coreManifestPath,
      reason: 'core-manifest-invalid',
      field: 'entry'
    });
  }
  if (!isNonEmptyString(coreManifest.coreEntry)) {
    throw verifyError('Bundled core manifest is missing a valid coreEntry.', {
      coreManifestPath,
      reason: 'core-manifest-invalid',
      field: 'coreEntry'
    });
  }
  if (coreManifest.sourcePackage !== null && coreManifest.sourcePackage !== undefined && !isNonEmptyString(coreManifest.sourcePackage)) {
    throw verifyError('Bundled core manifest has an invalid sourcePackage.', {
      coreManifestPath,
      reason: 'core-manifest-invalid',
      field: 'sourcePackage'
    });
  }
  if (coreManifest.licenseFile !== null && coreManifest.licenseFile !== undefined && !isNonEmptyString(coreManifest.licenseFile)) {
    throw verifyError('Bundled core manifest has an invalid licenseFile.', {
      coreManifestPath,
      reason: 'core-manifest-invalid',
      field: 'licenseFile'
    });
  }
  if (!Array.isArray(coreManifest.files) || coreManifest.files.length === 0) {
    throw verifyError('Bundled core manifest is missing its files list.', {
      coreManifestPath,
      reason: 'core-manifest-invalid',
      field: 'files'
    });
  }
  if (coreManifest.name !== manifest.core.name) throw mismatch('name');
  if (coreManifest.version !== manifest.core.version) throw mismatch('version');
  if ((coreManifest.sourcePackage === undefined ? null : coreManifest.sourcePackage) !== manifest.core.sourcePackage) {
    throw mismatch('sourcePackage');
  }
  if (`${BUNDLED_CORE_DIR}/${coreManifest.entry}` !== manifest.core.entry) throw mismatch('entry');
  if (`${BUNDLED_CORE_DIR}/${coreManifest.coreEntry}` !== manifest.core.coreEntry) throw mismatch('coreEntry');
}

/**
 * Verifies a standalone NCA bundle directory: validates the bundle manifest,
 * confirms the exact file set and content hashes, checks package metadata, and
 * cross-checks the vendored core manifest and entry paths.
 *
 * @param {string} bundleDir
 * @returns {object}
 */
function verifyStandaloneBundle(bundleDir) {
  if (typeof bundleDir !== 'string' || bundleDir.trim().length === 0) {
    throw new TypeError('verifyStandaloneBundle(bundleDir): bundleDir must be a non-empty string');
  }
  const resolvedDir = path.resolve(bundleDir);
  const dirStats = statOrNull(resolvedDir);
  if (!dirStats || !dirStats.isDirectory()) {
    throw verifyError(`Standalone bundle directory was not found: ${resolvedDir}`, {
      bundleDir: resolvedDir,
      reason: 'bundle-not-directory'
    });
  }
  const manifestPath = path.join(resolvedDir, BUNDLE_MANIFEST_FILE);
  const manifest = validateManifest(
    readJsonFile(
      manifestPath,
      'standalone bundle manifest',
      { bundleDir: resolvedDir, manifestPath },
      'manifest-invalid-json'
    ),
    manifestPath
  );

  let actualFiles;
  try {
    actualFiles = collectDirectoryFiles(resolvedDir);
  } catch (error) {
    if (error instanceof PackagingError && error.code === 'NCA_PACKAGE_ARCHIVE_INVALID') {
      throw verifyError(`Standalone bundle contains an unsupported entry: ${error.message}`, {
        bundleDir: resolvedDir,
        reason: 'unsupported-entry',
        entry: error.details ? error.details.path : null
      }, error);
    }
    throw error;
  }
  const actualMap = new Map(actualFiles.map((file) => [file.path, file]));
  const manifestPaths = new Set();
  for (const record of manifest.files) {
    manifestPaths.add(record.path);
    const actual = actualMap.get(record.path);
    if (!actual) {
      throw verifyError(`Bundled file listed in the manifest is missing: ${record.path}`, {
        bundleDir: resolvedDir,
        path: record.path,
        reason: 'file-missing'
      });
    }
    let content;
    try {
      content = fs.readFileSync(actual.absolutePath);
    } catch (error) {
      throw verifyError(`Failed to read bundled file ${record.path}: ${error.message}`, {
        bundleDir: resolvedDir,
        path: record.path,
        reason: 'file-unreadable',
        osCode: error && typeof error.code === 'string' ? error.code : null
      }, error);
    }
    if (content.length !== record.bytes) {
      throw verifyError(`Bundled file size mismatch for ${record.path}.`, {
        bundleDir: resolvedDir,
        path: record.path,
        reason: 'file-mismatch',
        expectedBytes: record.bytes,
        actualBytes: content.length
      });
    }
    const digest = hashContent(content);
    if (digest !== record.sha256) {
      throw verifyError(`Bundled file hash mismatch for ${record.path}.`, {
        bundleDir: resolvedDir,
        path: record.path,
        reason: 'file-mismatch',
        expectedSha256: record.sha256,
        actualSha256: digest
      });
    }
  }
  for (const actual of actualFiles) {
    if (actual.path === BUNDLE_MANIFEST_FILE) continue;
    if (!manifestPaths.has(actual.path)) {
      throw verifyError(`Standalone bundle contains an unexpected file: ${actual.path}`, {
        bundleDir: resolvedDir,
        path: actual.path,
        reason: 'unexpected-file'
      });
    }
  }

  const packageJsonPath = path.join(resolvedDir, 'package.json');
  if (!actualMap.has('package.json')) {
    throw verifyError('Standalone bundle is missing package.json.', {
      bundleDir: resolvedDir,
      path: 'package.json',
      reason: 'file-missing'
    });
  }
  let bundlePackage;
  try {
    bundlePackage = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  } catch (error) {
    throw verifyError(`Standalone bundle package.json is not valid JSON: ${error.message}`, {
      bundleDir: resolvedDir,
      path: 'package.json',
      reason: 'package-json-invalid'
    }, error);
  }
  if (!bundlePackage || typeof bundlePackage !== 'object' || Array.isArray(bundlePackage)) {
    throw verifyError('Standalone bundle package.json must contain a JSON object.', {
      bundleDir: resolvedDir,
      path: 'package.json',
      reason: 'package-json-invalid'
    });
  }
  if (bundlePackage.name !== manifest.name) {
    throw verifyError('Standalone bundle package.json name does not match the bundle manifest.', {
      bundleDir: resolvedDir,
      path: 'package.json',
      reason: 'package-json-mismatch',
      field: 'name'
    });
  }
  if (bundlePackage.version !== manifest.version) {
    throw verifyError('Standalone bundle package.json version does not match the bundle manifest.', {
      bundleDir: resolvedDir,
      path: 'package.json',
      reason: 'package-json-mismatch',
      field: 'version'
    });
  }

  const coreManifestRelative = manifest.core.manifest;
  const coreManifestPath = path.join(resolvedDir, ...coreManifestRelative.split('/'));
  const coreManifestStats = statOrNull(coreManifestPath);
  if (!coreManifestStats || !coreManifestStats.isFile()) {
    throw verifyError(`Bundled core manifest is missing: ${coreManifestRelative}`, {
      bundleDir: resolvedDir,
      path: coreManifestRelative,
      reason: 'core-manifest-missing'
    });
  }
  let coreManifest;
  try {
    coreManifest = JSON.parse(fs.readFileSync(coreManifestPath, 'utf8'));
  } catch (error) {
    throw verifyError(`Bundled core manifest is not valid JSON: ${error.message}`, {
      bundleDir: resolvedDir,
      path: coreManifestRelative,
      reason: 'core-manifest-invalid-json'
    }, error);
  }
  validateCoreManifest(coreManifest, manifest, coreManifestPath);
  for (const field of ['entry', 'coreEntry']) {
    const relative = manifest.core[field];
    if (!actualMap.has(relative)) {
      throw verifyError(`Bundled core ${field} is missing: ${relative}`, {
        bundleDir: resolvedDir,
        path: relative,
        reason: 'core-entry-missing',
        field
      });
    }
  }

  return {
    bundleDir: resolvedDir,
    manifestPath,
    packageName: manifest.name,
    version: manifest.version,
    entryPath: path.join(resolvedDir, ...RUNTIME_ENTRY.split('/')),
    fileCount: manifest.files.length,
    filesVerified: manifest.files.length,
    core: {
      name: manifest.core.name,
      version: manifest.core.version,
      path: manifest.core.path,
      entry: manifest.core.entry,
      coreEntry: manifest.core.coreEntry,
      sourcePackage: manifest.core.sourcePackage,
      requiresSourcePackageJson: manifest.core.requiresSourcePackageJson,
      licenseFile: manifest.core.licenseFile,
      manifest: manifest.core.manifest
    },
    manifest
  };
}

function cleanCoreEnv(env) {
  const clean = {};
  const source = env && typeof env === 'object' ? env : process.env;
  for (const key of Object.keys(source)) {
    const upper = key.toUpperCase();
    if (upper === 'NCA_NDA_CORE_PATH' || upper === 'NODE_PATH') continue;
    clean[key] = source[key];
  }
  return clean;
}

/**
 * Executes the bundled CLI doctor command with shared-core environment
 * overrides removed and confirms that the CLI loads the vendored core.
 *
 * @param {string} bundleDir
 * @param {{ env?: Record<string, string | undefined>, cwd?: string }} [options]
 * @returns {object}
 */
function runStandaloneDoctor(bundleDir, options = {}) {
  if (typeof bundleDir !== 'string' || bundleDir.trim().length === 0) {
    throw new TypeError('runStandaloneDoctor(bundleDir): bundleDir must be a non-empty string');
  }
  const opts = options && typeof options === 'object' ? options : {};
  const resolvedDir = path.resolve(opts.cwd && typeof opts.cwd === 'string' ? opts.cwd : process.cwd(), bundleDir);
  const entryPath = path.join(resolvedDir, ...RUNTIME_ENTRY.split('/'));
  const entryStats = statOrNull(entryPath);
  if (!entryStats || !entryStats.isFile()) {
    throw verifyError(`Bundled CLI entry point was not found: ${entryPath}`, {
      bundleDir: resolvedDir,
      path: RUNTIME_ENTRY,
      reason: 'cli-entry-missing'
    });
  }
  const run = spawnSync(process.execPath, [entryPath, 'doctor', '--format', 'json'], {
    cwd: resolvedDir,
    env: cleanCoreEnv(opts.env),
    encoding: 'utf8',
    windowsHide: true
  });
  if (run.error) {
    throw verifyError(`Failed to execute bundled CLI doctor: ${run.error.message}`, {
      bundleDir: resolvedDir,
      reason: 'doctor-spawn-failed',
      osCode: run.error && typeof run.error.code === 'string' ? run.error.code : null
    }, run.error);
  }
  const stdout = typeof run.stdout === 'string' ? run.stdout : '';
  const stderr = typeof run.stderr === 'string' ? run.stderr : '';
  let parsed;
  try {
    parsed = JSON.parse(stdout);
  } catch (error) {
    throw verifyError('Bundled CLI doctor did not produce valid JSON output.', {
      bundleDir: resolvedDir,
      reason: 'doctor-invalid-output',
      exitCode: run.status,
      stderr: stderr.trim()
    }, error);
  }
  const coreReport = parsed && parsed.data && parsed.data.core ? parsed.data.core : null;
  if (run.status !== 0 || !parsed || parsed.ok !== true || !parsed.data || parsed.data.healthy !== true) {
    throw verifyError('Bundled CLI doctor reported an unhealthy runtime or core.', {
      bundleDir: resolvedDir,
      reason: 'doctor-unhealthy',
      exitCode: run.status,
      commandExitCode: parsed && parsed.exitCode !== undefined ? parsed.exitCode : null,
      core: coreReport,
      stderr: stderr.trim()
    });
  }
  if (!coreReport || coreReport.resolved !== true || coreReport.source !== 'bundled') {
    throw verifyError('Bundled CLI doctor did not resolve the vendored analysis core.', {
      bundleDir: resolvedDir,
      reason: 'doctor-core-source',
      exitCode: run.status,
      source: coreReport && coreReport.source !== undefined ? coreReport.source : null
    });
  }
  return {
    healthy: true,
    source: coreReport.source,
    exitCode: run.status,
    tool: parsed.tool || null,
    core: parsed.core || null,
    coreEntryPath: coreReport.entryPath || null,
    capabilities: coreReport.capabilities || null
  };
}

module.exports = {
  verifyStandaloneBundle,
  runStandaloneDoctor
};
