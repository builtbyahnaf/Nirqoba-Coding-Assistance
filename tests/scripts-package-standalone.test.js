'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repoPackage = require('../package.json');
const { listTarGzEntries } = require('../src/packaging/archive');
const {
  tempDir,
  makeFakeCorePackage,
  cleanEnv,
  runScriptFile
} = require('./helpers/packaging-fixtures');

const SCRIPT = 'scripts/package-standalone.js';

function parseStdout(result) {
  assert.equal(result.stderr, '', `unexpected stderr: ${result.stderr}`);
  return JSON.parse(result.stdout);
}

test('package-standalone script builds deterministic bundles and release tarballs', (t) => {
  const dir = tempDir(t);
  const coreRoot = makeFakeCorePackage(path.join(dir, 'core'));
  const firstOut = path.join(dir, 'bundle-a');
  const firstTar = path.join(dir, 'releases', 'nca-a.tgz');

  const firstRun = runScriptFile(SCRIPT, [
    '--core-path', coreRoot,
    '--out', firstOut,
    '--tarball', firstTar,
    '--json'
  ], { cwd: dir });
  assert.equal(firstRun.status, 0, firstRun.stderr);
  const first = parseStdout(firstRun);
  assert.equal(first.ok, true);
  assert.equal(first.script, 'package-standalone');
  const data = first.data;
  assert.equal(data.outDir, firstOut);
  assert.equal(data.packageName, repoPackage.name);
  assert.equal(data.version, repoPackage.version);
  assert.equal(data.entryPath, path.join(firstOut, 'bin', 'nca.js'));
  assert.equal(data.coreDir, path.join(firstOut, 'vendor', 'analysis-core'));
  assert.equal(data.coreEntryPath, path.join(data.coreDir, 'src', 'index.js'));
  assert.equal(data.coreManifestPath, path.join(data.coreDir, 'nca-core-manifest.json'));
  assert.equal(data.manifestPath, path.join(firstOut, 'nca-bundle-manifest.json'));
  assert.equal(data.packageJsonPath, path.join(firstOut, 'package.json'));
  assert.equal(data.corePathSource, 'option');
  assert.deepEqual(data.core, {
    name: '@nirqoba/analysis-core',
    version: '1.2.3',
    sourcePackage: 'fake-nda',
    entry: 'vendor/analysis-core/src/index.js',
    coreEntry: 'vendor/analysis-core/src/index.js',
    shimmed: false,
    requiresSourcePackageJson: true,
    licenseFile: 'vendor/analysis-core/LICENSE'
  });

  const manifest = JSON.parse(fs.readFileSync(data.manifestPath, 'utf8'));
  assert.equal(manifest.files.length, data.fileCount);
  assert.equal(manifest.name, repoPackage.name);
  assert.equal(manifest.version, repoPackage.version);
  assert.equal(manifest.core.entry, data.core.entry);
  assert.equal(fs.existsSync(path.join(firstOut, 'bin', 'nca.js')), true);
  assert.equal(fs.existsSync(path.join(firstOut, 'src', 'cli', 'run.js')), true);
  assert.equal(fs.existsSync(path.join(firstOut, 'vendor', 'analysis-core', 'src', 'index.js')), true);

  assert.equal(data.tarball.path, firstTar);
  assert.equal(data.tarball.bytes, fs.statSync(firstTar).size);
  assert.match(data.tarball.sha256, /^[0-9a-f]{64}$/);
  assert.equal(data.tarball.fileCount, data.fileCount + 1);
  const entries = listTarGzEntries(fs.readFileSync(firstTar));
  const entryPaths = entries.map((entry) => entry.path);
  assert.equal(entries.length, data.tarball.fileCount);
  assert.equal(entryPaths.every((entryPath) => entryPath.startsWith('package/')), true);
  assert.deepEqual(entryPaths, entryPaths.slice().sort());
  for (const expected of [
    'package/package.json',
    'package/bin/nca.js',
    'package/nca-bundle-manifest.json',
    'package/vendor/analysis-core/package.json',
    'package/vendor/analysis-core/nca-core-manifest.json',
    'package/vendor/analysis-core/src/index.js'
  ]) {
    assert.equal(entryPaths.includes(expected), true, expected);
  }
  assert.equal(entries.find((entry) => entry.path === 'package/bin/nca.js').mode, 0o755);

  const secondOut = path.join(dir, 'bundle-b');
  const secondTar = path.join(dir, 'releases', 'nca-b.tgz');
  const secondRun = runScriptFile(SCRIPT, [
    '--out', secondOut,
    '--tarball', secondTar,
    '--json'
  ], { cwd: dir, env: cleanEnv({ NCA_NDA_CORE_PATH: coreRoot }) });
  assert.equal(secondRun.status, 0, secondRun.stderr);
  const second = parseStdout(secondRun);
  assert.equal(second.data.corePathSource, 'env');
  assert.equal(second.data.tarball.sha256, data.tarball.sha256);
  assert.equal(second.data.tarball.bytes, data.tarball.bytes);
  assert.equal(
    fs.readFileSync(second.data.manifestPath, 'utf8'),
    fs.readFileSync(data.manifestPath, 'utf8')
  );
});

