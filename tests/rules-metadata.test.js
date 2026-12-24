'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { UsageError } = require('../src/cli/errors');
const {
  FILTER_SEVERITIES,
  normalizeRuleMetadata,
  listRuleMetadata,
  getRuleMetadata,
  listRuleCategories,
  normalizeSeverityFilter,
  normalizeCategoryFilter,
  validateCategoryFilter,
  filterRuleMetadata,
  createUnknownRuleError
} = require('../src/core/rulesMetadata');

const SAMPLE = {
  code: 'NDA_Z',
  defaultSeverity: 'error',
  category: 'syntax',
  nirqobaVersion: '1.0',
  title: 'Zed rule',
  description: 'Zed description.',
  rationale: 'Zed rationale.',
  example: 'let int value = 1;',
  suggestion: 'Do the thing.',
  extra: 'ignored'
};

test('normalizeRuleMetadata returns fixed fields and nulls missing optional values', () => {
  const normalized = normalizeRuleMetadata(SAMPLE);
  assert.deepEqual(Object.keys(normalized), [
    'code',
    'defaultSeverity',
    'category',
    'nirqobaVersion',
    'title',
    'description',
    'rationale',
    'example',
    'suggestion'
  ]);
  assert.equal(normalized.code, 'NDA_Z');
  assert.equal(normalized.extra, undefined);

  const minimal = normalizeRuleMetadata({ code: 'NDA_MIN' });
  assert.equal(minimal.defaultSeverity, null);
  assert.equal(minimal.example, null);
  assert.equal(minimal.suggestion, null);
  assert.equal(normalizeRuleMetadata(null), null);
  assert.equal(normalizeRuleMetadata({ title: 'Missing code' }), null);
});

test('listRuleMetadata sorts by code without locale dependence and uses core adapter', () => {
  const adapter = {
    listRules: () => [
      { code: 'NDA_B', title: 'B', defaultSeverity: 'warning', category: 'convention' },
      null,
      { code: 'NDA_A', title: 'A', defaultSeverity: 'error', category: 'syntax' },
      { code: 'NDA_C', title: 'C', defaultSeverity: 'error', category: 'syntax' }
    ]
  };
  const rules = listRuleMetadata(adapter);
  assert.deepEqual(rules.map((rule) => rule.code), ['NDA_A', 'NDA_B', 'NDA_C']);
});

test('getRuleMetadata normalizes known rules and returns null for unknown codes', () => {
  const adapter = {
    getRuleMetadata: (code) => (code === 'NDA_Z' ? SAMPLE : null)
  };
  assert.equal(getRuleMetadata(adapter, 'NDA_Z').title, 'Zed rule');
  assert.equal(getRuleMetadata(adapter, 'NOPE'), null);
  assert.equal(getRuleMetadata(adapter, ''), null);
  assert.equal(getRuleMetadata(adapter, null), null);
});

test('listRuleCategories and filterRuleMetadata filter deterministically', () => {
  const rules = [
    { code: 'NDA_C', category: 'Syntax', defaultSeverity: 'error' },
    { code: 'NDA_A', category: 'syntax', defaultSeverity: 'warning' },
    { code: 'NDA_B', category: 'memory', defaultSeverity: 'error' }
  ];
  assert.deepEqual(listRuleCategories(rules), ['memory', 'syntax']);
  assert.deepEqual(filterRuleMetadata(rules, { category: 'syntax' }).map((r) => r.code), ['NDA_C', 'NDA_A']);
  assert.deepEqual(filterRuleMetadata(rules, { severity: 'error' }).map((r) => r.code), ['NDA_C', 'NDA_B']);
  assert.deepEqual(
    filterRuleMetadata(rules, { category: 'syntax', severity: 'warning' }).map((r) => r.code),
    ['NDA_A']
  );
  assert.deepEqual(filterRuleMetadata(rules, {}).length, 3);
});

test('normalizeSeverityFilter accepts aliases and rejects off or unknown values', () => {
  assert.equal(normalizeSeverityFilter(undefined), null);
  assert.equal(normalizeSeverityFilter('WARN'), 'warning');
  assert.equal(normalizeSeverityFilter('info'), 'information');
  assert.equal(normalizeSeverityFilter('error'), 'error');
  assert.equal(normalizeSeverityFilter('hint'), 'hint');
  for (const bad of ['off', 'none', 'fatal', '']) {
    assert.throws(
      () => normalizeSeverityFilter(bad),
      (err) => err instanceof UsageError
        && err.code === 'NCA_INVALID_OPTION_VALUE'
        && err.details.option === '--severity'
        && err.details.choices.length === FILTER_SEVERITIES.length
    );
  }
});

test('category filter normalization and validation produce usage errors', () => {
  assert.equal(normalizeCategoryFilter(undefined), null);
  assert.equal(normalizeCategoryFilter('  Syntax '), 'syntax');
  assert.throws(
    () => normalizeCategoryFilter('   '),
    (err) => err instanceof UsageError && err.code === 'NCA_EMPTY_OPTION_VALUE'
  );

  validateCategoryFilter(null, ['syntax']);
  validateCategoryFilter('syntax', ['memory', 'syntax']);
  assert.throws(
    () => validateCategoryFilter('unknown', ['memory', 'syntax']),
    (err) => err instanceof UsageError
      && err.code === 'NCA_INVALID_OPTION_VALUE'
      && err.details.option === '--category'
      && err.details.choices.includes('syntax')
  );
});

test('createUnknownRuleError exposes the rule code and guidance', () => {
  const err = createUnknownRuleError('NDA_NOPE');
  assert.ok(err instanceof UsageError);
  assert.equal(err.code, 'NCA_UNKNOWN_RULE');
  assert.equal(err.exitCode, 2);
  assert.equal(err.details.code, 'NDA_NOPE');
  assert.match(err.message, /nca rules list/);
});
