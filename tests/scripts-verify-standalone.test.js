'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repoPackage = require('../package.json');
const {
  REPO_ROOT,
  tempDir,
  writeFile,
  cleanEnv,
  runScriptFile
} = require('./helpers/packaging-fixtures');

const PACKAGE_SCRIPT = 'scripts/package-standalone.js';
const VERIFY_SCRIPT = 'scripts/verify-standalone.js';

function makeMockCorePackage(dir) {
  const root = path.join(dir, 'mock-core');
  writeFile(root, 'package.json', `${JSON.stringify({
    name: 'mock-nda',
    version: '0.0.1',
    license: 'MIT'
  }, null, 2)}\n`);
  writeFile(
    root,
    'src/index.js',
    fs.readFileSync(path.join(REPO_ROOT, 'tests', 'fixtures', 'mock-core.js'), 'utf8')
  );
  return root;
}

function buildBundle(dir, coreRoot, extraArgs = []) {
  const run = runScriptFile(PACKAGE_SCRIPT, ['--core-path', coreRoot, ...extraArgs], { cwd: dir });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stderr, '');
  return JSON.parse(run.stdout);
}

test('verify-standalone script verifies a bundle and checks the bundled doctor without overrides', (t) => {
  const dir = tempDir(t);
  const coreRoot = makeMockCorePackage(dir);
  const bundleOut = path.join(dir, 'bundle');
  const built = buildBundle(dir, coreRoot, ['--out', bundleOut, '--json']);
  const bundleData = built.data;

  const verifyRun = runScriptFile(VERIFY_SCRIPT, ['--dir', bundleOut, '--json'], { cwd: dir });
  assert.equal(verifyRun.status, 0, verifyRun.stderr);
  assert.equal(verifyRun.stderr, '');
  const parsed = JSON.parse(verifyRun.stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.script, 'verify-standalone');
  const data = parsed.data;
  assert.equal(data.bundleDir, bundleOut);
  assert.equal(data.manifestPath, path.join(bundleOut, 'nca-bundle-manifest.json'));
  assert.equal(data.packageName, repoPackage.name);
  assert.equal(data.version, repoPackage.version);
  assert.equal(data.entryPath, path.join(bundleOut, 'bin', 'nca.js'));
  assert.equal(data.fileCount, bundleData.fileCount);
  assert.equal(data.filesVerified, bundleData.fileCount);
  assert.equal(data.doctor, null);
  assert.equal(data.core.name, bundleData.core.name);
  assert.equal(data.core.version, bundleData.core.version);
  assert.equal(data.core.sourcePackage, bundleData.core.sourcePackage);
  assert.equal(data.core.entry, bundleData.core.entry);
  assert.equal(data.core.coreEntry, bundleData.core.coreEntry);
  assert.equal(data.core.requiresSourcePackageJson, bundleData.core.requiresSourcePackageJson);
  assert.equal(data.core.licenseFile, bundleData.core.licenseFile);
  assert.equal(data.core.path, 'vendor/analysis-core');
  assert.equal(data.core.manifest, 'vendor/analysis-core/nca-core-manifest.json');

  const doctorRun = runScriptFile(VERIFY_SCRIPT, ['--dir', bundleOut, '--doctor', '--json'], {
    cwd: dir,
    env: cleanEnv({ NCA_NDA_CORE_PATH: path.join(dir, 'must-be-ignored.js') })
  });
  assert.equal(doctorRun.status, 0, doctorRun.stderr);
  assert.equal(doctorRun.stderr, '');
  const doctorParsed = JSON.parse(doctorRun.stdout);
  const doctor = doctorParsed.data.doctor;
  assert.equal(doctor.healthy, true);
  assert.equal(doctor.source, 'bundled');
  assert.equal(doctor.exitCode, 0);
  assert.equal(doctor.tool.name, 'nca');
  assert.equal(doctor.tool.version, repoPackage.version);
  assert.equal(doctor.coreEntryPath, path.join(bundleOut, 'vendor', 'analysis-core', 'src', 'index.js'));
  assert.equal(doctor.core.schemaVersion, 1);
  assert.equal(doctor.core.languageVersion, '1.0-mock');
  assert.equal(doctor.capabilities && Object.values(doctor.capabilities).every((value) => value === true), true);

  const humanRun = runScriptFile(VERIFY_SCRIPT, ['--dir', bundleOut, '--doctor'], {
    cwd: dir,
    env: cleanEnv({ NCA_NDA_CORE_PATH: path.join(dir, 'must-be-ignored.js') })
  });
  assert.equal(humanRun.status, 0, humanRun.stderr);
  assert.equal(humanRun.stderr, '');
  assert.ok(humanRun.stdout.includes(`Verified standalone bundle ${repoPackage.name} ${repoPackage.version}`));
  assert.ok(humanRun.stdout.includes(`Bundle: ${bundleOut}`));
  assert.ok(humanRun.stdout.includes(`Entry: ${path.join(bundleOut, 'bin', 'nca.js')}`));
  assert.match(humanRun.stdout, /Core: @nirqoba\/analysis-core 0\.0\.1 \(vendor\/analysis-core\/src\/index\.js\)/);
  assert.ok(humanRun.stdout.includes(`Files verified: ${bundleData.fileCount}`));
  assert.ok(humanRun.stdout.includes(`Manifest: ${path.join(bundleOut, 'nca-bundle-manifest.json')}`));
  assert.ok(humanRun.stdout.includes(`Doctor: healthy via bundled (${path.join(bundleOut, 'vendor', 'analysis-core', 'src', 'index.js')})`));
});