test('package-standalone script supports human output and default output directory', (t) => {
  const dir = tempDir(t);
  const coreRoot = makeFakeCorePackage(path.join(dir, 'core'));
  const run = runScriptFile(SCRIPT, ['--core-path', coreRoot], { cwd: dir });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stderr, '');
  const defaultOut = path.join(dir, 'dist', 'nirqoba-coding-assistance');
  assert.match(run.stdout, new RegExp(`^Packaged standalone NCA ${repoPackage.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} `));
  assert.ok(run.stdout.includes(`Runtime entry: ${path.join(defaultOut, 'bin', 'nca.js')}`));
  assert.match(run.stdout, /Bundled core: @nirqoba\/analysis-core 1\.2\.3 \(vendor\/analysis-core\/src\/index\.js\)/);
  assert.match(run.stdout, /Core source: option/);
  assert.ok(run.stdout.includes(`Output: ${defaultOut}`));
  assert.match(run.stdout, /Files: \d+/);
  assert.ok(run.stdout.includes(`Bundle manifest: ${path.join(defaultOut, 'nca-bundle-manifest.json')}`));
  assert.equal(fs.existsSync(path.join(defaultOut, 'nca-bundle-manifest.json')), true);
});

test('package-standalone script reports usage, packaging, and overwrite failures', (t) => {
  const dir = tempDir(t);
  const coreRoot = makeFakeCorePackage(path.join(dir, 'core'));
  const outDir = path.join(dir, 'bundle');

  const help = runScriptFile(SCRIPT, ['--help'], { cwd: dir });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /^Usage: node scripts\/package-standalone\.js --core-path <path> \[options\]/);
  assert.match(help.stdout, /--tarball <path>/);
  assert.equal(help.stderr, '');

  const missingCore = runScriptFile(SCRIPT, ['--out', outDir], { cwd: dir });
  assert.equal(missingCore.status, 2);
  assert.equal(missingCore.stdout, '');
  assert.match(missingCore.stderr, /A shared core path is required/);

  const missingCoreJson = runScriptFile(SCRIPT, ['--out', outDir, '--json'], { cwd: dir });
  assert.equal(missingCoreJson.status, 2);
  const missingCoreParsed = JSON.parse(missingCoreJson.stdout);
  assert.equal(missingCoreParsed.error.code, 'NCA_SCRIPT_USAGE');

  const missingValue = runScriptFile(SCRIPT, ['--core-path', coreRoot, '--tarball'], { cwd: dir });
  assert.equal(missingValue.status, 2);
  assert.match(missingValue.stderr, /Option --tarball requires a value/);

  const positional = runScriptFile(SCRIPT, ['extra'], { cwd: dir });
  assert.equal(positional.status, 2);
  assert.match(positional.stderr, /Unexpected argument: extra/);

  const missingCoreFile = runScriptFile(SCRIPT, [
    '--core-path', path.join(dir, 'missing.js'),
    '--out', outDir,
    '--json'
  ], { cwd: dir });
  assert.equal(missingCoreFile.status, 1);
  const missingFileParsed = JSON.parse(missingCoreFile.stdout);
  assert.equal(missingFileParsed.error.code, 'NCA_PACKAGE_CORE_NOT_FOUND');

  const existingOut = path.join(dir, 'existing-bundle');
  fs.mkdirSync(existingOut, { recursive: true });
  fs.writeFileSync(path.join(existingOut, 'stale.txt'), 'old\n');
  const exists = runScriptFile(SCRIPT, [
    '--core-path', coreRoot,
    '--out', existingOut,
    '--json'
  ], { cwd: dir });
  assert.equal(exists.status, 1);
  assert.equal(JSON.parse(exists.stdout).error.code, 'NCA_PACKAGE_OUTPUT_EXISTS');
  assert.equal(fs.existsSync(path.join(existingOut, 'stale.txt')), true);

  const forced = runScriptFile(SCRIPT, [
    '--core-path', coreRoot,
    '--out', existingOut,
    '--force',
    '--json'
  ], { cwd: dir });
  assert.equal(forced.status, 0, forced.stderr);
  assert.equal(fs.existsSync(path.join(existingOut, 'stale.txt')), false);
  assert.equal(fs.existsSync(path.join(existingOut, 'nca-bundle-manifest.json')), true);
});
