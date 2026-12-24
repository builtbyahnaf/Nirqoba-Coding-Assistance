'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const rules = require('../src/commands/rules');
const { UsageError, CoreError } = require('../src/cli/errors');
const { createMemoryIO } = require('./helpers/io');

const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');

function runRules(argvOptions, positionals, io, overrides = {}) {
  return rules.execute({
    options: argvOptions,
    positionals,
    global: {
      format: 'json',
      pretty: false,
      color: false,
      quiet: false,
      corePath: overrides.corePath === undefined ? MOCK_CORE_PATH : overrides.corePath,
      ...overrides
    },
    io,
    cwd: process.cwd(),
    env: overrides.env || {}
  });
}

test('rules rejects missing and unknown subcommands', () => {
  for (const positionals of [[], [''], ['   ']]) {
    assert.throws(
      () => runRules({}, positionals, createMemoryIO().io),
      (err) => err instanceof UsageError
        && err.code === 'NCA_MISSING_SUBCOMMAND'
        && err.exitCode === 2
        && err.details.command === 'rules'
        && err.details.available.join(',') === 'list,show'
    );
  }

  assert.throws(
    () => runRules({}, ['bogus'], createMemoryIO().io),
    (err) => err instanceof UsageError
      && err.code === 'NCA_UNKNOWN_SUBCOMMAND'
      && err.details.subcommand === 'bogus'
      && err.details.available.join(',') === 'list,show'
  );
});

test('rules rejects invalid category and severity filters before resolving the core', () => {
  assert.throws(
    () => runRules({ severity: 'off' }, ['list'], createMemoryIO().io, { corePath: 'C:/missing/core.js' }),
    (err) => err instanceof UsageError
      && err.code === 'NCA_INVALID_OPTION_VALUE'
      && err.details.option === '--severity'
      && err.details.value === 'off'
      && err.details.choices.join(',') === 'error,warning,information,hint'
  );

  assert.throws(
    () => runRules({ severity: 'none' }, ['list'], createMemoryIO().io),
    (err) => err instanceof UsageError
      && err.code === 'NCA_INVALID_OPTION_VALUE'
      && err.details.option === '--severity'
  );

  assert.throws(
    () => runRules({ category: '   ' }, ['list'], createMemoryIO().io),
    (err) => err instanceof UsageError
      && err.code === 'NCA_EMPTY_OPTION_VALUE'
      && err.details.option === '--category'
  );

  assert.throws(
    () => runRules({ category: 'nope' }, ['list'], createMemoryIO().io),
    (err) => err instanceof UsageError
      && err.code === 'NCA_INVALID_OPTION_VALUE'
      && err.details.option === '--category'
      && err.details.value === 'nope'
      && err.details.choices.includes('syntax')
  );
});

test('rules show validates arguments and rejects list-only options', () => {
  assert.throws(
    () => runRules({}, ['show'], createMemoryIO().io),
    (err) => err instanceof UsageError
      && err.code === 'NCA_MISSING_ARGUMENT'
      && err.details.command === 'rules'
      && err.details.argument === '<code>'
  );

  assert.throws(
    () => runRules({}, ['show', '   '], createMemoryIO().io),
    (err) => err instanceof UsageError && err.code === 'NCA_MISSING_ARGUMENT'
  );

  assert.throws(
    () => runRules({}, ['show', 'NDA_TEST_BAD_VAR', 'extra'], createMemoryIO().io),
    (err) => err instanceof UsageError
      && err.code === 'NCA_UNEXPECTED_ARGUMENT'
      && err.details.argument === 'extra'
  );

  for (const options of [{ category: 'syntax' }, { severity: 'error' }]) {
    assert.throws(
      () => runRules(options, ['show', 'NDA_TEST_BAD_VAR'], createMemoryIO().io, { corePath: 'C:/missing/core.js' }),
      (err) => err instanceof UsageError
        && err.code === 'NCA_UNEXPECTED_OPTION'
        && err.exitCode === 2
        && err.details.command === 'rules show'
        && Object.keys(options).includes(err.details.option.slice(2))
    );
  }
});

test('rules rejects extra list arguments and unknown rule codes', () => {
  assert.throws(
    () => runRules({}, ['list', 'extra'], createMemoryIO().io),
    (err) => err instanceof UsageError
      && err.code === 'NCA_UNEXPECTED_ARGUMENT'
      && err.details.argument === 'extra'
  );

  assert.throws(
    () => runRules({}, ['show', 'NDA_NOPE'], createMemoryIO().io),
    (err) => err instanceof UsageError
      && err.code === 'NCA_UNKNOWN_RULE'
      && err.details.code === 'NDA_NOPE'
      && /nca rules list/.test(err.message)
  );

  assert.throws(
    () => runRules({}, ['show', '  NDA_NOPE  '], createMemoryIO().io),
    (err) => err instanceof UsageError
      && err.code === 'NCA_UNKNOWN_RULE'
      && err.details.code === 'NDA_NOPE'
  );
});

test('rules reports core resolution failures after argument validation', () => {
  assert.throws(
    () => runRules({}, ['list'], createMemoryIO().io, { corePath: 'C:/missing/core.js', env: {} }),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_NOT_FOUND'
  );
  assert.throws(
    () => runRules({}, ['show', 'NDA_TEST_BAD_VAR'], createMemoryIO().io, { corePath: 'C:/missing/core.js', env: {} }),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_NOT_FOUND'
  );
});
