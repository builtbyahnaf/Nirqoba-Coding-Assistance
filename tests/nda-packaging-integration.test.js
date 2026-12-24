'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { validateCoreSurface } = require('../src/core/adapter');
const { listTarGzEntries, writePackageTarball } = require('../src/packaging/archive');
const { createStandaloneBundle } = require('../src/packaging/bundle');
const { createStandaloneCorePackage } = require('../src/packaging/extractCore');
const { verifyStandaloneBundle } = require('../src/packaging/verify');
const { REPO_ROOT, tempDir, cleanEnv } = require('./helpers/packaging-fixtures');

const NDA_CORE_PATH = process.env.NCA_NDA_CORE_PATH;
const HAS_REAL_CORE = (() => {
  if (typeof NDA_CORE_PATH !== 'string' || NDA_CORE_PATH.length === 0) return false;
  try {
    return fs.statSync(NDA_CORE_PATH).isFile();
  } catch {
    return false;
  }
})();

const skipReason = HAS_REAL_CORE
  ? false
  : 'NCA_NDA_CORE_PATH is not set to a readable NDA core entry point; skipping real-core packaging integration tests';

const VSCODE_REQUIRE = /require\s*\(\s*['"]vscode['"]\s*\)/;

function findSourcePackageRoot(entryPath) {
  let current = path.dirname(path.resolve(entryPath));
  while (true) {
    const candidate = path.join(current, 'package.json');
    try {
      if (fs.statSync(candidate).isFile()) return current;
    } catch {
      // Keep walking up.
    }
    const parent = path.dirname(current);
    if (parent === current) {
      throw new Error(`No package.json found above ${entryPath}`);
    }
    current = parent;
  }
}

test('standalone core extraction packages the real NDA pure-JS closure without VS Code', { skip: skipReason }, (t) => {
  const dir = tempDir(t);
  const sourceRoot = findSourcePackageRoot(NDA_CORE_PATH);
  const sourcePackage = JSON.parse(fs.readFileSync(path.join(sourceRoot, 'package.json'), 'utf8'));
  const sourceCore = require(path.resolve(NDA_CORE_PATH));

  const result = createStandaloneCorePackage({
    corePath: NDA_CORE_PATH,
    outDir: path.join(dir, 'standalone-core')
  });
  assert.equal(result.packageName, '@nirqoba/analysis-core');
  assert.equal(result.version, sourcePackage.version);
  assert.equal(result.sourcePackage, sourcePackage.name);
  assert.equal(result.requiresSourcePackageJson, true);
  assert.equal(result.entryRelative, 'src/index.js');
  assert.equal(result.mainRelative, 'src/index.js');
  assert.equal(result.shimmed, false);
  assert.equal(result.licenseFile, 'LICENSE');
  assert.equal(result.manifest.files.length, result.fileCount);
  assert.equal(result.manifest.files.some((file) => file.path === 'src/extension.js'), false);
  assert.equal(result.manifest.files.some((file) => file.path.startsWith('tests/')), false);
  assert.equal(result.manifest.files.some((file) => file.path.startsWith('node_modules/')), false);

  for (const file of result.manifest.files) {
    if (!file.path.endsWith('.js')) continue;
    const content = fs.readFileSync(path.join(result.outDir, ...file.path.split('/')), 'utf8');
    assert.equal(VSCODE_REQUIRE.test(content), false, `unexpected vscode require in ${file.path}`);
  }

  const extractedCore = require(result.entryPath);
  assert.deepEqual(validateCoreSurface(extractedCore), { valid: true, missing: [] });
  assert.equal(extractedCore.SCHEMA_VERSION, sourceCore.SCHEMA_VERSION);
  assert.equal(extractedCore.LANGUAGE_VERSION, sourceCore.LANGUAGE_VERSION);
  assert.equal(extractedCore.PACKAGE_VERSION, sourceCore.PACKAGE_VERSION);
  assert.deepEqual(
    Object.keys(extractedCore.RULE_REGISTRY).sort(),
    Object.keys(sourceCore.RULE_REGISTRY).sort()
  );
  assert.equal(extractedCore.LANGUAGE_VERSION, '0.996-prerelease');
});

test('standalone bundle with the real NDA core verifies, runs doctor offline, and produces a tarball', { skip: skipReason }, (t) => {
  const dir = tempDir(t);
  const sourceRoot = findSourcePackageRoot(NDA_CORE_PATH);
  const sourcePackage = JSON.parse(fs.readFileSync(path.join(sourceRoot, 'package.json'), 'utf8'));
  const sourceCore = require(path.resolve(NDA_CORE_PATH));
  const repoPackage = require('../package.json');

  const bundleDir = path.join(dir, 'standalone-bundle');
  const bundle = createStandaloneBundle({
    corePath: NDA_CORE_PATH,
    outDir: bundleDir
  });
  assert.equal(bundle.packageName, repoPackage.name);
  assert.equal(bundle.version, repoPackage.version);
  assert.equal(bundle.manifest.core.name, '@nirqoba/analysis-core');
  assert.equal(bundle.manifest.core.version, sourcePackage.version);
  assert.equal(bundle.manifest.core.sourcePackage, sourcePackage.name);

  const verified = verifyStandaloneBundle(bundleDir);
  assert.equal(verified.packageName, repoPackage.name);
  assert.equal(verified.version, repoPackage.version);
  assert.equal(verified.filesVerified, bundle.fileCount);
  assert.equal(verified.core.version, sourcePackage.version);
  assert.equal(verified.core.sourcePackage, sourcePackage.name);
  assert.equal(verified.core.entry, 'vendor/analysis-core/src/index.js');

  const entryPath = path.join(bundleDir, 'bin', 'nca.js');
  const run = spawnSync(process.execPath, [entryPath, 'doctor', '--format', 'json'], {
    cwd: dir,
    env: cleanEnv(),
    encoding: 'utf8',
    windowsHide: true
  });
  assert.equal(run.status, 0, `${run.stderr || ''}${run.stdout || ''}`);
  assert.equal(run.stderr, '');
  const envelope = JSON.parse(run.stdout);
  assert.equal(envelope.ok, true);
  assert.equal(envelope.command, 'doctor');
  assert.equal(envelope.tool.version, repoPackage.version);
  assert.equal(envelope.core.schemaVersion, sourceCore.SCHEMA_VERSION);
  assert.equal(envelope.core.languageVersion, sourceCore.LANGUAGE_VERSION);
  assert.equal(envelope.core.packageVersion, sourceCore.PACKAGE_VERSION);
  assert.equal(envelope.data.healthy, true);
  assert.equal(envelope.data.core.resolved, true);
  assert.equal(envelope.data.core.source, 'bundled');
  assert.equal(
    envelope.data.core.entryPath,
    path.join(bundleDir, 'vendor', 'analysis-core', 'src', 'index.js')
  );
  assert.equal(
    Object.values(envelope.data.core.capabilities).every((value) => value === true),
    true
  );

  const tarballPath = path.join(dir, 'releases', `${repoPackage.name}-${repoPackage.version}.tgz`);
  const written = writePackageTarball(bundleDir, tarballPath);
  assert.equal(written.tarballPath, tarballPath);
  assert.equal(written.fileCount, bundle.fileCount + 1);
  assert.equal(written.bytes, fs.statSync(tarballPath).size);
  const entries = listTarGzEntries(fs.readFileSync(tarballPath));
  const paths = entries.map((entry) => entry.path);
  assert.equal(entries.length, bundle.fileCount + 1);
  assert.equal(paths.every((entryPathValue) => entryPathValue.startsWith('package/')), true);
  assert.equal(paths.includes('package/bin/nca.js'), true);
  assert.equal(paths.includes('package/nca-bundle-manifest.json'), true);
  assert.equal(paths.includes('package/vendor/analysis-core/src/index.js'), true);
  assert.equal(paths.includes('package/vendor/analysis-core/nca-core-manifest.json'), true);
  assert.equal(paths.some((entryPathValue) => entryPathValue.includes('src/extension.js')), false);
  assert.equal(paths.some((entryPathValue) => entryPathValue.startsWith('package/tests/')), false);
  assert.equal(
    entries.find((entry) => entry.path === 'package/bin/nca.js').mode,
    0o755
  );
  assert.equal(REPO_ROOT, path.resolve(__dirname, '..'));
});
