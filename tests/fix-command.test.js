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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-fix-cmd-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function writeFixture(dir, relativePath, content) {
  const absolute = path.join(dir, ...relativePath.split('/'));
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, content, 'utf8');
  return absolute;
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

const PREVIEW_DATA_KEYS = [
  'file', 'target', 'ruleOverrides', 'mode', 'dryRun', 'codeFilters',
  'summary', 'selectedDiagnosticCount', 'fixableDiagnosticCount',
  'fixes', 'plan', 'diff', 'changed', 'applied'
];

test('fix previews safe fixes in JSON without modifying the file', (t) => {
  const dir = tempDir(t);
  const file = writeFixture(dir, 'src/main.nrqba', 'let int bad_var = 1;\n');
  const mem = createMemoryIO();
  const result = runFix({}, ['src/main.nrqba'], mem.io, { cwd: dir });

  assert.equal(result.exitCode, 0);
  assert.equal(mem.errText(), '');
  const envelope = JSON.parse(mem.outText());
  assert.deepEqual(Object.keys(envelope), [
    'schemaVersion', 'tool', 'command', 'ok', 'exitCode', 'core', 'error', 'data'
  ]);
  assert.equal(envelope.command, 'fix');
  assert.equal(envelope.ok, true);
  assert.equal(envelope.exitCode, 0);
  assert.equal(envelope.error, null);
  assert.deepEqual(envelope.core, {
    schemaVersion: 1,
    languageVersion: '1.0-mock',
    packageVersion: '0.0.1'
  });

  const data = envelope.data;
  assert.deepEqual(Object.keys(data), PREVIEW_DATA_KEYS);
  assert.deepEqual(data.file, { path: file, displayPath: 'src/main.nrqba' });
  assert.equal(data.target, null);
  assert.deepEqual(data.ruleOverrides, {});
  assert.equal(data.mode, 'preview');
  assert.equal(data.dryRun, false);
  assert.deepEqual(data.codeFilters, []);
  assert.deepEqual(data.summary, { total: 1, error: 1, warning: 0, information: 0, hint: 0 });
  assert.equal(data.selectedDiagnosticCount, 1);
  assert.equal(data.fixableDiagnosticCount, 1);
  assert.deepEqual(data.fixes, [{
    diagnosticCode: 'NDA_TEST_BAD_VAR',
    severity: 'error',
    message: "Mock diagnostic for 'bad_var'.",
    title: "Replace 'bad_var' with 'good_var'",
    kind: 'quickfix',
    isPreferred: true,
    safe: true,
    editCount: 1
  }]);
  assert.equal(data.plan.available, true);
  assert.equal(data.plan.title, "Replace 'bad_var' with 'good_var'");
  assert.equal(data.plan.kind, 'quickfix');
  assert.equal(data.plan.fixCount, 1);
  assert.equal(data.plan.edits.length, 1);
  assert.deepEqual(data.plan.edits[0], {
    range: {
      start: { line: 0, column: 8, offset: 8 },
      end: { line: 0, column: 15, offset: 15 }
    },
    newText: 'good_var'
  });
  assert.equal(
    data.diff,
    [
      '--- a/src/main.nrqba',
      '+++ b/src/main.nrqba',
      '@@ -1 +1 @@',
      '-let int bad_var = 1;',
      '+let int good_var = 1;',
      ''
    ].join('\n')
  );
  assert.equal(data.changed, true);
  assert.equal(data.applied, false);
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int bad_var = 1;\n');
});

test('fix --dry-run previews with dryRun true and never writes', (t) => {
  const dir = tempDir(t);
  const file = writeFixture(dir, 'main.nrqba', 'let int bad_var = 1;\n');
  const mem = createMemoryIO();
  const result = runFix({ 'dry-run': true }, ['main.nrqba'], mem.io, { cwd: dir });
  assert.equal(result.exitCode, 0);
  const data = JSON.parse(mem.outText()).data;
  assert.equal(data.mode, 'preview');
  assert.equal(data.dryRun, true);
  assert.equal(data.applied, false);
  assert.equal(data.changed, true);
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int bad_var = 1;\n');
});

