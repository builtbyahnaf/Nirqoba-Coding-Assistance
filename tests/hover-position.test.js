'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseHoverCoordinate, parseHoverPosition } = require('../src/hover/position');
const { UsageError } = require('../src/cli/errors');

test('parseHoverPosition accepts one-based positive integers and derives zero-based core coordinates', () => {
  assert.deepEqual(parseHoverPosition({ line: '1', column: '1' }), {
    line: 1,
    column: 1,
    corePosition: { line: 0, column: 0 }
  });
  assert.deepEqual(parseHoverPosition({ line: 3, column: ' 12 ' }), {
    line: 3,
    column: 12,
    corePosition: { line: 2, column: 11 }
  });
  assert.equal(parseHoverCoordinate({ line: '7' }, 'line'), 7);
});

test('parseHoverCoordinate reports missing required options', () => {
  for (const optionName of ['line', 'column']) {
    assert.throws(
      () => parseHoverCoordinate({}, optionName),
      (err) => err instanceof UsageError
        && err.code === 'NCA_MISSING_OPTION'
        && err.exitCode === 2
        && err.details.command === 'hover'
        && err.details.option === `--${optionName}`
    );
  }
  assert.throws(
    () => parseHoverPosition({ line: '1' }),
    (err) => err instanceof UsageError && err.code === 'NCA_MISSING_OPTION' && err.details.option === '--column'
  );
});

test('parseHoverCoordinate rejects zero, negative, fractional, and non-numeric values', () => {
  for (const value of ['0', '-1', '1.5', '+2', 'abc', '', '  ', '9e2']) {
    assert.throws(
      () => parseHoverCoordinate({ line: value }, 'line'),
      (err) => err instanceof UsageError
        && err.code === 'NCA_INVALID_OPTION_VALUE'
        && err.exitCode === 2
        && err.details.option === '--line'
        && err.details.value === value
        && err.details.expected === 'positive integer'
    );
  }
});
