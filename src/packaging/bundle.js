'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { PackagingError } = require('./errors');
const {
  CORE_MANIFEST_FILE,
  createStandaloneCorePackage,
  findCorePackageRoot,
  resolveCoreEntry
} = require('./extractCore');
const { prepareOutputDir } = require('./output');
const { compareText, hashContent, isPathWithin, toPosixPath } = require('./util');

const BUNDLE_MANIFEST_FILE = 'nca-bundle-manifest.json';
const BUNDLE_MANIFEST_SCHEMA_VERSION = 1;
const BUNDLED_CORE_DIR = 'vendor/analysis-core';
const RUNTIME_ENTRY = 'bin/nca.js';

function statOrNull(targetPath) {
  try {
    return fs.statSync(targetPath);
  } catch {
    return null;
  }
}

function readPackageJson(packageJsonPath) {
  let raw;
  try {
    raw = fs.readFileSync(packageJsonPath, 'utf8');
  } catch (error) {
    throw new PackagingError(`Failed to read CLI package.json at ${packageJsonPath}: ${error.message}`, {
      code: 'NCA_PACKAGE_SOURCE_INVALID',
      details: {
        packageJsonPath,
        reason: 'unreadable-package-json',
        osCode: error && typeof error.code === 'string' ? error.code : null
      },
      cause: error
    });
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new PackagingError(`CLI package.json at ${packageJsonPath} is not valid JSON: ${error.message}`, {
      code: 'NCA_PACKAGE_SOURCE_INVALID',
      details: {
        packageJsonPath,
        reason: 'invalid-package-json'
      },
      cause: error
    });
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new PackagingError(`CLI package.json at ${packageJsonPath} must contain a JSON object.`, {
      code: 'NCA_PACKAGE_SOURCE_INVALID',
      details: {
        packageJsonPath,
        reason: 'invalid-package-json'
      }
    });
  }
  if (typeof parsed.name !== 'string' || parsed.name.trim().length === 0) {
    throw new PackagingError(`CLI package.json at ${packageJsonPath} must define a non-empty name.`, {
      code: 'NCA_PACKAGE_SOURCE_INVALID',
      details: {
        packageJsonPath,
        reason: 'missing-name'
      }
    });
  }
  if (typeof parsed.version !== 'string' || parsed.version.trim().length === 0) {
    throw new PackagingError(`CLI package.json at ${packageJsonPath} must define a non-empty version.`, {
      code: 'NCA_PACKAGE_SOURCE_INVALID',
      details: {
        packageJsonPath,
        reason: 'missing-version'
      }
    });
  }
  return parsed;
}

function normalizeFilesEntry(rawEntry) {
  if (typeof rawEntry !== 'string') {
    throw new PackagingError('CLI package.json "files" entries must be strings.', {
      code: 'NCA_PACKAGE_SOURCE_INVALID',
      details: {
        entry: rawEntry,
        reason: 'invalid-files-entry'
      }
    });
  }
  let normalized = toPosixPath(rawEntry).trim();
  while (normalized.startsWith('./')) normalized = normalized.slice(2);
  normalized = normalized.replace(/\/+$/, '');
  if (
    normalized.length === 0
    || normalized === '.'
    || normalized.startsWith('/')
    || /^[A-Za-z]:/.test(normalized)
    || normalized.includes('\0')
    || normalized.split('/').includes('..')
  ) {
    throw new PackagingError(`CLI package.json "files" entry is not a safe relative path: ${rawEntry}`, {
      code: 'NCA_PACKAGE_SOURCE_INVALID',
      details: {
        entry: rawEntry,
        reason: 'invalid-files-entry'
      }
    });
  }
  return normalized;
}

