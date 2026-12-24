'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  EXIT_CODES,
  EXIT_CODE_DESCRIPTIONS,
  ERROR_KIND_TO_EXIT_CODE,
  exitCodeForKind
} = require('../src/cli/exitCodes');

test('exit code contract exposes stable numeric values', () => {
  assert.deepEqual(EXIT_CODES, {
    OK: 0,
    DIAGNOSTICS_FOUND: 1,
    USAGE_ERROR: 2,
    IO_ERROR: 3,
    CORE_ERROR: 4,
    INTERNAL_ERROR: 5
  });
  assert.equal(Object.isFrozen(EXIT_CODES), true);
});

test('every exit code has a documented description', () => {
  for (const value of Object.values(EXIT_CODES)) {
    assert.equal(typeof EXIT_CODE_DESCRIPTIONS[value], 'string');
    assert.ok(EXIT_CODE_DESCRIPTIONS[value].length > 0);
  }
});

test('error kinds map to their contract exit codes', () => {
  assert.equal(ERROR_KIND_TO_EXIT_CODE.usage, EXIT_CODES.USAGE_ERROR);
  assert.equal(ERROR_KIND_TO_EXIT_CODE.io, EXIT_CODES.IO_ERROR);
  assert.equal(ERROR_KIND_TO_EXIT_CODE.core, EXIT_CODES.CORE_ERROR);
  assert.equal(ERROR_KIND_TO_EXIT_CODE.internal, EXIT_CODES.INTERNAL_ERROR);
});

test('unknown error kinds fall back to the internal error exit code', () => {
  assert.equal(exitCodeForKind('unknown'), EXIT_CODES.INTERNAL_ERROR);
  assert.equal(exitCodeForKind(null), EXIT_CODES.INTERNAL_ERROR);
  assert.equal(exitCodeForKind(undefined), EXIT_CODES.INTERNAL_ERROR);
});
