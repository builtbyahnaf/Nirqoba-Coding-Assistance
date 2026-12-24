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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-fix-unfixable-'));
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

test('fix JSON reports an unavailable plan and empty diff for unfixable diagnostics', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'main.nrqba');
  fs.writeFileSync(file, 'int unfixable_marker = 1;\n', 'utf8');

  const mem = createMemoryIO();
  const result = runFix({}, ['main.nrqba'], mem.io, { cwd: dir });
  assert.equal(result.exitCode, 0);
  assert.equal(mem.errText(), '');
  const data = JSON.parse(mem.outText()).data;
  assert.deepEqual(data.summary, { total: 1, error: 0, warning: 0, information: 1, hint: 0 });
  assert.equal(data.selectedDiagnosticCount, 1);
  assert.equal(data.fixableDiagnosticCount, 0);
  assert.deepEqual(data.fixes, []);
  assert.deepEqual(data.plan, {
    available: false,
    title: null,
    kind: null,
    fixCount: 0,
    edits: []
  });
  assert.equal(data.diff, '');
  assert.equal(data.changed, false);
  assert.equal(data.applied, false);
  assert.equal(fs.readFileSync(file, 'utf8'), 'int unfixable_marker = 1;\n');

  const quietMem = createMemoryIO();
  runFix({}, ['main.nrqba'], quietMem.io, { cwd: dir, format: 'text', quiet: true });
  assert.equal(quietMem.outText(), '');

  const applyMem = createMemoryIO();
  const applyResult = runFix({ apply: true }, ['main.nrqba'], applyMem.io, { cwd: dir, format: 'text' });
  assert.equal(applyResult.exitCode, 0);
  assert.equal(applyMem.outText(), [
    'File: main.nrqba',
    'Mode: apply',
    'Diagnostics: 1 selected, 0 fixable',
    'No safe fixes available.',
    'No changes written.',
    ''
  ].join('\n'));
  assert.equal(fs.readFileSync(file, 'utf8'), 'int unfixable_marker = 1;\n');
});