test('fix --apply writes the planned fixes and exits 0 with remaining diagnostics', (t) => {
  const dir = tempDir(t);
  const file = writeFixture(dir, 'main.nrqba', 'let int bad_var = 1;\nint unfixable_marker = 2;\n');
  const mem = createMemoryIO();
  const result = runFix({ apply: true }, ['main.nrqba'], mem.io, { cwd: dir });
  assert.equal(result.exitCode, 0);
  const envelope = JSON.parse(mem.outText());
  const data = envelope.data;
  assert.equal(envelope.ok, true);
  assert.equal(data.mode, 'apply');
  assert.equal(data.dryRun, false);
  assert.equal(data.selectedDiagnosticCount, 2);
  assert.equal(data.fixableDiagnosticCount, 1);
  assert.deepEqual(data.summary, { total: 2, error: 1, warning: 0, information: 1, hint: 0 });
  assert.equal(data.plan.title, "Replace 'bad_var' with 'good_var'");
  assert.equal(data.changed, true);
  assert.equal(data.applied, true);
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int good_var = 1;\nint unfixable_marker = 2;\n');

  const secondMem = createMemoryIO();
  const second = runFix({ apply: true }, ['main.nrqba'], secondMem.io, { cwd: dir });
  assert.equal(second.exitCode, 0);
  const secondData = JSON.parse(secondMem.outText()).data;
  assert.equal(secondData.fixableDiagnosticCount, 0);
  assert.equal(secondData.plan.available, false);
  assert.equal(secondData.diff, '');
  assert.equal(secondData.changed, false);
  assert.equal(secondData.applied, false);
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int good_var = 1;\nint unfixable_marker = 2;\n');
});

test('fix plans and applies a Fix-All action for multiple safe fixes deterministically', (t) => {
  const dir = tempDir(t);
  const file = writeFixture(dir, 'main.nrqba', 'let int bad_var = 1;\nlet old_type value = 2;\n');
  const firstMem = createMemoryIO();
  const secondMem = createMemoryIO();
  runFix({}, ['main.nrqba'], firstMem.io, { cwd: dir });
  runFix({}, ['main.nrqba'], secondMem.io, { cwd: dir });
  assert.equal(firstMem.outText(), secondMem.outText());

  const data = JSON.parse(firstMem.outText()).data;
  assert.equal(data.fixableDiagnosticCount, 2);
  assert.deepEqual(
    data.fixes.map((entry) => entry.diagnosticCode),
    ['NDA_TEST_BAD_VAR', 'NDA_TEST_DEPRECATED']
  );
  assert.equal(data.plan.title, 'Fix all safe mock issues (2)');
  assert.equal(data.plan.kind, 'source.fixAll');
  assert.equal(data.plan.fixCount, 2);
  assert.equal(data.plan.edits.length, 2);
  assert.match(data.diff, /-let int bad_var = 1;\n-let old_type value = 2;\n\+let int good_var = 1;\n\+let new_type value = 2;/);

  const applyMem = createMemoryIO();
  const applied = runFix({ apply: true }, ['main.nrqba'], applyMem.io, { cwd: dir });
  assert.equal(applied.exitCode, 0);
  assert.equal(JSON.parse(applyMem.outText()).data.applied, true);
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int good_var = 1;\nlet new_type value = 2;\n');
});

test('fix applies an insertion fix', (t) => {
  const dir = tempDir(t);
  const file = writeFixture(dir, 'ptr.nrqba', 'ptr void raw = nullptr;\n');
  const mem = createMemoryIO();
  runFix({ apply: true }, ['ptr.nrqba'], mem.io, { cwd: dir });
  const data = JSON.parse(mem.outText()).data;
  assert.equal(data.fixes[0].diagnosticCode, 'NDA_TEST_NULL');
  assert.equal(data.plan.edits[0].newText, '@Nullable ');
  assert.equal(data.applied, true);
  assert.match(data.diff, /\+@Nullable ptr void raw = nullptr;/);
  assert.equal(fs.readFileSync(file, 'utf8'), '@Nullable ptr void raw = nullptr;\n');
});

