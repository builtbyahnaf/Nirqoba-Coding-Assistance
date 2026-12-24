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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-fix-filter-'));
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

test('fix --apply with --code modifies only the selected diagnostics', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'main.nrqba');
  fs.writeFileSync(file, 'let int bad_var = 1;\nlet old_type value = 2;\n', 'utf8');

  const firstMem = createMemoryIO();
  const first = runFix({ apply: true, code: ['NDA_TEST_BAD_VAR'] }, ['main.nrqba'], firstMem.io, { cwd: dir });
  assert.equal(first.exitCode, 0);
  const firstData = JSON.parse(firstMem.outText()).data;
  assert.deepEqual(firstData.codeFilters, ['NDA_TEST_BAD_VAR']);
  assert.equal(firstData.selectedDiagnosticCount, 1);
  assert.equal(firstData.fixableDiagnosticCount, 1);
  assert.equal(firstData.applied, true);
  assert.equal(firstData.plan.title, "Replace 'bad_var' with 'good_var'");
  assert.match(firstData.diff, /^-let int bad_var = 1;$/m);
  assert.match(firstData.diff, /^\+let int good_var = 1;$/m);
  assert.equal(firstData.diff.includes('new_type'), false);
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int good_var = 1;\nlet old_type value = 2;\n');

  const secondMem = createMemoryIO();
  const second = runFix({ apply: true, code: ['NDA_TEST_DEPRECATED'] }, ['main.nrqba'], secondMem.io, { cwd: dir });
  assert.equal(second.exitCode, 0);
  const secondData = JSON.parse(secondMem.outText()).data;
  assert.equal(secondData.selectedDiagnosticCount, 1);
  assert.equal(secondData.fixableDiagnosticCount, 1);
  assert.equal(secondData.applied, true);
  assert.deepEqual(secondData.summary, { total: 1, error: 0, warning: 1, information: 0, hint: 0 });
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int good_var = 1;\nlet new_type value = 2;\n');

  const thirdMem = createMemoryIO();
  const third = runFix({ apply: true, code: ['NDA_TEST_BAD_VAR'] }, ['main.nrqba'], thirdMem.io, { cwd: dir });
  assert.equal(third.exitCode, 0);
  const thirdData = JSON.parse(thirdMem.outText()).data;
  assert.equal(thirdData.selectedDiagnosticCount, 0);
  assert.equal(thirdData.fixableDiagnosticCount, 0);
  assert.equal(thirdData.plan.available, false);
  assert.equal(thirdData.diff, '');
  assert.equal(thirdData.changed, false);
  assert.equal(thirdData.applied, false);
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int good_var = 1;\nlet new_type value = 2;\n');
});

test('fix --code targeting only unfixable diagnostics writes nothing', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'main.nrqba');
  fs.writeFileSync(file, 'int unfixable_marker = 1;\n', 'utf8');

  const mem = createMemoryIO();
  const result = runFix({ apply: true, code: ['NDA_TEST_UNFIXABLE'] }, ['main.nrqba'], mem.io, { cwd: dir });
  assert.equal(result.exitCode, 0);
  const data = JSON.parse(mem.outText()).data;
  assert.deepEqual(data.codeFilters, ['NDA_TEST_UNFIXABLE']);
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
});
