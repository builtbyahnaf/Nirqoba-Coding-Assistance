'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { UsageError } = require('../src/cli/errors');
const {
  RULE_SEVERITY_VALUES,
  SEVERITY_ALIASES,
  parseRuleOverrides
} = require('../src/core/rulesConfig');

test('parseRuleOverrides returns an empty object for missing input', () => {
  assert.deepEqual(parseRuleOverrides(undefined), {});
  assert.deepEqual(parseRuleOverrides(null), {});
  assert.deepEqual(parseRuleOverrides([]), {});
});

test('parseRuleOverrides parses severities, aliases, and sorts keys deterministically', () => {
  const rules = parseRuleOverrides([
    'NDA_B=warning',
    'NDA_A=off',
    'NDA_C=info',
    'NDA_D=WARN',
    'NDA_E=none'
  ]);
  assert.deepEqual(Object.keys(rules), ['NDA_A', 'NDA_B', 'NDA_C', 'NDA_D', 'NDA_E']);
  assert.deepEqual(rules, {
    NDA_A: 'off',
    NDA_B: 'warning',
    NDA_C: 'information',
    NDA_D: 'warning',
    NDA_E: 'off'
  });
  assert.equal(RULE_SEVERITY_VALUES.includes('off'), true);
  assert.equal(SEVERITY_ALIASES.warn, 'warning');
});

test('parseRuleOverrides lets the last duplicate override win', () => {
  assert.deepEqual(parseRuleOverrides(['A=error', 'A=hint']), { A: 'hint' });
});

test('parseRuleOverrides validates known rule codes when provided', () => {
  assert.deepEqual(parseRuleOverrides(['A=error'], { knownCodes: new Set(['A']) }), { A: 'error' });
  assert.throws(
    () => parseRuleOverrides(['NOPE=error'], { knownCodes: ['A'] }),
    (err) => err instanceof UsageError && err.code === 'NCA_UNKNOWN_RULE' && err.details.code === 'NOPE'
  );
});

test('parseRuleOverrides rejects malformed entries and invalid severities', () => {
  for (const bad of ['A', '=off', 'A=', '']) {
    assert.throws(
      () => parseRuleOverrides([bad]),
      (err) => err instanceof UsageError && err.code === 'NCA_INVALID_RULE_OVERRIDE'
    );
  }
  assert.throws(
    () => parseRuleOverrides(['A=loud']),
    (err) => err instanceof UsageError && err.code === 'NCA_INVALID_RULE_SEVERITY' && err.details.severity === 'loud'
  );
  assert.throws(() => parseRuleOverrides('A=off'), /must be an array/);
});
