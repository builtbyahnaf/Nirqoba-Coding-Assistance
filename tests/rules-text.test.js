'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { formatFiltersSuffix, formatRulesListText, formatRuleShowText } = require('../src/format/rulesText');

const LIST_DATA = {
  subcommand: 'list',
  filters: { category: 'convention', severity: 'warning' },
  totalRules: 3,
  count: 2,
  categories: ['convention', 'memory'],
  rules: [
    {
      code: 'NDA_CONV_A',
      defaultSeverity: 'warning',
      category: 'convention',
      nirqobaVersion: '1.0',
      title: 'First warning',
      description: 'First description.',
      rationale: 'First rationale.',
      example: null,
      suggestion: 'First suggestion.'
    },
    {
      code: 'NDA_LONG_RULE_B',
      defaultSeverity: 'information',
      category: 'memory',
      nirqobaVersion: '1.0',
      title: '',
      description: null,
      rationale: null,
      example: null,
      suggestion: null
    }
  ]
};

const SHOW_DATA = {
  subcommand: 'show',
  rule: {
    code: 'NDA_CONV_A',
    defaultSeverity: 'warning',
    category: 'convention',
    nirqobaVersion: '1.0',
    title: 'First warning',
    description: 'First description.',
    rationale: 'First rationale.',
    example: 'let int value = 1;\nvalue = value + 1;',
    suggestion: 'First suggestion.'
  }
};

test('formatFiltersSuffix renders only present filters', () => {
  assert.equal(formatFiltersSuffix({}), '');
  assert.equal(formatFiltersSuffix(null), '');
  assert.equal(formatFiltersSuffix({ category: 'memory' }), ' (category: memory)');
  assert.equal(formatFiltersSuffix({ severity: 'error' }), ' (severity: error)');
  assert.equal(
    formatFiltersSuffix({ category: 'syntax', severity: 'error' }),
    ' (category: syntax, severity: error)'
  );
});

test('formatRulesListText renders header, aligned rows, and filter suffix', () => {
  const text = formatRulesListText(LIST_DATA, { color: false, quiet: false });
  const lines = text.split('\n');
  assert.equal(lines[0], 'Rules: 3 total, 2 shown (category: convention, severity: warning)');
  assert.equal(
    lines[1],
    '  NDA_CONV_A       warning      convention  First warning'
  );
  assert.equal(
    lines[2],
    '  NDA_LONG_RULE_B  information  memory'
  );
  assert.equal(text.endsWith('\n'), true);
  assert.equal(text.includes('\u001b['), false);
});

test('formatRulesListText supports quiet and zero-result output', () => {
  const quiet = formatRulesListText(LIST_DATA, { color: false, quiet: true });
  assert.equal(quiet.includes('Rules:'), false);
  assert.match(quiet, /^ {2}NDA_CONV_A/);
  assert.equal(quiet.endsWith('\n'), true);

  const none = formatRulesListText({
    ...LIST_DATA,
    filters: { category: 'syntax', severity: null },
    count: 0,
    rules: []
  });
  assert.equal(none, 'Rules: 3 total, 0 shown (category: syntax)\nNo rules matched.\n');

  const quietNone = formatRulesListText({ ...LIST_DATA, count: 0, rules: [] }, { quiet: true });
  assert.equal(quietNone, '');
});

test('formatRulesListText colorizes severity without breaking alignment', () => {
  const colored = formatRulesListText(LIST_DATA, { color: true, quiet: true });
  assert.match(colored, /\u001b\[33mwarning\u001b\[0m {6}/);
  assert.match(colored, /\u001b\[36minformation\u001b\[0m/);
  const plain = formatRulesListText(LIST_DATA, { color: false, quiet: true });
  const stripAnsi = (value) => value.replace(/\u001b\[[0-9;]*m/g, '');
  assert.equal(stripAnsi(colored), plain);
});

test('formatRuleShowText renders all metadata fields and multi-line examples', () => {
  const text = formatRuleShowText(SHOW_DATA, { color: false, quiet: false });
  assert.equal(
    text,
    [
      'NDA_CONV_A',
      'Default severity: warning',
      'Category: convention',
      'Nirqoba version: 1.0',
      'Title: First warning',
      'Description: First description.',
      'Rationale: First rationale.',
      'Suggestion: First suggestion.',
      'Example:',
      '  let int value = 1;',
      '  value = value + 1;',
      ''
    ].join('\n')
  );
});

test('formatRuleShowText omits missing fields, supports quiet, color, and empty data', () => {
  const minimal = {
    subcommand: 'show',
    rule: {
      code: 'NDA_MIN',
      defaultSeverity: null,
      category: null,
      nirqobaVersion: null,
      title: null,
      description: null,
      rationale: null,
      example: null,
      suggestion: null
    }
  };
  assert.equal(formatRuleShowText(minimal, {}), 'NDA_MIN\n');
  assert.equal(formatRuleShowText(minimal, { quiet: true }), '');
  assert.equal(formatRuleShowText({ subcommand: 'show', rule: null }, {}), '');
  assert.equal(formatRuleShowText(null, {}), '');

  const quiet = formatRuleShowText(SHOW_DATA, { quiet: true });
  assert.equal(quiet.startsWith('Default severity:'), true);

  const colored = formatRuleShowText(SHOW_DATA, { color: true });
  assert.match(colored, /^\u001b\[1mNDA_CONV_A\u001b\[0m\n/);
  assert.match(colored, /Default severity: \u001b\[33mwarning\u001b\[0m\n/);
});
