'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { listTarGzEntries } = require('../src/packaging/archive');
const {
  tempDir,
  makeFakeCorePackage,
  cleanEnv,
  runScriptFile
} = require('./helpers/packaging-fixtures');

const SCRIPT = 'scripts/pack-core.js';

function parseStdout(result) {
  assert.equal(result.stderr, '', `unexpected stderr: ${result.stderr}`);
  return JSON.parse(result.stdout);
}

test('pack-core script extracts a standalone core with env fallback and deterministic tarball', (t) => {
  const dir = tempDir(t);
  const coreRoot = makeFakeCorePackage(path.join(dir, 'core'));
  const firstOut = path.join(dir, 'out-a');
  const firstTar = path.join(dir, 'releases', 'core-a.tgz');

  const firstRun = runScriptFile(SCRIPT, [
    '--out', firstOut,
    '--tarball', firstTar,
    '--json'
  ], { cwd: dir, env: cleanEnv({ NCA_NDA_CORE_PATH: coreRoot }) });
  assert.equal(firstRun.status, 0, firstRun.stderr);
  const first = parseStdout(firstRun);
  assert.equal(first.ok, true);
  assert.equal(first.script, 'pack-core');
  const data = first.data;
  assert.equal(data.outDir, firstOut);
  assert.equal(data.packageName, '@nirqoba/analysis-core');
  assert.equal(data.version, '1.2.3');
  assert.equal(data.sourcePackage, 'fake-nda');
  assert.equal(data.entry, 'src/index.js');
  assert.equal(data.coreEntry, 'src/index.js');
  assert.equal(data.shimmed, false);
  assert.equal(data.licenseFile, 'LICENSE');
  assert.equal(data.requiresSourcePackageJson, true);
  assert.equal(data.fileCount, 7);
  assert.equal(data.manifestPath, path.join(firstOut, 'nca-core-manifest.json'));
  assert.equal(data.packageJsonPath, path.join(firstOut, 'package.json'));
  assert.equal(data.corePathSource, 'env');
  assert.equal(data.tarball.path, firstTar);
  assert.equal(data.tarball.bytes, fs.statSync(firstTar).size);
  assert.match(data.tarball.sha256, /^[0-9a-f]{64}$/);
  assert.equal(data.tarball.fileCount, 8);

  const listed = listTarGzEntries(fs.readFileSync(firstTar));
  assert.deepEqual(listed.map((entry) => entry.path), [
    'package/LICENSE',
    'package/nca-core-manifest.json',
    'package/package.json',
    'package/src/core/analysisCore.js',
    'package/src/data.json',
    'package/src/index.js',
    'package/src/lib/util.js',
    'package/src/workspace/index.js'
  ]);
  assert.equal(fs.existsSync(path.join(firstOut, 'src', 'extension.js')), false);
  assert.equal(fs.existsSync(path.join(firstOut, 'nca-core-manifest.json')), true);

  const secondOut = path.join(dir, 'out-b');
  const secondTar = path.join(dir, 'releases', 'core-b.tgz');
  const secondRun = runScriptFile(SCRIPT, [
    '--core-path', coreRoot,
    '--out', secondOut,
    '--tarball', secondTar,
    '--json'
  ], { cwd: dir, env: cleanEnv({ NCA_NDA_CORE_PATH: path.join(dir, 'broken.js') }) });
  assert.equal(secondRun.status, 0, secondRun.stderr);
  const second = parseStdout(secondRun);
  assert.equal(second.data.corePathSource, 'option');
  assert.equal(second.data.outDir, secondOut);
  assert.equal(second.data.tarball.sha256, data.tarball.sha256);
  assert.equal(second.data.tarball.bytes, data.tarball.bytes);
  assert.equal(
    fs.readFileSync(second.data.manifestPath, 'utf8'),
    fs.readFileSync(data.manifestPath, 'utf8')
  );
});

test('pack-core script supports human output and default output directory', (t) => {
  const dir = tempDir(t);
  const coreRoot = makeFakeCorePackage(path.join(dir, 'core'));
  const run = runScriptFile(SCRIPT, ['--core-path', coreRoot], { cwd: dir });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stderr, '');
  const defaultOut = path.join(dir, 'dist', 'analysis-core');
  assert.match(run.stdout, /^Packed shared core @nirqoba\/analysis-core 1\.2\.3/);
  assert.match(run.stdout, /Source package: fake-nda/);
  assert.match(run.stdout, /Core source: option/);
  assert.ok(run.stdout.includes(`Output: ${defaultOut}`));
  assert.match(run.stdout, /Entry: src\/index\.js/);
  assert.match(run.stdout, /Files: 7/);
  assert.ok(run.stdout.includes(`Manifest: ${path.join(defaultOut, 'nca-core-manifest.json')}`));
  assert.equal(fs.existsSync(path.join(defaultOut, 'package.json')), true);
});