test('verify-standalone script uses the default bundle directory', (t) => {
  const dir = tempDir(t);
  const coreRoot = makeMockCorePackage(dir);
  const built = buildBundle(dir, coreRoot, ['--json']);
  const defaultOut = path.join(dir, 'dist', 'nirqoba-coding-assistance');
  assert.equal(built.data.outDir, defaultOut);

  const verifyRun = runScriptFile(VERIFY_SCRIPT, ['--json'], { cwd: dir });
  assert.equal(verifyRun.status, 0, verifyRun.stderr);
  const parsed = JSON.parse(verifyRun.stdout);
  assert.equal(parsed.data.bundleDir, defaultOut);
  assert.equal(parsed.data.filesVerified, built.data.fileCount);
});

test('verify-standalone script reports tamper, missing bundle, usage, and help behavior', (t) => {
  const dir = tempDir(t);
  const coreRoot = makeMockCorePackage(dir);
  const bundleOut = path.join(dir, 'bundle');
  buildBundle(dir, coreRoot, ['--out', bundleOut, '--json']);

  const help = runScriptFile(VERIFY_SCRIPT, ['--help'], { cwd: dir });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /^Usage: node scripts\/verify-standalone\.js \[options\]/);
  assert.match(help.stdout, /--doctor/);
  assert.equal(help.stderr, '');

  const unknown = runScriptFile(VERIFY_SCRIPT, ['--bogus', '--json'], { cwd: dir });
  assert.equal(unknown.status, 2);
  assert.equal(unknown.stderr, '');
  assert.equal(JSON.parse(unknown.stdout).error.code, 'NCA_SCRIPT_USAGE');

  const missingValue = runScriptFile(VERIFY_SCRIPT, ['--dir'], { cwd: dir });
  assert.equal(missingValue.status, 2);
  assert.match(missingValue.stderr, /Option --dir requires a value/);

  const missingBundle = runScriptFile(VERIFY_SCRIPT, ['--dir', path.join(dir, 'missing'), '--json'], { cwd: dir });
  assert.equal(missingBundle.status, 1);
  assert.equal(missingBundle.stderr, '');
  const missingParsed = JSON.parse(missingBundle.stdout);
  assert.equal(missingParsed.ok, false);
  assert.equal(missingParsed.error.code, 'NCA_PACKAGE_VERIFY_FAILED');
  assert.equal(missingParsed.error.details.reason, 'bundle-not-directory');

  const tampered = path.join(dir, 'tampered');
  fs.cpSync(bundleOut, tampered, { recursive: true });
  fs.appendFileSync(path.join(tampered, 'README.md'), 'tampered\n');
  const tamperedRun = runScriptFile(VERIFY_SCRIPT, ['--dir', tampered, '--json'], { cwd: dir });
  assert.equal(tamperedRun.status, 1);
  const tamperedParsed = JSON.parse(tamperedRun.stdout);
  assert.equal(tamperedParsed.error.code, 'NCA_PACKAGE_VERIFY_FAILED');
  assert.equal(tamperedParsed.error.details.reason, 'file-mismatch');
  assert.equal(tamperedParsed.error.details.path, 'README.md');

  const tamperedHuman = runScriptFile(VERIFY_SCRIPT, ['--dir', tampered], { cwd: dir });
  assert.equal(tamperedHuman.status, 1);
  assert.equal(tamperedHuman.stdout, '');
  assert.match(tamperedHuman.stderr, /^verify-standalone: /);
});