function resolveCopyEntries(sourcePackage, cwd) {
  if (!Array.isArray(sourcePackage.files) || sourcePackage.files.length === 0) {
    throw new PackagingError('CLI package.json must define a non-empty "files" array for standalone packaging.', {
      code: 'NCA_PACKAGE_SOURCE_INVALID',
      details: {
        reason: 'missing-files'
      }
    });
  }
  const seen = new Set();
  const entries = [];
  for (const rawEntry of sourcePackage.files) {
    const normalized = normalizeFilesEntry(rawEntry);
    if (normalized === 'package.json' || normalized === BUNDLE_MANIFEST_FILE) continue;
    if (normalized === 'vendor' || normalized.startsWith('vendor/')) continue;
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    entries.push(normalized);
  }
  if (entries.length === 0) {
    throw new PackagingError('CLI package.json "files" does not list any runtime files to bundle.', {
      code: 'NCA_PACKAGE_SOURCE_INVALID',
      details: {
        reason: 'empty-runtime-files'
      }
    });
  }
  return entries.map((entry) => ({ relativePath: entry, absolutePath: path.join(cwd, ...entry.split('/')) }));
}

function collectRuntimeEntryFiles(rootDir, entryRelative) {
  const absolute = path.join(rootDir, ...entryRelative.split('/'));
  let stats;
  try {
    stats = fs.lstatSync(absolute);
  } catch (error) {
    throw new PackagingError(`CLI package file listed in "files" was not found: ${entryRelative}`, {
      code: 'NCA_PACKAGE_SOURCE_INVALID',
      details: {
        path: entryRelative,
        reason: 'missing-package-file',
        osCode: error && typeof error.code === 'string' ? error.code : null
      },
      cause: error
    });
  }
  const files = [];
  function walk(currentAbsolute, currentRelative) {
    const entries = fs.readdirSync(currentAbsolute, { withFileTypes: true })
      .map((entry) => entry.name)
      .sort(compareText);
    for (const name of entries) {
      const childAbsolute = path.join(currentAbsolute, name);
      const childRelative = `${currentRelative}/${toPosixPath(name)}`;
      const childStats = fs.lstatSync(childAbsolute);
      if (childStats.isDirectory()) {
        walk(childAbsolute, childRelative);
      } else if (childStats.isFile()) {
        files.push({ relativePath: childRelative, absolutePath: childAbsolute });
      } else {
        throw new PackagingError(`Unsupported entry in CLI runtime files: ${childRelative}`, {
          code: 'NCA_PACKAGE_SOURCE_INVALID',
          details: {
            path: childRelative,
            reason: 'unsupported-package-entry'
          }
        });
      }
    }
  }
  if (stats.isSymbolicLink()) {
    throw new PackagingError(`Unsupported symbolic link in CLI runtime files: ${entryRelative}`, {
      code: 'NCA_PACKAGE_SOURCE_INVALID',
      details: {
        path: entryRelative,
        reason: 'unsupported-package-entry'
      }
    });
  }
  if (stats.isFile()) {
    files.push({ relativePath: entryRelative, absolutePath: absolute });
  } else if (stats.isDirectory()) {
    walk(absolute, entryRelative);
  } else {
    throw new PackagingError(`Unsupported entry in CLI runtime files: ${entryRelative}`, {
      code: 'NCA_PACKAGE_SOURCE_INVALID',
      details: {
        path: entryRelative,
        reason: 'unsupported-package-entry'
      }
    });
  }
  return files;
}

function collectRuntimeFiles(rootDir, copyEntries) {
  const fileMap = new Map();
  for (const entry of copyEntries) {
    const collected = collectRuntimeEntryFiles(rootDir, entry.relativePath);
    for (const file of collected) {
      if (fileMap.has(file.relativePath)) {
        throw new PackagingError(`Duplicate CLI runtime file: ${file.relativePath}`, {
          code: 'NCA_PACKAGE_SOURCE_INVALID',
          details: {
            path: file.relativePath,
            reason: 'duplicate-package-file'
          }
        });
      }
      let content;
      try {
        content = fs.readFileSync(file.absolutePath);
      } catch (error) {
        throw new PackagingError(`Failed to read CLI runtime file ${file.absolutePath}: ${error.message}`, {
          code: 'NCA_PACKAGE_SOURCE_INVALID',
          details: {
            path: file.relativePath,
            reason: 'unreadable-package-file',
            osCode: error && typeof error.code === 'string' ? error.code : null
          },
          cause: error
        });
      }
      fileMap.set(file.relativePath, {
        relativePath: file.relativePath,
        content,
        bytes: content.length,
        sha256: hashContent(content)
      });
    }
  }
  return fileMap;
}

