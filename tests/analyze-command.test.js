'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const analyze = require('../src/commands/analyze');
const { createMemoryIO } = require('./helpers/io');
const { UsageError, IoError, CoreError } = require('../src/cli/errors');
const { normalizeFailOn, hasFailingDiagnostic, computeAnalysisExitCode } = require('../src/cli/failPolicy');

const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-analyze-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function runAnalyze(argvOptions, positionals, io, overrides = {}) {
  return analyze.execute({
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
    env: {}
  });
}

test('fail-on policy validates values and compares severity ranks', () => {
  assert.equal(normalizeFailOn(undefined), 'error');
  assert.equal(normalizeFailOn('never'), 'never');
  assert.throws(
    () => normalizeFailOn('fatal'),
    (err) => err instanceof UsageError && err.code === 'NCA_INVALID_OPTION_VALUE'
  );
  const diags = [{ severity: 'warning' }];
  assert.equal(hasFailingDiagnostic(diags, 'error'), false);
  assert.equal(hasFailingDiagnostic(diags, 'warning'), true);
  assert.equal(hasFailingDiagnostic(diags, 'information'), true);
  assert.equal(hasFailingDiagnostic(diags, 'hint'), true);
  assert.equal(hasFailingDiagnostic(diags, 'never'), false);
  assert.equal(hasFailingDiagnostic([{ severity: 'bogus' }], 'hint'), false);
  assert.equal(computeAnalysisExitCode([], 'error'), 0);
  assert.equal(computeAnalysisExitCode([{ severity: 'error' }], 'error'), 1);
});

test('analyze emits a deterministic JSON envelope for a clean file', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'clean.nrqba');
  fs.writeFileSync(file, 'int function main() {\n  return 0;\n}\n');
  const mem = createMemoryIO();
  const result = runAnalyze({}, [file], mem.io, { cwd: dir });
  assert.equal(result.exitCode, 0);
  const envelope = JSON.parse(mem.outText());
  assert.equal(mem.errText(), '');
  assert.equal(envelope.schemaVersion, 1);
  assert.equal(envelope.command, 'analyze');
  assert.equal(envelope.ok, true);
  assert.equal(envelope.exitCode, 0);
  assert.equal(envelope.error, null);
  assert.deepEqual(envelope.core, { schemaVersion: 1, languageVersion: '1.0-mock', packageVersion: '0.0.1' });
  assert.equal(envelope.data.file.path, file);
  assert.equal(envelope.data.analysis.diagnostics.length, 0);
  assert.deepEqual(envelope.data.summary, { total: 0, error: 0, warning: 0, information: 0, hint: 0 });
  assert.equal(envelope.data.failOn, 'error');
  assert.equal(envelope.data.failing, false);
});

test('analyze reports diagnostics and exits 1 when they meet the default threshold', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'bad.nrqba');
  fs.writeFileSync(file, 'int function main() {\n  let int bad_var = 1;\n  return 0;\n}\n');
  const mem = createMemoryIO();
  const result = runAnalyze({}, [file], mem.io, { cwd: dir });
  assert.equal(result.exitCode, 1);
  const envelope = JSON.parse(mem.outText());
  assert.equal(envelope.ok, false);
  assert.equal(envelope.exitCode, 1);
  assert.equal(envelope.error, null);
  assert.equal(envelope.data.analysis.diagnostics[0].code, 'NDA_TEST_BAD_VAR');
  assert.equal(envelope.data.summary.error, 1);
  assert.equal(envelope.data.failing, true);
});

test('analyze --fail-on warning fails on warnings while default does not', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'warn.nrqba');
  fs.writeFileSync(file, 'let old_type value = 1;\n');

  const memDefault = createMemoryIO();
  assert.equal(runAnalyze({}, [file], memDefault.io, { cwd: dir }).exitCode, 0);
  assert.equal(JSON.parse(memDefault.outText()).ok, true);

  const memStrict = createMemoryIO();
  assert.equal(runAnalyze({ 'fail-on': 'warning' }, [file], memStrict.io, { cwd: dir }).exitCode, 1);
  assert.equal(JSON.parse(memStrict.outText()).data.failOn, 'warning');

  const memNever = createMemoryIO();
  assert.equal(runAnalyze({ 'fail-on': 'never' }, [file], memNever.io, { cwd: dir }).exitCode, 0);
  assert.equal(JSON.parse(memNever.outText()).ok, true);
});

