'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { tokenizeArgv } = require('../src/cli/tokenize');
const { parseArgs } = require('../src/cli/args');
const { UsageError } = require('../src/cli/errors');

test('tokenizeArgv classifies long, short, positional, and separator tokens', () => {
  const tokens = tokenizeArgv(['analyze', 'file.nrqba', '--format=json', '--pretty', '-q', '--', '--not-a-flag']);
  assert.deepEqual(tokens, [
    { kind: 'positional', value: 'analyze', raw: 'analyze' },
    { kind: 'positional', value: 'file.nrqba', raw: 'file.nrqba' },
    { kind: 'long', name: 'format', inlineValue: 'json', raw: '--format=json' },
    { kind: 'long', name: 'pretty', inlineValue: null, raw: '--pretty' },
    { kind: 'short', name: 'q', inlineValue: null, raw: '-q' },
    { kind: 'separator', raw: '--' },
    { kind: 'positional', value: '--not-a-flag', raw: '--not-a-flag' }
  ]);
});

test('tokenizeArgv keeps single dash as a positional and supports short equals values', () => {
  const tokens = tokenizeArgv(['-', '-f=json', '-']);
  assert.deepEqual(tokens, [
    { kind: 'positional', value: '-', raw: '-' },
    { kind: 'short', name: 'f', inlineValue: 'json', raw: '-f=json' },
    { kind: 'positional', value: '-', raw: '-' }
  ]);
});

test('tokenizeArgv rejects non-array input', () => {
  assert.throws(() => tokenizeArgv('analyze'), /must be an array/);
});

const SPECS = [
  { name: 'format', type: 'string', short: 'f', choices: ['json', 'text'] },
  { name: 'pretty', type: 'boolean' },
  { name: 'quiet', type: 'boolean', short: 'q' },
  { name: 'rule', type: 'multi', valueName: 'CODE=SEVERITY' },
  { name: 'color', type: 'boolean', negatable: true }
];

test('parseArgs parses typed options, repeatable options, positionals, and --', () => {
  const parsed = parseArgs(
    ['--format', 'json', '--pretty', '-q', '--rule', 'A=off', '--rule=B=error', 'file.nrqba', '--', '--literal'],
    SPECS
  );
  assert.deepEqual(parsed.options, {
    format: 'json',
    pretty: true,
    quiet: true,
    rule: ['A=off', 'B=error']
  });
  assert.deepEqual(parsed.positionals, ['file.nrqba', '--literal']);
});

test('parseArgs supports --option=value and short attached values', () => {
  const parsed = parseArgs(['--format=json', '-ftext'], SPECS);
  assert.equal(parsed.options.format, 'text');
});

test('parseArgs supports negatable boolean flags', () => {
  const parsed = parseArgs(['--color', '--no-color'], SPECS);
  assert.equal(parsed.options.color, false);
});

test('parseArgs handles clustered short boolean flags', () => {
  const parsed = parseArgs(['-q'], SPECS);
  assert.equal(parsed.options.quiet, true);
});

test('parseArgs rejects unknown long and short options', () => {
  assert.throws(
    () => parseArgs(['--wat'], SPECS),
    (err) => err instanceof UsageError && err.code === 'NCA_UNKNOWN_OPTION' && err.details.option === '--wat'
  );
  assert.throws(
    () => parseArgs(['-z'], SPECS),
    (err) => err instanceof UsageError && err.code === 'NCA_UNKNOWN_OPTION' && err.details.option === '-z'
  );
});

test('parseArgs rejects missing option values', () => {
  assert.throws(
    () => parseArgs(['--format'], SPECS),
    (err) => err instanceof UsageError && err.code === 'NCA_MISSING_OPTION_VALUE'
  );
});

test('parseArgs rejects unexpected inline values on boolean options', () => {
  assert.throws(
    () => parseArgs(['--pretty=yes'], SPECS),
    (err) => err instanceof UsageError && err.code === 'NCA_UNEXPECTED_OPTION_VALUE'
  );
});

test('parseArgs rejects values outside the allowed choices', () => {
  assert.throws(
    () => parseArgs(['--format', 'xml'], SPECS),
    (err) => err instanceof UsageError && err.code === 'NCA_INVALID_OPTION_VALUE'
  );
});

test('parseArgs rejects empty option values', () => {
  assert.throws(
    () => parseArgs(['--format='], SPECS),
    (err) => err instanceof UsageError && err.code === 'NCA_EMPTY_OPTION_VALUE'
  );
});

test('parseArgs rejects inline values on negated flags', () => {
  assert.throws(
    () => parseArgs(['--no-color=always'], SPECS),
    (err) => err instanceof UsageError && err.code === 'NCA_UNEXPECTED_OPTION_VALUE'
  );
});

test('parseArgs rejects an unknown long option even when it starts with no-', () => {
  assert.throws(
    () => parseArgs(['--no-such-flag'], SPECS),
    (err) => err instanceof UsageError && err.code === 'NCA_UNKNOWN_OPTION'
  );
});