test('fix filters diagnostics with --code and applies --rule overrides', (t) => {
  const dir = tempDir(t);
  writeFixture(dir, 'main.nrqba', 'let int bad_var = 1;\nlet old_type value = 2;\n');

  const codeMem = createMemoryIO();
  runFix({ code: ['NDA_TEST_DEPRECATED'], target: 'windows-x64' }, ['main.nrqba'], codeMem.io, { cwd: dir });
  const codeData = JSON.parse(codeMem.outText()).data;
  assert.deepEqual(codeData.codeFilters, ['NDA_TEST_DEPRECATED']);
  assert.equal(codeData.target, 'windows-x64');
  assert.equal(codeData.selectedDiagnosticCount, 1);
  assert.equal(codeData.fixableDiagnosticCount, 1);
  assert.equal(codeData.fixes[0].diagnosticCode, 'NDA_TEST_DEPRECATED');
  assert.equal(codeData.fixes[0].severity, 'warning');
  assert.deepEqual(codeData.summary, { total: 1, error: 0, warning: 1, information: 0, hint: 0 });
  assert.equal(codeData.diff.includes('good_var'), false);
  assert.match(codeData.diff, /-let old_type value = 2;/);
  assert.match(codeData.diff, /\+let new_type value = 2;/);

  const dedupMem = createMemoryIO();
  runFix({
    code: ['NDA_TEST_DEPRECATED', 'NDA_TEST_BAD_VAR', 'NDA_TEST_DEPRECATED']
  }, ['main.nrqba'], dedupMem.io, { cwd: dir });
  assert.deepEqual(
    JSON.parse(dedupMem.outText()).data.codeFilters,
    ['NDA_TEST_BAD_VAR', 'NDA_TEST_DEPRECATED']
  );

  const ruleOffMem = createMemoryIO();
  runFix({ rule: ['NDA_TEST_DEPRECATED=off'] }, ['main.nrqba'], ruleOffMem.io, { cwd: dir });
  const ruleOffData = JSON.parse(ruleOffMem.outText()).data;
  assert.deepEqual(ruleOffData.ruleOverrides, { NDA_TEST_DEPRECATED: 'off' });
  assert.equal(ruleOffData.selectedDiagnosticCount, 1);
  assert.equal(ruleOffData.fixes[0].diagnosticCode, 'NDA_TEST_BAD_VAR');
  assert.equal(ruleOffData.summary.warning, 0);

  const severityMem = createMemoryIO();
  runFix({ rule: ['NDA_TEST_BAD_VAR=warning'] }, ['main.nrqba'], severityMem.io, { cwd: dir });
  const severityData = JSON.parse(severityMem.outText()).data;
  assert.equal(severityData.fixes[0].severity, 'warning');
  assert.equal(severityData.summary.warning, 2);
  assert.equal(severityData.summary.error, 0);

  const noneMem = createMemoryIO();
  runFix({
    code: ['NDA_TEST_DEPRECATED'],
    rule: ['NDA_TEST_DEPRECATED=off']
  }, ['main.nrqba'], noneMem.io, { cwd: dir });
  const noneData = JSON.parse(noneMem.outText()).data;
  assert.deepEqual(noneData.codeFilters, ['NDA_TEST_DEPRECATED']);
  assert.equal(noneData.selectedDiagnosticCount, 0);
  assert.equal(noneData.plan.available, false);
  assert.equal(noneData.changed, false);
});

test('fix renders text preview, quiet diff, apply status, colors, and pretty JSON', (t) => {
  const dir = tempDir(t);
  writeFixture(dir, 'main.nrqba', 'let int bad_var = 1;\n');

  const previewMem = createMemoryIO();
  runFix({}, ['main.nrqba'], previewMem.io, { cwd: dir, format: 'text' });
  const previewText = previewMem.outText();
  assert.match(previewText, /^File: main\.nrqba\n/);
  assert.match(previewText, /^Mode: preview$/m);
  assert.match(previewText, /^Diagnostics: 1 selected, 1 fixable$/m);
  assert.match(previewText, /^Fixes:$/m);
  assert.match(previewText, /NDA_TEST_BAD_VAR \(error\) Replace 'bad_var' with 'good_var' \[quickfix, 1 edit\]/);
  assert.match(previewText, /^Plan: Replace 'bad_var' with 'good_var' \(quickfix, 1 fix, 1 edit\)$/m);
  assert.match(previewText, /^--- a\/main\.nrqba$/m);
  assert.match(previewText, /^Preview only\. Run with --apply to write changes\.$/m);
  assert.equal(previewMem.errText(), '');

  const quietMem = createMemoryIO();
  runFix({}, ['main.nrqba'], quietMem.io, { cwd: dir, format: 'text', quiet: true });
  assert.equal(quietMem.outText().startsWith('--- a/main.nrqba\n'), true);
  assert.equal(quietMem.outText().includes('File:'), false);

  const colorMem = createMemoryIO();
  runFix({}, ['main.nrqba'], colorMem.io, { cwd: dir, format: 'text', color: true });
  assert.match(colorMem.outText(), /\u001b\[31merror\u001b\[0m/);
  assert.match(colorMem.outText(), /\u001b\[32m\+let int good_var = 1;\u001b\[0m/);

  const applyMem = createMemoryIO();
  runFix({ apply: true }, ['main.nrqba'], applyMem.io, { cwd: dir, format: 'text' });
  assert.match(applyMem.outText(), /^Mode: apply$/m);
  assert.match(applyMem.outText(), /^Applied 1 safe fix to main\.nrqba\.$/m);

  const prettyMem = createMemoryIO();
  runFix({}, ['main.nrqba'], prettyMem.io, { cwd: dir, pretty: true });
  assert.match(prettyMem.outText(), /\n {2}"schemaVersion": 1,/);
});

test('fix text reports no safe fixes for unfixable diagnostics', (t) => {
  const dir = tempDir(t);
  writeFixture(dir, 'main.nrqba', 'int unfixable_marker = 1;\n');
  const mem = createMemoryIO();
  const result = runFix({}, ['main.nrqba'], mem.io, { cwd: dir, format: 'text' });
  assert.equal(result.exitCode, 0);
  assert.match(mem.outText(), /^Diagnostics: 1 selected, 0 fixable$/m);
  assert.match(mem.outText(), /^No safe fixes available\.$/m);
  assert.equal(mem.outText().includes('--- a/'), false);
});