test('analyze applies rule overrides using core rule metadata', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'bad.nrqba');
  fs.writeFileSync(file, 'let int bad_var = 1;\n');
  const mem = createMemoryIO();
  const result = runAnalyze({ rule: ['NDA_TEST_BAD_VAR=off'] }, [file], mem.io, { cwd: dir });
  assert.equal(result.exitCode, 0);
  const envelope = JSON.parse(mem.outText());
  assert.equal(envelope.data.analysis.diagnostics.length, 0);
  assert.deepEqual(envelope.data.ruleOverrides, { NDA_TEST_BAD_VAR: 'off' });
  assert.equal(envelope.data.summary.error, 0);

  assert.throws(
    () => runAnalyze({ rule: ['NOPE=off'] }, [file], createMemoryIO().io, { cwd: dir }),
    (err) => err instanceof UsageError && err.code === 'NCA_UNKNOWN_RULE'
  );
});

test('analyze renders human-readable output with summary and respects quiet', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'bad.nrqba');
  fs.writeFileSync(file, 'int function main() {\n  let int bad_var = 1;\n  return 0;\n}\n');
  const mem = createMemoryIO();
  runAnalyze({}, [file], mem.io, { cwd: dir, format: 'text' });
  const text = mem.outText();
  assert.match(text, /bad\.nrqba/);
  assert.match(text, /2:11: error NDA_TEST_BAD_VAR/);
  assert.match(text, /help: Replace 'bad_var' with 'good_var'\./);
  assert.match(text, /Summary: 1 error/);

  const quietMem = createMemoryIO();
  runAnalyze({}, [file], quietMem.io, { cwd: dir, format: 'text', quiet: true });
  assert.equal(quietMem.outText().includes('Summary:'), false);
  assert.equal(quietMem.outText().includes('help:'), true);

  const clean = path.join(dir, 'clean.nrqba');
  fs.writeFileSync(clean, 'int function main() { return 0; }\n');
  const cleanMem = createMemoryIO();
  runAnalyze({}, [clean], cleanMem.io, { cwd: dir, format: 'text' });
  assert.match(cleanMem.outText(), /No diagnostics\./);
  assert.match(cleanMem.outText(), /Summary: 0 diagnostics/);
});

test('analyze pretty-prints JSON when requested', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'clean.nrqba');
  fs.writeFileSync(file, 'int function main() { return 0; }\n');
  const mem = createMemoryIO();
  runAnalyze({}, [file], mem.io, { cwd: dir, pretty: true });
  assert.match(mem.outText(), /\n  "schemaVersion": 1,/);
  assert.equal(mem.outText().endsWith('\n'), true);
});

test('analyze rejects missing and extra positional arguments', () => {
  assert.throws(
    () => runAnalyze({}, [], createMemoryIO().io),
    (err) => err instanceof UsageError && err.code === 'NCA_MISSING_ARGUMENT' && err.exitCode === 2
  );
  assert.throws(
    () => runAnalyze({}, ['a.nrqba', 'b.nrqba'], createMemoryIO().io),
    (err) => err instanceof UsageError && err.code === 'NCA_UNEXPECTED_ARGUMENT' && err.exitCode === 2
  );
});

test('analyze reports missing files and directories as IO errors', (t) => {
  const dir = tempDir(t);
  assert.throws(
    () => runAnalyze({}, [path.join(dir, 'missing.nrqba')], createMemoryIO().io, { cwd: dir }),
    (err) => err instanceof IoError && err.code === 'NCA_FILE_NOT_FOUND' && err.exitCode === 3
  );
  assert.throws(
    () => runAnalyze({}, [dir], createMemoryIO().io, { cwd: dir }),
    (err) => err instanceof IoError && err.code === 'NCA_NOT_A_FILE' && err.exitCode === 3
  );
});

test('analyze forwards target and reports missing core as a core error', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'clean.nrqba');
  fs.writeFileSync(file, 'int function main() { return 0; }\n');
  const mem = createMemoryIO();
  runAnalyze({ target: 'windows-x64' }, [file], mem.io, { cwd: dir });
  const envelope = JSON.parse(mem.outText());
  assert.equal(envelope.data.target, 'windows-x64');

  assert.throws(
    () => analyze.execute({
      options: {},
      positionals: [file],
      global: { format: 'json', pretty: false, color: false, quiet: false, corePath: path.join(dir, 'missing-core.js') },
      io: createMemoryIO().io,
      cwd: dir,
      env: {}
    }),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_NOT_FOUND' && err.exitCode === 4
  );
});
