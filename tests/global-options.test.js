'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseArgs } = require('../src/cli/args');
const { UsageError } = require('../src/cli/errors');
const {
  GLOBAL_OPTION_SPECS,
  VALID_FORMATS,
  normalizeGlobalOptions,
  detectRequestedFormat
} = require('../src/cli/options');

test('global option specs are frozen and include required contract flags', () => {
  assert.equal(Object.isFrozen(GLOBAL_OPTION_SPECS), true);
  const names = GLOBAL_OPTION_SPECS.map((spec) => spec.name);
  for (const required of ['help', 'version', 'format', 'pretty', 'color', 'quiet', 'core-path']) {
    assert.ok(names.includes(required), `missing global option ${required}`);
  }
});

test('normalizeGlobalOptions applies deterministic defaults', () => {
  assert.deepEqual(normalizeGlobalOptions({}), {
    help: false,
    version: false,
    format: 'text',
    pretty: false,
    color: true,
    quiet: false,
    corePath: null
  });
});

test('normalizeGlobalOptions maps parsed flags including core-path', () => {
  const parsed = parseArgs(
    ['--format', 'json', '--pretty', '--no-color', '-q', '--core-path', '/tmp/core.js'],
    GLOBAL_OPTION_SPECS,
    { commandName: 'nca' }
  );
  assert.deepEqual(normalizeGlobalOptions(parsed.options), {
    help: false,
    version: false,
    format: 'json',
    pretty: true,
    color: false,
    quiet: true,
    corePath: '/tmp/core.js'
  });
});

test('normalizeGlobalOptions rejects unsupported formats and empty core paths', () => {
  assert.equal(VALID_FORMATS.includes('json'), true);
  assert.throws(
    () => normalizeGlobalOptions({ format: 'yaml' }),
    (err) => err instanceof UsageError && err.code === 'NCA_INVALID_OPTION_VALUE'
  );
  assert.throws(
    () => normalizeGlobalOptions({ 'core-path': '' }),
    (err) => err instanceof UsageError && err.code === 'NCA_EMPTY_OPTION_VALUE'
  );
});

test('detectRequestedFormat finds the last explicit format before --', () => {
  assert.equal(detectRequestedFormat([]), 'text');
  assert.equal(detectRequestedFormat(['analyze', '--format=json']), 'json');
  assert.equal(detectRequestedFormat(['analyze', '--format', 'json']), 'json');
  assert.equal(detectRequestedFormat(['analyze', '--format', 'json', '--format', 'text']), 'text');
  assert.equal(detectRequestedFormat(['analyze', '-f', 'json']), 'json');
  assert.equal(detectRequestedFormat(['analyze', '--', '--format=json']), 'text');
});
