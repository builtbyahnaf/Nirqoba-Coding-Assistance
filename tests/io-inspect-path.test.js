'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { inspectPath } = require('../src/io/files');
const { IoError } = require('../src/cli/errors');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-inspect-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('inspectPath reports files, directories, and missing paths', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'file.nrqba');
  fs.writeFileSync(file, 'module sample;\n');

  const dirInfo = inspectPath(dir, { displayPath: 'given-dir' });
  assert.equal(dirInfo.isDirectory, true);
  assert.equal(dirInfo.isFile, false);
  assert.equal(dirInfo.displayPath, 'given-dir');

  const fileInfo = inspectPath(file);
  assert.equal(fileInfo.isFile, true);
  assert.equal(fileInfo.isDirectory, false);
  assert.equal(fileInfo.displayPath, file);

  assert.throws(
    () => inspectPath(path.join(dir, 'missing'), { displayPath: 'missing' }),
    (err) => err instanceof IoError
      && err.code === 'NCA_PATH_NOT_FOUND'
      && err.exitCode === 3
      && err.details.path === 'missing'
  );
});
