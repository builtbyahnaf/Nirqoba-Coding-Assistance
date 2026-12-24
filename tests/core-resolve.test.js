'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  CORE_ENV_VAR,
  CORE_PACKAGE_NAMES,
  resolveEntryFromPath,
  resolveCorePath
} = require('../src/core/resolve');
const { CoreError } = require('../src/cli/errors');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-resolve-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('resolveEntryFromPath accepts files and directories with index.js', (t) => {
  const dir = tempDir(t);
  const entry = path.join(dir, 'core.js');
  fs.writeFileSync(entry, 'module.exports = {};\n');
  assert.equal(resolveEntryFromPath(entry, dir), entry);
  assert.equal(resolveEntryFromPath(dir, dir), null);

  fs.writeFileSync(path.join(dir, 'index.js'), 'module.exports = {};\n');
  assert.equal(resolveEntryFromPath(dir, dir), path.join(dir, 'index.js'));

  const nested = path.join(dir, 'pkg');
  fs.mkdirSync(path.join(nested, 'src'), { recursive: true });
  fs.writeFileSync(path.join(nested, 'src', 'index.js'), 'module.exports = {};\n');
  assert.equal(resolveEntryFromPath(nested, dir), path.join(nested, 'src', 'index.js'));
  assert.equal(resolveEntryFromPath(path.join(dir, 'missing.js'), dir), null);
});

test('explicit option path takes precedence over environment variable', (t) => {
  const dir = tempDir(t);
  const optionEntry = path.join(dir, 'option-core.js');
  const envEntry = path.join(dir, 'env-core.js');
  fs.writeFileSync(optionEntry, 'module.exports = 1;\n');
  fs.writeFileSync(envEntry, 'module.exports = 2;\n');

  const result = resolveCorePath({
    explicitPath: optionEntry,
    env: { [CORE_ENV_VAR]: envEntry },
    cwd: dir,
    packageNames: []
  });
  assert.equal(result.source, 'option');
  assert.equal(result.entryPath, optionEntry);
  assert.equal(result.tried[0].source, 'option');
});

test('environment variable is used when no explicit path is given', (t) => {
  const dir = tempDir(t);
  const envEntry = path.join(dir, 'env-core.js');
  fs.writeFileSync(envEntry, 'module.exports = 2;\n');

  const result = resolveCorePath({
    env: { [CORE_ENV_VAR]: envEntry },
    cwd: dir,
    packageNames: []
  });
  assert.equal(result.source, 'env');
  assert.equal(result.entryPath, envEntry);
});

test('invalid explicit path fails with core error instead of falling back', (t) => {
  const dir = tempDir(t);
  assert.throws(
    () => resolveCorePath({
      explicitPath: path.join(dir, 'missing.js'),
      env: {},
      cwd: dir,
      packageNames: []
    }),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_NOT_FOUND' && err.exitCode === 4 && Array.isArray(err.details.tried)
  );
});

test('invalid environment path fails with core error instead of falling back', (t) => {
  const dir = tempDir(t);
  assert.throws(
    () => resolveCorePath({
      env: { [CORE_ENV_VAR]: path.join(dir, 'missing.js') },
      cwd: dir,
      packageNames: []
    }),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_NOT_FOUND' && err.details.envVar === CORE_ENV_VAR
  );
});

test('missing core reports all checked candidates and a setup hint', (t) => {
  const dir = tempDir(t);
  assert.throws(
    () => resolveCorePath({ env: {}, cwd: dir, packageNames: CORE_PACKAGE_NAMES }),
    (err) => {
      assert.ok(err instanceof CoreError);
      assert.equal(err.code, 'NCA_CORE_NOT_FOUND');
      assert.equal(err.exitCode, 4);
      assert.equal(typeof err.details.hint, 'string');
      const sources = err.details.tried.map((entry) => entry.source);
      assert.deepEqual(sources, ['package', 'package', 'bundled', 'bundled']);
      assert.deepEqual(err.details.packageNames, CORE_PACKAGE_NAMES.slice());
      return true;
    }
  );
});

test('core package path is resolved through require.resolve search paths', (t) => {
  const dir = tempDir(t);
  const pkgDir = path.join(dir, 'node_modules', '@nirqoba', 'analysis-core');
  fs.mkdirSync(pkgDir, { recursive: true });
  fs.writeFileSync(path.join(pkgDir, 'package.json'), JSON.stringify({ name: '@nirqoba/analysis-core', main: 'index.js' }));
  fs.writeFileSync(path.join(pkgDir, 'index.js'), 'module.exports = {};\n');

  const result = resolveCorePath({
    env: {},
    cwd: dir,
    packageNames: ['@nirqoba/analysis-core']
  });
  assert.equal(result.source, 'package');
  assert.equal(result.entryPath, path.join(pkgDir, 'index.js'));
});
