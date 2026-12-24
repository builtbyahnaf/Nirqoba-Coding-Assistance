'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const fix = require('../src/commands/fix');
const { UsageError, IoError, CoreError } = require('../src/cli/errors');
const { createMemoryIO } = require('./helpers/io');

const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-fix-err-'));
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

test('fix rejects missing and extra file arguments', () => {
  assert.throws(
    () => runFix({}, [], createMemoryIO().io),
    (err) => err instanceof UsageError
      && err.code === 'NCA_MISSING_ARGUMENT'
      && err.exitCode === 2
      && err.details.command === 'fix'
      && err.details.argument === '<file>'
  );

  assert.throws(
    () => runFix({}, ['a.nrqba', 'b.nrqba'], createMemoryIO().io),
    (err) => err instanceof UsageError
      && err.code === 'NCA_UNEXPECTED_ARGUMENT'
      && err.details.command === 'fix'
      && err.details.argument === 'b.nrqba'
  );
});

test('fix rejects --apply combined with --dry-run before IO or core resolution', (t) => {
  const dir = tempDir(t);
  const missingFile = path.join(dir, 'missing.nrqba');

  for (const positionals of [['missing.nrqba'], [missingFile]]) {
    assert.throws(
      () => runFix({ apply: true, 'dry-run': true }, positionals, createMemoryIO().io, {
        cwd: dir,
        corePath: path.join(dir, 'missing-core.js'),
        env: {}
      }),
      (err) => err instanceof UsageError
        && err.code === 'NCA_CONFLICTING_OPTIONS'
        && err.exitCode === 2
        && err.details.options.join(',') === '--apply,--dry-run'
        && /cannot be used together/.test(err.message)
    );
  }
});

test('fix reads the file before resolving the shared core', (t) => {
  const dir = tempDir(t);
  assert.throws(
    () => runFix({}, ['missing.nrqba'], createMemoryIO().io, {
      cwd: dir,
      corePath: path.join(dir, 'missing-core.js'),
      env: {}
    }),
    (err) => err instanceof IoError
      && err.code === 'NCA_FILE_NOT_FOUND'
      && err.exitCode === 3
      && err.details.path === 'missing.nrqba'
  );

  const file = writeFixture(dir, 'clean.nrqba', 'let int value = 1;\n');
  assert.throws(
    () => runFix({}, [file], createMemoryIO().io, {
      cwd: dir,
      corePath: path.join(dir, 'missing-core.js'),
      env: {}
    }),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_NOT_FOUND'
  );
});

test('fix validates --code and --rule options against the shared core registry', (t) => {
  const dir = tempDir(t);
  writeFixture(dir, 'main.nrqba', 'let int bad_var = 1;\n');

  assert.throws(
    () => runFix({ code: ['NDA_NOPE'] }, ['main.nrqba'], createMemoryIO().io, { cwd: dir }),
    (err) => err instanceof UsageError
      && err.code === 'NCA_UNKNOWN_RULE'
      && err.details.code === 'NDA_NOPE'
  );

  assert.throws(
    () => runFix({ code: ['   '] }, ['main.nrqba'], createMemoryIO().io, { cwd: dir }),
    (err) => err instanceof UsageError
      && err.code === 'NCA_EMPTY_OPTION_VALUE'
      && err.details.option === '--code'
  );

  assert.throws(
    () => runFix({ rule: ['NOPE=off'] }, ['main.nrqba'], createMemoryIO().io, { cwd: dir }),
    (err) => err instanceof UsageError
      && err.code === 'NCA_UNKNOWN_RULE'
      && err.details.code === 'NOPE'
  );

  assert.throws(
    () => runFix({ rule: ['BAD_FORMAT'] }, ['main.nrqba'], createMemoryIO().io, { cwd: dir }),
    (err) => err instanceof UsageError && err.code === 'NCA_INVALID_RULE_OVERRIDE'
  );

  assert.throws(
    () => runFix({ rule: ['NDA_TEST_BAD_VAR=fatal'] }, ['main.nrqba'], createMemoryIO().io, { cwd: dir }),
    (err) => err instanceof UsageError && err.code === 'NCA_INVALID_RULE_SEVERITY'
  );
});

test('fix apply converts write failures into NCA_FILE_WRITE_FAILED and leaves file unchanged', (t) => {
  const dir = tempDir(t);
  const file = writeFixture(dir, 'readonly.nrqba', 'let int bad_var = 1;\n');
  fs.chmodSync(file, 0o444);
  t.after(() => {
    try {
      fs.chmodSync(file, 0o666);
    } catch {
      // ignore cleanup failures
    }
  });

  assert.throws(
    () => runFix({ apply: true }, ['readonly.nrqba'], createMemoryIO().io, { cwd: dir }),
    (err) => err instanceof IoError
      && err.code === 'NCA_FILE_WRITE_FAILED'
      && err.exitCode === 3
      && err.details.path === 'readonly.nrqba'
  );
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int bad_var = 1;\n');
});
