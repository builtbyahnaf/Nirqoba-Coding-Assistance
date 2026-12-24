'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { writeTextFile, readTextFile } = require('../src/io/files');
const { IoError } = require('../src/cli/errors');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-io-write-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('writeTextFile writes and overwrites UTF-8 text', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'sample.nrqba');
  const first = writeTextFile(file, 'let int value = 1;\n', { displayPath: 'sample.nrqba' });
  assert.equal(first.path, file);
  assert.equal(first.displayPath, 'sample.nrqba');
  assert.equal(first.bytesWritten, Buffer.byteLength('let int value = 1;\n', 'utf8'));
  assert.equal(readTextFile(file), 'let int value = 1;\n');

  const second = writeTextFile(file, 'let int value = 2;\n');
  assert.equal(second.displayPath, file);
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int value = 2;\n');
});

test('writeTextFile converts filesystem failures into NCA_FILE_WRITE_FAILED', (t) => {
  const dir = tempDir(t);
  assert.throws(
    () => writeTextFile(dir, 'content', { displayPath: 'fake.nrqba' }),
    (err) => err instanceof IoError
      && err.code === 'NCA_FILE_WRITE_FAILED'
      && err.exitCode === 3
      && err.details.path === 'fake.nrqba'
      && typeof err.details.osCode === 'string'
      && /Unable to write file: fake\.nrqba/.test(err.message)
  );

  const missingDir = path.join(dir, 'missing', 'file.nrqba');
  assert.throws(
    () => writeTextFile(missingDir, 'content'),
    (err) => err instanceof IoError
      && err.code === 'NCA_FILE_WRITE_FAILED'
      && err.details.osCode === 'ENOENT'
  );
});

test('writeTextFile rejects non-string content', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'sample.nrqba');
  assert.throws(() => writeTextFile(file, Buffer.from('x')), /content must be a string/);
  assert.equal(fs.existsSync(file), false);
});