function listDependencyNames(sourcePackage) {
  const names = new Set();
  for (const field of ['dependencies', 'optionalDependencies']) {
    const deps = sourcePackage[field];
    if (deps && typeof deps === 'object' && !Array.isArray(deps)) {
      for (const name of Object.keys(deps)) names.add(name);
    }
  }
  return Array.from(names).sort(compareText);
}

function buildBundlePackageJson(sourcePackage, copyEntries) {
  const files = copyEntries.map((entry) => entry.relativePath);
  if (!files.includes('vendor')) files.push('vendor');
  const generated = {
    name: sourcePackage.name.trim(),
    version: sourcePackage.version.trim()
  };
  if (typeof sourcePackage.description === 'string' && sourcePackage.description.trim().length > 0) {
    generated.description = sourcePackage.description.trim();
  }
  generated.license = typeof sourcePackage.license === 'string' && sourcePackage.license.trim().length > 0
    ? sourcePackage.license.trim()
    : 'UNLICENSED';
  generated.main = typeof sourcePackage.main === 'string' && sourcePackage.main.trim().length > 0
    ? sourcePackage.main.trim()
    : 'src/index.js';
  generated.bin = sourcePackage.bin !== undefined ? sourcePackage.bin : { nca: RUNTIME_ENTRY };
  if (sourcePackage.exports !== undefined) {
    generated.exports = sourcePackage.exports;
  }
  generated.files = files;
  if (sourcePackage.engines && typeof sourcePackage.engines === 'object' && !Array.isArray(sourcePackage.engines)) {
    generated.engines = sourcePackage.engines;
  }
  if (Array.isArray(sourcePackage.keywords)) {
    generated.keywords = sourcePackage.keywords;
  }
  return generated;
}

function writeFile(outDir, relativePath, content) {
  const targetPath = path.join(outDir, ...relativePath.split('/'));
  try {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, content);
  } catch (error) {
    throw new PackagingError(`Failed to write bundled file ${targetPath}: ${error.message}`, {
      code: 'NCA_PACKAGE_WRITE_FAILED',
      details: {
        path: targetPath,
        osCode: error && typeof error.code === 'string' ? error.code : null
      },
      cause: error
    });
  }
  return targetPath;
}

function buildFileRecords(fileMap, extraRecords) {
  const records = new Map();
  for (const file of fileMap.values()) {
    records.set(file.relativePath, {
      path: file.relativePath,
      bytes: file.bytes,
      sha256: file.sha256
    });
  }
  for (const record of extraRecords) {
    if (records.has(record.path)) {
      throw new PackagingError(`Generated bundle file conflicts with a runtime file: ${record.path}`, {
        code: 'NCA_PACKAGE_SOURCE_INVALID',
        details: {
          path: record.path,
          reason: 'generated-file-conflict'
        }
      });
    }
    records.set(record.path, record);
  }
  return Array.from(records.values()).sort((left, right) => compareText(left.path, right.path));
}

/**
 * Builds a standalone NCA bundle directory containing the CLI runtime, a
 * vendored extraction of the shared analysis core, and deterministic package
 * and bundle metadata. Runtime dependencies are not supported; the bundle is
 * self-contained and resolves its core from vendor/analysis-core.
 *
 * @param {{
 *   corePath: string,
 *   outDir: string,
 *   cwd?: string,
 *   overwrite?: boolean,
 *   packageRoot?: string
 * }} options
 * @returns {object}
 */
