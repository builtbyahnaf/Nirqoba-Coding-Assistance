'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { resolveEntryFromPath } = require('../core/resolve');
const { PackagingError } = require('./errors');
const { prepareOutputDir } = require('./output');
const { collectRequireGraph } = require('./requireGraph');
const { compareText, hashContent, isPathWithin, toPosixPath } = require('./util');

const STANDALONE_CORE_NAME = '@nirqoba/analysis-core';
const CORE_MANIFEST_FILE = 'nca-core-manifest.json';
const CORE_MANIFEST_SCHEMA_VERSION = 1;
const DEFAULT_ENGINES_NODE = '>=20.0.0';
const LICENSE_CANDIDATES = Object.freeze(['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'LICENSE.rst']);

function statOrNull(targetPath) {
  try {
    return fs.statSync(targetPath);
  } catch {
    return null;
  }
}

/**
 * Resolves a core entry path (package root, directory, or entry file) without
 * using any machine-specific default.
 *
 * @param {string} inputPath
 * @param {{ cwd?: string }} [options]
 * @returns {string} resolved entry file path
 */
function resolveCoreEntry(inputPath, options = {}) {
  if (typeof inputPath !== 'string' || inputPath.trim().length === 0) {
    throw new TypeError('resolveCoreEntry(inputPath): inputPath must be a non-empty string');
  }
  const cwd = typeof options.cwd === 'string' && options.cwd.length > 0 ? options.cwd : process.cwd();
  const resolved = resolveEntryFromPath(inputPath, cwd);
  if (!resolved) {
    const absolute = path.resolve(cwd, inputPath);
    throw new PackagingError(`Shared analysis core entry point was not found: ${absolute}`, {
      code: 'NCA_PACKAGE_CORE_NOT_FOUND',
      details: {
        path: absolute,
        hint: 'Pass a path to the shared core index.js file or its package root directory.'
      }
    });
  }
  const absoluteEntry = path.resolve(resolved);
  const stats = statOrNull(absoluteEntry);
  if (!stats || !stats.isFile()) {
    throw new PackagingError(`Shared analysis core entry point is not a file: ${absoluteEntry}`, {
      code: 'NCA_PACKAGE_CORE_NOT_FOUND',
      details: { path: absoluteEntry }
    });
  }
  return absoluteEntry;
}

function readPackageJsonFile(packageJsonPath) {
  let raw;
  try {
    raw = fs.readFileSync(packageJsonPath, 'utf8');
  } catch (error) {
    throw new PackagingError(`Failed to read source package.json at ${packageJsonPath}: ${error.message}`, {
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
    throw new PackagingError(`Source package.json at ${packageJsonPath} is not valid JSON: ${error.message}`, {
      code: 'NCA_PACKAGE_SOURCE_INVALID',
      details: {
        packageJsonPath,
        reason: 'invalid-package-json'
      },
      cause: error
    });
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new PackagingError(`Source package.json at ${packageJsonPath} must contain a JSON object.`, {
      code: 'NCA_PACKAGE_SOURCE_INVALID',
      details: {
        packageJsonPath,
        reason: 'invalid-package-json'
      }
    });
  }
  if (typeof parsed.version !== 'string' || parsed.version.trim().length === 0) {
    throw new PackagingError(`Source package.json at ${packageJsonPath} must define a non-empty version.`, {
      code: 'NCA_PACKAGE_SOURCE_INVALID',
      details: {
        packageJsonPath,
        reason: 'missing-version'
      }
    });
  }
  return parsed;
}

/**
 * Finds the package root that owns a core entry point by walking up to the
 * nearest package.json and validates its metadata.
 *
 * @param {string} entryPath
 * @returns {{ rootDir: string, entryPath: string, packageJsonPath: string, packageJson: object }}
 */
function findCorePackageRoot(entryPath) {
  if (typeof entryPath !== 'string' || entryPath.trim().length === 0) {
    throw new TypeError('findCorePackageRoot(entryPath): entryPath must be a non-empty string');
  }
  const resolvedEntry = path.resolve(entryPath);
  let current = path.dirname(resolvedEntry);
  while (true) {
    const candidate = path.join(current, 'package.json');
    const stats = statOrNull(candidate);
    if (stats && stats.isFile()) {
      if (candidate === resolvedEntry) {
        throw new PackagingError('The shared core entry point must be a JavaScript module, not package.json.', {
          code: 'NCA_PACKAGE_SOURCE_INVALID',
          details: {
            entryPath: resolvedEntry,
            reason: 'entry-is-manifest'
          }
        });
      }
      const packageJson = readPackageJsonFile(candidate);
      return {
        rootDir: current,
        entryPath: resolvedEntry,
        packageJsonPath: candidate,
        packageJson
      };
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  throw new PackagingError(`No package.json found above shared core entry point ${resolvedEntry}.`, {
    code: 'NCA_PACKAGE_SOURCE_INVALID',
    details: {
      entryPath: resolvedEntry,
      reason: 'missing-package-json'
    }
  });
}

function findLicenseFile(rootDir) {
  for (const candidate of LICENSE_CANDIDATES) {
    const target = path.join(rootDir, candidate);
    const stats = statOrNull(target);
    if (stats && stats.isFile()) {
      return { relativePath: candidate, absolutePath: target };
    }
  }
  return null;
}

function toFileEntry(relativePath, buffer) {
  return {
    relativePath,
    content: buffer,
    bytes: buffer.length,
    sha256: hashContent(buffer)
  };
}

function addGeneratedFile(fileMap, relativePath, contentString) {
  if (fileMap.has(relativePath)) {
    throw new PackagingError(`Generated core file conflicts with an extracted file: ${relativePath}`, {
      code: 'NCA_PACKAGE_SOURCE_INVALID',
      details: {
        path: relativePath,
        reason: 'generated-file-conflict'
      }
    });
  }
  const buffer = Buffer.from(contentString, 'utf8');
  fileMap.set(relativePath, toFileEntry(relativePath, buffer));
}

function buildCoreManifest({ fileMap, generatedPackage, entryRelative, mainRelative, sourcePackageJson, requiresSourcePackageJson }) {
  const files = Array.from(fileMap.values())
    .map((file) => ({
      path: file.relativePath,
      bytes: file.bytes,
      sha256: file.sha256
    }))
    .sort((left, right) => compareText(left.path, right.path));
  const sourceName = typeof sourcePackageJson.name === 'string' && sourcePackageJson.name.trim().length > 0
    ? sourcePackageJson.name.trim()
    : null;
  return {
    schemaVersion: CORE_MANIFEST_SCHEMA_VERSION,
    name: generatedPackage.name,
    version: generatedPackage.version,
    entry: mainRelative,
    coreEntry: entryRelative,
    sourcePackage: sourceName,
    requiresSourcePackageJson,
    files
  };
}

function writePackagedFile(outDir, relativePath, buffer) {
  const targetPath = path.join(outDir, ...relativePath.split('/'));
  try {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, buffer);
  } catch (error) {
    throw new PackagingError(`Failed to write packaged file ${targetPath}: ${error.message}`, {
      code: 'NCA_PACKAGE_WRITE_FAILED',
      details: {
        path: targetPath,
        osCode: error && typeof error.code === 'string' ? error.code : null
      },
      cause: error
    });
  }
}

/**
 * Extracts the pure-JavaScript shared analysis core into a standalone package
 * directory. Only modules reachable through relative require calls are copied;
 * the source package.json is regenerated with deterministic metadata and a
 * manifest of content hashes.
 *
 * @param {{
 *   corePath: string,
 *   outDir: string,
 *   cwd?: string,
 *   overwrite?: boolean,
 *   packageName?: string
 * }} options
 * @returns {object}
 */
function createStandaloneCorePackage(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const cwd = typeof opts.cwd === 'string' && opts.cwd.length > 0 ? opts.cwd : process.cwd();
  if (typeof opts.outDir !== 'string' || opts.outDir.trim().length === 0) {
    throw new TypeError('createStandaloneCorePackage(options): outDir must be a non-empty string');
  }
  const packageName = typeof opts.packageName === 'string' && opts.packageName.trim().length > 0
    ? opts.packageName.trim()
    : STANDALONE_CORE_NAME;

  const entryPath = resolveCoreEntry(opts.corePath, { cwd });
  const sourceInfo = findCorePackageRoot(entryPath);
  const { rootDir, packageJsonPath, packageJson } = sourceInfo;
  if (!isPathWithin(rootDir, entryPath)) {
    throw new PackagingError(`Shared core entry point must live inside its package root ${rootDir}.`, {
      code: 'NCA_PACKAGE_SOURCE_INVALID',
      details: {
        entryPath,
        rootDir,
        reason: 'entry-outside-root'
      }
    });
  }

  const resolvedOut = path.resolve(cwd, opts.outDir);
  if (isPathWithin(rootDir, resolvedOut)) {
    throw new PackagingError(`Refusing to write standalone core output inside the source package root ${rootDir}.`, {
      code: 'NCA_PACKAGE_OUTPUT_INVALID',
      details: {
        outDir: resolvedOut,
        sourceRoot: rootDir,
        reason: 'output-inside-source'
      }
    });
  }

  const graph = collectRequireGraph(entryPath, { rootDir });
  const requiresSourcePackageJson = graph.files.includes(packageJsonPath);
  const entryRelative = toPosixPath(path.relative(rootDir, entryPath));
  if (!entryRelative || entryRelative.startsWith('../') || entryRelative === '..') {
    throw new PackagingError('Shared core entry point could not be mapped inside its package root.', {
      code: 'NCA_PACKAGE_SOURCE_INVALID',
      details: {
        entryPath,
        rootDir,
        reason: 'entry-outside-root'
      }
    });
  }

  const fileMap = new Map();
  for (const sourceFile of graph.files) {
    if (sourceFile === packageJsonPath) continue;
    const relativePath = toPosixPath(path.relative(rootDir, sourceFile));
    const buffer = fs.readFileSync(sourceFile);
    fileMap.set(relativePath, toFileEntry(relativePath, buffer));
  }

  const license = findLicenseFile(rootDir);
  let licenseFile = null;
  if (license) {
    const relativePath = toPosixPath(path.relative(rootDir, license.absolutePath));
    if (!fileMap.has(relativePath)) {
      fileMap.set(relativePath, toFileEntry(relativePath, fs.readFileSync(license.absolutePath)));
    }
    licenseFile = relativePath;
  }

  const needsShim = entryRelative !== 'index.js' && entryRelative !== 'src/index.js';
  const mainRelative = needsShim ? 'index.js' : entryRelative;
  const licenseValue = typeof packageJson.license === 'string' && packageJson.license.trim().length > 0
    ? packageJson.license.trim()
    : 'UNLICENSED';
  const enginesNode = packageJson.engines && typeof packageJson.engines.node === 'string' && packageJson.engines.node.trim().length > 0
    ? packageJson.engines.node.trim()
    : DEFAULT_ENGINES_NODE;
  const generatedPackage = {
    name: packageName,
    version: packageJson.version.trim(),
    description: 'Standalone extraction of the Shared Nirqoba Analysis Core for Nirqoba Coding Assistance (NCA).',
    license: licenseValue,
    main: mainRelative,
    engines: {
      node: enginesNode
    }
  };
  addGeneratedFile(fileMap, 'package.json', `${JSON.stringify(generatedPackage, null, 2)}\n`);
  if (needsShim) {
    const shimSource = `'use strict';\n\nmodule.exports = require(${JSON.stringify(`./${entryRelative}`)});\n`;
    addGeneratedFile(fileMap, 'index.js', shimSource);
  }

  const manifest = buildCoreManifest({
    fileMap,
    generatedPackage,
    entryRelative,
    mainRelative,
    sourcePackageJson: packageJson,
    requiresSourcePackageJson
  });
  const outputDir = prepareOutputDir(resolvedOut, {
    cwd,
    sourceRoot: rootDir,
    overwrite: opts.overwrite === true
  });

  const orderedFiles = Array.from(fileMap.values()).sort((left, right) => compareText(left.relativePath, right.relativePath));
  for (const file of orderedFiles) {
    writePackagedFile(outputDir, file.relativePath, file.content);
  }
  const manifestPath = path.join(outputDir, CORE_MANIFEST_FILE);
  writePackagedFile(outputDir, CORE_MANIFEST_FILE, Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'));

  return {
    outDir: outputDir,
    manifestPath,
    packageJsonPath: path.join(outputDir, 'package.json'),
    entryPath: path.join(outputDir, ...mainRelative.split('/')),
    coreEntryPath: path.join(outputDir, ...entryRelative.split('/')),
    packageName: generatedPackage.name,
    version: generatedPackage.version,
    sourcePackage: manifest.sourcePackage,
    requiresSourcePackageJson,
    entryRelative,
    mainRelative,
    shimmed: needsShim,
    licenseFile,
    fileCount: manifest.files.length,
    manifest
  };
}

module.exports = {
  STANDALONE_CORE_NAME,
  CORE_MANIFEST_FILE,
  CORE_MANIFEST_SCHEMA_VERSION,
  resolveCoreEntry,
  findCorePackageRoot,
  createStandaloneCorePackage
};
