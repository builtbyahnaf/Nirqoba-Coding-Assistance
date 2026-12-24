'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { prepareOutputDir } = require('../src/packaging/output');
const { PackagingError } = require('../src/packaging/errors');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-output-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('prepareOutputDir creates fresh, empty, and nested output directories', (t) => {
  const dir = tempDir(t);
  const fresh = path.join(dir, 'dist', 'core');
  assert.equal(prepareOutputDir(fresh), fresh);
  assert.equal(fs.existsSync(fresh), true);
  assert.deepEqual(fs.readdirSync(fresh), []);

  const empty = path.join(dir, 'empty');
  fs.mkdirSync(empty);
  assert.equal(prepareOutputDir(empty), empty);
  assert.deepEqual(fs.readdirSync(empty), []);
});

test('prepareOutputDir refuses non-empty directories unless overwrite is enabled', (t) => {
  const dir = tempDir(t);
  const out = path.join(dir, 'out');
  fs.mkdirSync(out);
  fs.writeFileSync(path.join(out, 'sentinel.txt'), 'keep\n');

  assert.throws(
    () => prepareOutputDir(out),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_OUTPUT_EXISTS'
      && error.details.outDir === out
  );
  assert.equal(fs.readFileSync(path.join(out, 'sentinel.txt'), 'utf8'), 'keep\n');

  assert.equal(prepareOutputDir(out, { overwrite: true }), out);
  assert.deepEqual(fs.readdirSync(out), []);
});

test('prepareOutputDir rejects files and outputs equal to or containing the source root', (t) => {
  const dir = tempDir(t);
  const filePath = path.join(dir, 'file.txt');
  fs.writeFileSync(filePath, 'data\n');
  assert.throws(
    () => prepareOutputDir(filePath),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_OUTPUT_INVALID'
      && error.details.reason === 'output-not-directory'
  );

  const sourceRoot = path.join(dir, 'source');
  fs.mkdirSync(sourceRoot);
  assert.throws(
    () => prepareOutputDir(sourceRoot, { sourceRoot }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_OUTPUT_INVALID'
      && error.details.reason === 'output-contains-source'
  );
  assert.throws(
    () => prepareOutputDir(dir, { sourceRoot }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_OUTPUT_INVALID'
      && error.details.reason === 'output-contains-source'
  );
  assert.throws(
    () => prepareOutputDir('', {}),
    (error) => error instanceof TypeError
  );
});
