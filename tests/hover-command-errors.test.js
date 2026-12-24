'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const hover = require('../src/commands/hover');
const { createMemoryIO } = require('./helpers/io');
const { UsageError, IoError, CoreError } = require('../src/cli/errors');

const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-hover-errors-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function runHover(argvOptions, positionals, io, overrides = {}) {
  return hover.execute({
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

test('hover validates file arguments and required position options', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'main.nrqba');
  fs.writeFileSync(file, 'let int bad_var = 1;\n');

  assert.throws(
    () => runHover({ line: '1', column: '9' }, [], createMemoryIO().io, { cwd: dir }),
    (err) => err instanceof UsageError
      && err.code === 'NCA_MISSING_ARGUMENT'
      && err.details.command === 'hover'
      && err.details.argument === '<file>'
  );
  assert.throws(
    () => runHover({ line: '1', column: '9' }, [file, 'extra'], createMemoryIO().io, { cwd: dir }),
    (err) => err instanceof UsageError && err.code === 'NCA_UNEXPECTED_ARGUMENT' && err.details.argument === 'extra'
  );
  for (const optionName of ['line', 'column']) {
    const options = optionName === 'line' ? { column: '9' } : { line: '1' };
    assert.throws(
      () => runHover(options, [file], createMemoryIO().io, { cwd: dir }),
      (err) => err instanceof UsageError
        && err.code === 'NCA_MISSING_OPTION'
        && err.details.option === `--${optionName}`
    );
  }
  for (const value of ['0', '-2', '1.5', 'abc']) {
    assert.throws(
      () => runHover({ line: value, column: '9' }, [file], createMemoryIO().io, { cwd: dir }),
      (err) => err instanceof UsageError
        && err.code === 'NCA_INVALID_OPTION_VALUE'
        && err.details.option === '--line'
    );
  }
});

test('hover reports missing files, missing cores, and unknown rule overrides', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'main.nrqba');
  fs.writeFileSync(file, 'let int bad_var = 1;\n');

  assert.throws(
    () => runHover({ line: '1', column: '9' }, [path.join(dir, 'missing.nrqba')], createMemoryIO().io, { cwd: dir }),
    (err) => err instanceof IoError && err.code === 'NCA_FILE_NOT_FOUND' && err.exitCode === 3
  );
  assert.throws(
    () => runHover(
      { line: '1', column: '9' },
      [file],
      createMemoryIO().io,
      { cwd: dir, corePath: path.join(dir, 'missing-core.js') }
    ),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_NOT_FOUND' && err.exitCode === 4
  );
  assert.throws(
    () => runHover({ line: '1', column: '9', rule: ['NOPE=off'] }, [file], createMemoryIO().io, { cwd: dir }),
    (err) => err instanceof UsageError && err.code === 'NCA_UNKNOWN_RULE'
  );
});