function createStandaloneBundle(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const cwd = typeof opts.cwd === 'string' && opts.cwd.length > 0 ? opts.cwd : process.cwd();
  if (typeof opts.corePath !== 'string' || opts.corePath.trim().length === 0) {
    throw new TypeError('createStandaloneBundle(options): corePath must be a non-empty string');
  }
  if (typeof opts.outDir !== 'string' || opts.outDir.trim().length === 0) {
    throw new TypeError('createStandaloneBundle(options): outDir must be a non-empty string');
  }
  if (opts.packageRoot !== undefined && (typeof opts.packageRoot !== 'string' || opts.packageRoot.trim().length === 0)) {
    throw new TypeError('createStandaloneBundle(options): packageRoot must be a non-empty string when provided');
  }
  const packageRoot = typeof opts.packageRoot === 'string'
    ? path.resolve(cwd, opts.packageRoot)
    : path.resolve(__dirname, '..', '..');
  const packageStats = statOrNull(packageRoot);
  if (!packageStats || !packageStats.isDirectory()) {
    throw new PackagingError(`CLI package root is not a directory: ${packageRoot}`, {
      code: 'NCA_PACKAGE_SOURCE_INVALID',
      details: {
        packageRoot,
        reason: 'missing-package-root'
      }
    });
  }
  const packageJsonPath = path.join(packageRoot, 'package.json');
  if (!statOrNull(packageJsonPath)) {
    throw new PackagingError(`CLI package root does not contain package.json: ${packageRoot}`, {
      code: 'NCA_PACKAGE_SOURCE_INVALID',
      details: {
        packageRoot,
        reason: 'missing-package-json'
      }
    });
  }
  const sourcePackage = readPackageJson(packageJsonPath);
  const dependencyNames = listDependencyNames(sourcePackage);
  if (dependencyNames.length > 0) {
    throw new PackagingError('Standalone CLI packaging does not support runtime dependencies.', {
      code: 'NCA_PACKAGE_SOURCE_INVALID',
      details: {
        packageJsonPath,
        reason: 'runtime-dependencies-unsupported',
        dependencies: dependencyNames
      }
    });
  }

  const copyEntries = resolveCopyEntries(sourcePackage, packageRoot);
  const runtimeFiles = collectRuntimeFiles(packageRoot, copyEntries);
  if (!runtimeFiles.has(RUNTIME_ENTRY)) {
    throw new PackagingError(`CLI package root must include the runtime entry point ${RUNTIME_ENTRY}.`, {
      code: 'NCA_PACKAGE_SOURCE_INVALID',
      details: {
        packageRoot,
        entry: RUNTIME_ENTRY,
        reason: 'missing-cli-entry'
      }
    });
  }

  const coreEntryPath = resolveCoreEntry(opts.corePath, { cwd });
  const coreSource = findCorePackageRoot(coreEntryPath);
  const resolvedOut = path.resolve(cwd, opts.outDir);
  if (isPathWithin(coreSource.rootDir, resolvedOut)) {
    throw new PackagingError(`Refusing to write standalone bundle output inside the core source root ${coreSource.rootDir}.`, {
      code: 'NCA_PACKAGE_OUTPUT_INVALID',
      details: {
        outDir: resolvedOut,
        coreRoot: coreSource.rootDir,
        reason: 'output-inside-core-source'
      }
    });
  }
  if (isPathWithin(resolvedOut, coreSource.rootDir)) {
    throw new PackagingError(`Refusing to use ${resolvedOut} as standalone bundle output because it contains the core source root ${coreSource.rootDir}.`, {
      code: 'NCA_PACKAGE_OUTPUT_INVALID',
      details: {
        outDir: resolvedOut,
        coreRoot: coreSource.rootDir,
        reason: 'output-contains-core-source'
      }
    });
  }
  for (const entry of copyEntries) {
    const entryRoot = path.join(packageRoot, ...entry.relativePath.split('/'));
    if (isPathWithin(entryRoot, resolvedOut)) {
      throw new PackagingError(`Refusing to write standalone bundle output inside a bundled runtime path: ${entryRoot}`, {
        code: 'NCA_PACKAGE_OUTPUT_INVALID',
        details: {
          outDir: resolvedOut,
          runtimePath: entryRoot,
          reason: 'output-inside-runtime'
        }
      });
    }
  }

  const outputDir = prepareOutputDir(resolvedOut, {
    cwd,
    sourceRoot: packageRoot,
    overwrite: opts.overwrite === true
  });

  const orderedRuntimeFiles = Array.from(runtimeFiles.values())
    .sort((left, right) => compareText(left.relativePath, right.relativePath));
  for (const file of orderedRuntimeFiles) {
    writeFile(outputDir, file.relativePath, file.content);
  }

  const coreDir = path.join(outputDir, ...BUNDLED_CORE_DIR.split('/'));
  const coreResult = createStandaloneCorePackage({
    corePath: coreEntryPath,
    outDir: coreDir,
    cwd,
    overwrite: false
  });

  const bundlePackageJson = buildBundlePackageJson(sourcePackage, copyEntries);
  const bundlePackageContent = Buffer.from(`${JSON.stringify(bundlePackageJson, null, 2)}\n`, 'utf8');
  writeFile(outputDir, 'package.json', bundlePackageContent);

  const extraRecords = [
    {
      path: 'package.json',
      bytes: bundlePackageContent.length,
      sha256: hashContent(bundlePackageContent)
    }
  ];
  for (const coreFile of coreResult.manifest.files) {
    extraRecords.push({
      path: `${BUNDLED_CORE_DIR}/${coreFile.path}`,
      bytes: coreFile.bytes,
      sha256: coreFile.sha256
    });
  }
  const coreManifestContent = Buffer.from(`${JSON.stringify(coreResult.manifest, null, 2)}\n`, 'utf8');
  extraRecords.push({
    path: `${BUNDLED_CORE_DIR}/${CORE_MANIFEST_FILE}`,
    bytes: coreManifestContent.length,
    sha256: hashContent(coreManifestContent)
  });
  const fileRecords = buildFileRecords(runtimeFiles, extraRecords);

  const manifest = {
    schemaVersion: BUNDLE_MANIFEST_SCHEMA_VERSION,
    name: bundlePackageJson.name,
    version: bundlePackageJson.version,
    entry: RUNTIME_ENTRY,
    core: {
      name: coreResult.packageName,
      version: coreResult.version,
      path: BUNDLED_CORE_DIR,
      entry: `${BUNDLED_CORE_DIR}/${coreResult.mainRelative}`,
      coreEntry: `${BUNDLED_CORE_DIR}/${coreResult.entryRelative}`,
      sourcePackage: coreResult.sourcePackage,
      requiresSourcePackageJson: coreResult.requiresSourcePackageJson,
      licenseFile: coreResult.licenseFile ? `${BUNDLED_CORE_DIR}/${coreResult.licenseFile}` : null,
      manifest: `${BUNDLED_CORE_DIR}/${CORE_MANIFEST_FILE}`
    },
    files: fileRecords
  };
  const manifestBuffer = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  const manifestPath = writeFile(outputDir, BUNDLE_MANIFEST_FILE, manifestBuffer);

  return {
    outDir: outputDir,
    manifestPath,
    packageJsonPath: path.join(outputDir, 'package.json'),
    entryPath: path.join(outputDir, ...RUNTIME_ENTRY.split('/')),
    coreDir,
    coreEntryPath: path.join(coreDir, ...coreResult.mainRelative.split('/')),
    coreManifestPath: path.join(coreDir, CORE_MANIFEST_FILE),
    packageName: bundlePackageJson.name,
    version: bundlePackageJson.version,
    core: coreResult,
    fileCount: manifest.files.length,
    manifest
  };
}

module.exports = {
  BUNDLE_MANIFEST_FILE,
  BUNDLE_MANIFEST_SCHEMA_VERSION,
  BUNDLED_CORE_DIR,
  RUNTIME_ENTRY,
  createStandaloneBundle
};
