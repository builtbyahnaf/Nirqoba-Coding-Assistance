'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const fix = require('../src/commands/fix');
const { createMemoryIO } = require('./helpers/io');

const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-fix-eol-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function runFix(argvOptions, positionals, io, overrides = {}) {
  return fix.execute({
    options: argvOptions,
    positionals,
    global: {
      format: 'json',
      pretty: false,
      color: false,
      quiet: false,
      corePath: MOCK_CORE_PATH,
      ...overrides
    },
    io,
    cwd: overrides.cwd || process.cwd(),
    env: overrides.env || {}
  });
}

test('fix preserves CRLF line endings while emitting a CRLF-free diff', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'main.nrqba');
  fs.writeFileSync(file, 'let int bad_var = 1;\r\nlet old_type value = 2;\r\n', 'utf8');

  const previewMem = createMemoryIO();
  runFix({}, ['main.nrqba'], previewMem.io, { cwd: dir });
  const previewData = JSON.parse(previewMem.outText()).data;
  assert.equal(previewData.diff.includes('\r'), false);
  assert.equal(previewData.diff, [
    '--- a/main.nrqba',
    '+++ b/main.nrqba',
    '@@ -1,2 +1,2 @@',
    '-let int bad_var = 1;',
    '-let old_type value = 2;',
    '+let int good_var = 1;',
    '+let new_type value = 2;',
    ''
  ].join('\n'));
  assert.equal(previewData.applied, false);
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int bad_var = 1;\r\nlet old_type value = 2;\r\n');

  const applyMem = createMemoryIO();
  runFix({ apply: true }, ['main.nrqba'], applyMem.io, { cwd: dir });
  const applyData = JSON.parse(applyMem.outText()).data;
  assert.equal(applyData.applied, true);
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int good_var = 1;\r\nlet new_type value = 2;\r\n');
});

test('fix preserves a missing final newline and marks it in the diff', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'main.nrqba');
  fs.writeFileSync(file, 'let int bad_var = 1;', 'utf8');

  const previewMem = createMemoryIO();
  runFix({}, ['main.nrqba'], previewMem.io, { cwd: dir });
  const previewData = JSON.parse(previewMem.outText()).data;
  assert.equal(previewData.diff, [
    '--- a/main.nrqba',
    '+++ b/main.nrqba',
    '@@ -1 +1 @@',
    '-let int bad_var = 1;',
    '\\ No newline at end of file',
    '+let int good_var = 1;',
    '\\ No newline at end of file',
    ''
  ].join('\n'));
  assert.equal(previewData.applied, false);
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int bad_var = 1;');

  const quietMem = createMemoryIO();
  runFix({}, ['main.nrqba'], quietMem.io, { cwd: dir, format: 'text', quiet: true });
  assert.equal(quietMem.outText(), previewData.diff);

  const applyMem = createMemoryIO();
  runFix({ apply: true }, ['main.nrqba'], applyMem.io, { cwd: dir });
  const applyData = JSON.parse(applyMem.outText()).data;
  assert.equal(applyData.applied, true);
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int good_var = 1;');
});