test('pack-core script reports usage, packaging, and overwrite failures', (t) => {
  const dir = tempDir(t);
  const coreRoot = makeFakeCorePackage(path.join(dir, 'core'));
  const outDir = path.join(dir, 'out');

  const help = runScriptFile(SCRIPT, ['--help'], { cwd: dir });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /^Usage: node scripts\/pack-core\.js --core-path <path> \[options\]/);
  assert.match(help.stdout, /--core-path <path>/);
  assert.match(help.stdout, /--tarball <path>/);
  assert.equal(help.stderr, '');

  const missingCore = runScriptFile(SCRIPT, ['--out', outDir], { cwd: dir });
  assert.equal(missingCore.status, 2);
  assert.equal(missingCore.stdout, '');
  assert.match(missingCore.stderr, /A shared core path is required/);

  const missingCoreJson = runScriptFile(SCRIPT, ['--out', outDir, '--json'], { cwd: dir });
  assert.equal(missingCoreJson.status, 2);
  assert.equal(missingCoreJson.stderr, '');
  const missingCoreParsed = JSON.parse(missingCoreJson.stdout);
  assert.equal(missingCoreParsed.ok, false);
  assert.equal(missingCoreParsed.error.code, 'NCA_SCRIPT_USAGE');

  const unknown = runScriptFile(SCRIPT, ['--bogus'], { cwd: dir });
  assert.equal(unknown.status, 2);
  assert.equal(unknown.stdout, '');
  assert.match(unknown.stderr, /Unknown option: --bogus/);

  const positional = runScriptFile(SCRIPT, ['extra'], { cwd: dir });
  assert.equal(positional.status, 2);
  assert.match(positional.stderr, /Unexpected argument: extra/);

  const missingValue = runScriptFile(SCRIPT, ['--out'], { cwd: dir });
  assert.equal(missingValue.status, 2);
  assert.match(missingValue.stderr, /Option --out requires a value/);

  const missingCoreFile = runScriptFile(SCRIPT, [
    '--core-path', path.join(dir, 'missing.js'),
    '--out', outDir,
    '--json'
  ], { cwd: dir });
  assert.equal(missingCoreFile.status, 1);
  assert.equal(missingCoreFile.stderr, '');
  const missingFileParsed = JSON.parse(missingCoreFile.stdout);
  assert.equal(missingFileParsed.ok, false);
  assert.equal(missingFileParsed.error.code, 'NCA_PACKAGE_CORE_NOT_FOUND');

  const missingCoreHuman = runScriptFile(SCRIPT, [
    '--core-path', path.join(dir, 'missing.js'),
    '--out', outDir
  ], { cwd: dir });
  assert.equal(missingCoreHuman.status, 1);
  assert.equal(missingCoreHuman.stdout, '');
  assert.match(missingCoreHuman.stderr, /^pack-core: /);

  const existingOut = path.join(dir, 'existing-out');
  fs.mkdirSync(existingOut, { recursive: true });
  fs.writeFileSync(path.join(existingOut, 'stale.txt'), 'old\n');
  const exists = runScriptFile(SCRIPT, [
    '--core-path', coreRoot,
    '--out', existingOut,
    '--json'
  ], { cwd: dir });
  assert.equal(exists.status, 1);
  const existsParsed = JSON.parse(exists.stdout);
  assert.equal(existsParsed.error.code, 'NCA_PACKAGE_OUTPUT_EXISTS');
  assert.equal(fs.existsSync(path.join(existingOut, 'stale.txt')), true);

  const forced = runScriptFile(SCRIPT, [
    '--core-path', coreRoot,
    '--out', existingOut,
    '--force',
    '--json'
  ], { cwd: dir });
  assert.equal(forced.status, 0, forced.stderr);
  assert.equal(fs.existsSync(path.join(existingOut, 'stale.txt')), false);
  assert.equal(fs.existsSync(path.join(existingOut, 'nca-core-manifest.json')), true);
});
