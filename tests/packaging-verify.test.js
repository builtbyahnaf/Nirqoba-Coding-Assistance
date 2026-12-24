'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  BUNDLE_MANIFEST_FILE,
  BUNDLED_CORE_DIR,
  RUNTIME_ENTRY,
  createStandaloneBundle
} = require('../src/packaging/bundle');
const { CORE_MANIFEST_FILE, STANDALONE_CORE_NAME } = require('../src/packaging/extractCore');
const { verifyStandaloneBundle, runStandaloneDoctor } = require('../src/packaging/verify');
const { PackagingError } = require('../src/packaging/errors');
const { hashContent } = require('../src/packaging/util');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-verify-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function writeFile(root, relativePath, content) {
  const target = path.join(root, ...relativePath.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
  return target;
}

function makeFakeCorePackage(root) {
  writeFile(root, 'package.json', `${JSON.stringify({
    name: 'fake-nda',
    version: '1.2.3',
    license: 'MIT',
    engines: { node: '>=20.0.0' },
    main: './src/extension.js'
  }, null, 2)}\n`);
  writeFile(root, 'src/index.js', [
    "'use strict';",
    "const core = require('./core/analysisCore');",
    'module.exports = { core };',
    ''
  ].join('\n'));
  writeFile(root, 'src/core/analysisCore.js', [
    "'use strict';",
    "const pkg = require('../../package.json');",
    'module.exports = { version: pkg.version };',
    ''
  ].join('\n'));
  writeFile(root, 'src/extension.js', "require('vscode');\nmodule.exports = {};\n");
  writeFile(root, 'LICENSE', 'MIT License\n');
  return root;
}

function makeFakeCliPackage(root) {
  const pkg = {
    name: 'demo-cli',
    version: '0.9.0',
    description: 'Demo CLI.',
    license: 'MIT',
    main: 'src/index.js',
    bin: { demo: 'bin/cli.js' },
    files: ['bin', 'src', 'README.md', 'LICENSE'],
    engines: { node: '>=20.0.0' }
  };
  writeFile(root, 'package.json', `${JSON.stringify(pkg, null, 2)}\n`);
  writeFile(root, RUNTIME_ENTRY, '#!/usr/bin/env node\n');
  writeFile(root, 'src/index.js', "'use strict';\nmodule.exports = { name: 'demo-cli' };\n");
  writeFile(root, 'README.md', '# Demo CLI\n');
  writeFile(root, 'LICENSE', 'MIT License\n');
  return root;
}

function makeFakeBundle(t) {
  const dir = tempDir(t);
  const cliRoot = makeFakeCliPackage(path.join(dir, 'cli'));
  const coreRoot = makeFakeCorePackage(path.join(dir, 'core'));
  const outDir = path.join(dir, 'bundle');
  const bundle = createStandaloneBundle({ corePath: coreRoot, outDir, packageRoot: cliRoot });
  return { dir, bundle, outDir };
}

function copyBundle(dir, outDir, name) {
  const target = path.join(dir, name);
  fs.cpSync(outDir, target, { recursive: true });
  return target;
}

function readManifest(bundleDir) {
  return JSON.parse(fs.readFileSync(path.join(bundleDir, BUNDLE_MANIFEST_FILE), 'utf8'));
}

function writeManifest(bundleDir, manifest) {
  fs.writeFileSync(path.join(bundleDir, BUNDLE_MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
}

function refreshRecord(bundleDir, relativePath) {
  const manifest = readManifest(bundleDir);
  const content = fs.readFileSync(path.join(bundleDir, ...relativePath.split('/')));
  const record = manifest.files.find((file) => file.path === relativePath);
  assert.ok(record, `missing manifest record for ${relativePath}`);
  record.bytes = content.length;
  record.sha256 = hashContent(content);
  writeManifest(bundleDir, manifest);
}

function expectVerifyError(fn, reason, extra) {
  assert.throws(fn, (error) => {
    if (!(error instanceof PackagingError)) return false;
    if (error.code !== 'NCA_PACKAGE_VERIFY_FAILED') return false;
    if (!error.details || error.details.reason !== reason) return false;
    if (extra && typeof extra === 'function') return extra(error) === true;
    return true;
  });
}

test('verifyStandaloneBundle validates bundle layout, hashes, package metadata, and core manifest', (t) => {
  const { bundle, outDir } = makeFakeBundle(t);
  const result = verifyStandaloneBundle(outDir);
  assert.equal(result.bundleDir, outDir);
  assert.equal(result.manifestPath, bundle.manifestPath);
  assert.equal(result.packageName, 'demo-cli');
  assert.equal(result.version, '0.9.0');
  assert.equal(result.entryPath, bundle.entryPath);
  assert.equal(result.fileCount, bundle.fileCount);
  assert.equal(result.filesVerified, bundle.fileCount);
  assert.deepEqual(result.manifest, bundle.manifest);
  assert.deepEqual(result.core, {
    name: STANDALONE_CORE_NAME,
    version: '1.2.3',
    path: BUNDLED_CORE_DIR,
    entry: `${BUNDLED_CORE_DIR}/src/index.js`,
    coreEntry: `${BUNDLED_CORE_DIR}/src/index.js`,
    sourcePackage: 'fake-nda',
    requiresSourcePackageJson: true,
    licenseFile: `${BUNDLED_CORE_DIR}/LICENSE`,
    manifest: `${BUNDLED_CORE_DIR}/${CORE_MANIFEST_FILE}`
  });
  assert.throws(() => verifyStandaloneBundle(''), (error) => error instanceof TypeError);
});

test('verifyStandaloneBundle detects missing, unexpected, modified, and malformed bundle content', (t) => {
  const { dir, outDir } = makeFakeBundle(t);

  expectVerifyError(
    () => verifyStandaloneBundle(path.join(dir, 'missing')),
    'bundle-not-directory'
  );

  const missingManifest = copyBundle(dir, outDir, 'missing-manifest');
  fs.rmSync(path.join(missingManifest, BUNDLE_MANIFEST_FILE));
  expectVerifyError(() => verifyStandaloneBundle(missingManifest), 'manifest-missing');

  const badJson = copyBundle(dir, outDir, 'bad-json');
  fs.writeFileSync(path.join(badJson, BUNDLE_MANIFEST_FILE), '{not json\n');
  expectVerifyError(() => verifyStandaloneBundle(badJson), 'manifest-invalid-json');

  const badSchema = copyBundle(dir, outDir, 'bad-schema');
  const schemaManifest = readManifest(badSchema);
  schemaManifest.schemaVersion = 2;
  writeManifest(badSchema, schemaManifest);
  expectVerifyError(
    () => verifyStandaloneBundle(badSchema),
    'manifest-invalid',
    (error) => error.details.field === 'schemaVersion'
  );

  const unsorted = copyBundle(dir, outDir, 'unsorted');
  const unsortedManifest = readManifest(unsorted);
  unsortedManifest.files.reverse();
  writeManifest(unsorted, unsortedManifest);
  expectVerifyError(
    () => verifyStandaloneBundle(unsorted),
    'manifest-invalid',
    (error) => error.details.field === 'files' && error.details.problem === 'not-sorted'
  );

  const duplicate = copyBundle(dir, outDir, 'duplicate');
  const duplicateManifest = readManifest(duplicate);
  duplicateManifest.files.push({ ...duplicateManifest.files[0] });
  writeManifest(duplicate, duplicateManifest);
  expectVerifyError(
    () => verifyStandaloneBundle(duplicate),
    'manifest-invalid',
    (error) => error.details.field === 'files.path' && error.details.problem === 'duplicate-path'
  );

  const tampered = copyBundle(dir, outDir, 'tampered');
  fs.appendFileSync(path.join(tampered, 'README.md'), 'tampered\n');
  expectVerifyError(
    () => verifyStandaloneBundle(tampered),
    'file-mismatch',
    (error) => error.details.path === 'README.md'
  );

  const removed = copyBundle(dir, outDir, 'removed');
  fs.rmSync(path.join(removed, 'src', 'index.js'));
  expectVerifyError(
    () => verifyStandaloneBundle(removed),
    'file-missing',
    (error) => error.details.path === 'src/index.js'
  );

  const extra = copyBundle(dir, outDir, 'extra');
  fs.writeFileSync(path.join(extra, 'extra.txt'), 'extra\n');
  expectVerifyError(
    () => verifyStandaloneBundle(extra),
    'unexpected-file',
    (error) => error.details.path === 'extra.txt'
  );

  const packageMismatch = copyBundle(dir, outDir, 'package-mismatch');
  const packagePath = path.join(packageMismatch, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
  pkg.name = 'other-cli';
  fs.writeFileSync(packagePath, `${JSON.stringify(pkg, null, 2)}\n`);
  refreshRecord(packageMismatch, 'package.json');
  expectVerifyError(
    () => verifyStandaloneBundle(packageMismatch),
    'package-json-mismatch',
    (error) => error.details.field === 'name'
  );

  const coreMismatch = copyBundle(dir, outDir, 'core-mismatch');
  const coreManifestPath = path.join(coreMismatch, ...BUNDLED_CORE_DIR.split('/'), CORE_MANIFEST_FILE);
  const coreManifest = JSON.parse(fs.readFileSync(coreManifestPath, 'utf8'));
  coreManifest.name = '@nirqoba/other-core';
  fs.writeFileSync(coreManifestPath, `${JSON.stringify(coreManifest, null, 2)}\n`);
  refreshRecord(coreMismatch, `${BUNDLED_CORE_DIR}/${CORE_MANIFEST_FILE}`);
  expectVerifyError(
    () => verifyStandaloneBundle(coreMismatch),
    'core-manifest-mismatch',
    (error) => error.details.field === 'name'
  );

  const missingCoreManifest = copyBundle(dir, outDir, 'missing-core-manifest');
  const coreManifestRelative = `${BUNDLED_CORE_DIR}/${CORE_MANIFEST_FILE}`;
  fs.rmSync(path.join(missingCoreManifest, ...coreManifestRelative.split('/')));
  const missingCoreManifestData = readManifest(missingCoreManifest);
  missingCoreManifestData.files = missingCoreManifestData.files.filter((file) => file.path !== coreManifestRelative);
  writeManifest(missingCoreManifest, missingCoreManifestData);
  expectVerifyError(() => verifyStandaloneBundle(missingCoreManifest), 'core-manifest-missing');

  const missingCoreEntry = copyBundle(dir, outDir, 'missing-core-entry');
  const coreEntryRelative = `${BUNDLED_CORE_DIR}/src/index.js`;
  fs.rmSync(path.join(missingCoreEntry, ...coreEntryRelative.split('/')));
  const missingCoreEntryData = readManifest(missingCoreEntry);
  missingCoreEntryData.files = missingCoreEntryData.files.filter((file) => file.path !== coreEntryRelative);
  writeManifest(missingCoreEntry, missingCoreEntryData);
  expectVerifyError(
    () => verifyStandaloneBundle(missingCoreEntry),
    'core-entry-missing',
    (error) => error.details.field === 'entry'
  );
});

test('runStandaloneDoctor executes the bundled CLI against the vendored core without overrides', (t) => {
  const dir = tempDir(t);
  const mockCoreRoot = path.join(dir, 'mock-core-package');
  writeFile(mockCoreRoot, 'package.json', `${JSON.stringify({
    name: 'mock-nda',
    version: '0.0.1',
    license: 'MIT'
  }, null, 2)}\n`);
  writeFile(
    mockCoreRoot,
    'src/index.js',
    fs.readFileSync(path.join(__dirname, 'fixtures', 'mock-core.js'), 'utf8')
  );

  const bundleOut = path.join(dir, 'standalone-bundle');
  const bundle = createStandaloneBundle({ corePath: mockCoreRoot, outDir: bundleOut });
  const verified = verifyStandaloneBundle(bundleOut);
  assert.equal(verified.packageName, bundle.packageName);
  assert.equal(verified.core.name, STANDALONE_CORE_NAME);
  assert.equal(verified.core.version, '0.0.1');

  const env = { ...process.env, NCA_NDA_CORE_PATH: path.join(dir, 'must-be-ignored.js') };
  const doctor = runStandaloneDoctor(bundleOut, { env, cwd: dir });
  assert.equal(doctor.healthy, true);
  assert.equal(doctor.source, 'bundled');
  assert.equal(doctor.exitCode, 0);
  assert.equal(doctor.tool.name, 'nca');
  assert.equal(doctor.tool.version, bundle.version);
  assert.equal(doctor.coreEntryPath, path.join(bundleOut, ...BUNDLED_CORE_DIR.split('/'), 'src', 'index.js'));
  assert.equal(doctor.core.schemaVersion, 1);
  assert.equal(doctor.core.languageVersion, '1.0-mock');
  assert.equal(doctor.capabilities && Object.values(doctor.capabilities).every((value) => value === true), true);
});

test('runStandaloneDoctor reports malformed output, unhealthy runs, and wrong core sources', (t) => {
  const dir = tempDir(t);
  assert.throws(() => runStandaloneDoctor(''), (error) => error instanceof TypeError);
  expectVerifyError(() => runStandaloneDoctor(path.join(dir, 'missing')), 'cli-entry-missing');

  function fakeBundle(name, scriptSource) {
    const root = path.join(dir, name);
    writeFile(root, RUNTIME_ENTRY, scriptSource);
    return root;
  }

  const badOutput = fakeBundle('bad-output', "process.stdout.write('not json');\n");
  expectVerifyError(() => runStandaloneDoctor(badOutput), 'doctor-invalid-output');

  const unhealthy = fakeBundle('unhealthy', [
    "process.stdout.write(JSON.stringify({ ok: false, exitCode: 4, data: { healthy: false, core: { resolved: true, source: 'bundled' } } }));",
    'process.exitCode = 4;',
    ''
  ].join('\n'));
  expectVerifyError(
    () => runStandaloneDoctor(unhealthy),
    'doctor-unhealthy',
    (error) => error.details.exitCode === 4
  );

  const wrongSource = fakeBundle('wrong-source', [
    "process.stdout.write(JSON.stringify({ ok: true, exitCode: 0, tool: { name: 'nca' }, core: {}, data: { healthy: true, core: { resolved: true, source: 'env', entryPath: '/x.js', metadata: {} } } }));",
    ''
  ].join('\n'));
  expectVerifyError(
    () => runStandaloneDoctor(wrongSource),
    'doctor-core-source',
    (error) => error.details.source === 'env'
  );
});
