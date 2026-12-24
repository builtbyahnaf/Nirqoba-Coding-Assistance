'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { colorizeDiff, formatFixText } = require('../src/format/fixText');

const DIFF = [
  '--- a/src/main.nrqba',
  '+++ b/src/main.nrqba',
  '@@ -1 +1 @@',
  '-let int bad_var = 1;',
  '+let int good_var = 1;',
  ''
].join('\n');

function previewData(overrides = {}) {
  return {
    file: { path: 'C:/proj/src/main.nrqba', displayPath: 'src/main.nrqba' },
    target: null,
    ruleOverrides: {},
    mode: 'preview',
    dryRun: false,
    codeFilters: [],
    summary: { total: 2, error: 1, warning: 1, information: 0, hint: 0 },
    selectedDiagnosticCount: 2,
    fixableDiagnosticCount: 2,
    fixes: [
      {
        diagnosticCode: 'NDA_TEST_BAD_VAR',
        severity: 'error',
        message: 'Bad variable',
        title: "Replace 'bad_var' with 'good_var'",
        kind: 'quickfix',
        isPreferred: true,
        safe: true,
        editCount: 1
      },
      {
        diagnosticCode: 'NDA_TEST_DEPRECATED',
        severity: 'warning',
        message: 'Deprecated type',
        title: "Replace 'old_type' with 'new_type'",
        kind: 'quickfix',
        isPreferred: true,
        safe: true,
        editCount: 1
      }
    ],
    plan: {
      available: true,
      title: 'Fix all safe mock issues (2)',
      kind: 'source.fixAll',
      fixCount: 2,
      edits: [{}, {}]
    },
    diff: DIFF,
    changed: true,
    applied: false,
    ...overrides
  };
}

test('colorizeDiff colors headers, hunks, additions, deletions, and markers', () => {
  assert.equal(colorizeDiff('', false), '');
  assert.equal(colorizeDiff(DIFF, false), DIFF);

  const colored = colorizeDiff([
    '--- a/x.nrqba',
    '+++ b/x.nrqba',
    '@@ -1 +1 @@',
    '-old',
    '+new',
    ' context',
    '\\ No newline at end of file',
    ''
  ].join('\n'), true);
  assert.match(colored, /\u001b\[1m--- a\/x\.nrqba\u001b\[0m/);
  assert.match(colored, /\u001b\[1m\+\+\+ b\/x\.nrqba\u001b\[0m/);
  assert.match(colored, /\u001b\[36m@@ -1 \+1 @@\u001b\[0m/);
  assert.match(colored, /\u001b\[31m-old\u001b\[0m/);
  assert.match(colored, /\u001b\[32m\+new\u001b\[0m/);
  assert.match(colored, /^ context$/m);
  assert.match(colored, /\u001b\[90m\\ No newline at end of file\u001b\[0m/);
  assert.equal(colored.endsWith('\n'), true);
});

test('formatFixText renders a preview with fixes, plan, diff, and footer', () => {
  const text = formatFixText(previewData(), { color: false });
  assert.equal(
    text,
    [
      'File: src/main.nrqba',
      'Mode: preview',
      'Diagnostics: 2 selected, 2 fixable',
      'Fixes:',
      "  NDA_TEST_BAD_VAR (error) Replace 'bad_var' with 'good_var' [quickfix, 1 edit]",
      "  NDA_TEST_DEPRECATED (warning) Replace 'old_type' with 'new_type' [quickfix, 1 edit]",
      'Plan: Fix all safe mock issues (2) (source.fixAll, 2 fixes, 2 edits)',
      '',
      '--- a/src/main.nrqba',
      '+++ b/src/main.nrqba',
      '@@ -1 +1 @@',
      '-let int bad_var = 1;',
      '+let int good_var = 1;',
      '',
      'Preview only. Run with --apply to write changes.',
      ''
    ].join('\n')
  );
});

test('formatFixText labels dry-run previews and quiet mode emits only the diff', () => {
  const dry = formatFixText(previewData({ dryRun: true }), { color: false });
  assert.match(dry, /^Mode: preview \(dry run\)$/m);

  const quiet = formatFixText(previewData(), { color: false, quiet: true });
  assert.equal(quiet, DIFF);

  const quietEmpty = formatFixText(previewData({
    fixes: [],
    plan: { available: false, title: null, kind: null, fixCount: 0, edits: [] },
    fixableDiagnosticCount: 0,
    selectedDiagnosticCount: 1,
    diff: '',
    changed: false
  }), { quiet: true });
  assert.equal(quietEmpty, '');
});

test('formatFixText reports applied changes and unchanged results', () => {
  const applied = formatFixText(previewData({
    mode: 'apply',
    applied: true
  }), { color: false });
  const lines = applied.split('\n');
  assert.equal(lines[1], 'Mode: apply');
  assert.equal(lines[lines.length - 2], 'Applied 2 safe fixes to src/main.nrqba.');
  assert.equal(applied.includes('Preview only.'), false);
  assert.equal(applied.endsWith('\n'), true);

  const singleApplied = formatFixText(previewData({
    mode: 'apply',
    applied: true,
    fixes: [previewData().fixes[0]],
    plan: {
      available: true,
      title: "Replace 'bad_var' with 'good_var'",
      kind: 'quickfix',
      fixCount: 1,
      edits: [{}]
    }
  }), { color: false });
  assert.match(singleApplied, /Plan: Replace 'bad_var' with 'good_var' \(quickfix, 1 fix, 1 edit\)/);
  assert.match(singleApplied, /Applied 1 safe fix to src\/main\.nrqba\./);

  const unfixable = previewData({
    fixes: [],
    plan: { available: false, title: null, kind: null, fixCount: 0, edits: [] },
    selectedDiagnosticCount: 1,
    fixableDiagnosticCount: 0,
    diff: '',
    changed: false
  });
  assert.equal(
    formatFixText(unfixable, { color: false }),
    [
      'File: src/main.nrqba',
      'Mode: preview',
      'Diagnostics: 1 selected, 0 fixable',
      'No safe fixes available.',
      ''
    ].join('\n')
  );

  const applyUnfixable = formatFixText({ ...unfixable, mode: 'apply' }, { color: false });
  assert.equal(
    applyUnfixable,
    [
      'File: src/main.nrqba',
      'Mode: apply',
      'Diagnostics: 1 selected, 0 fixable',
      'No safe fixes available.',
      'No changes written.',
      ''
    ].join('\n')
  );
});

test('formatFixText reports no-change preview and apply states for available plans', () => {
  const unchanged = previewData({
    fixes: [previewData().fixes[0]],
    plan: {
      available: true,
      title: "Replace 'bad_var' with 'good_var'",
      kind: 'quickfix',
      fixCount: 1,
      edits: [{}]
    },
    selectedDiagnosticCount: 1,
    fixableDiagnosticCount: 1,
    diff: '',
    changed: false,
    applied: false
  });

  assert.equal(formatFixText(unchanged, { color: false }), [
    'File: src/main.nrqba',
    'Mode: preview',
    'Diagnostics: 1 selected, 1 fixable',
    'Fixes:',
    "  NDA_TEST_BAD_VAR (error) Replace 'bad_var' with 'good_var' [quickfix, 1 edit]",
    "Plan: Replace 'bad_var' with 'good_var' (quickfix, 1 fix, 1 edit)",
    'No changes to preview.',
    ''
  ].join('\n'));

  assert.equal(formatFixText({ ...unchanged, mode: 'apply' }, { color: false }), [
    'File: src/main.nrqba',
    'Mode: apply',
    'Diagnostics: 1 selected, 1 fixable',
    'Fixes:',
    "  NDA_TEST_BAD_VAR (error) Replace 'bad_var' with 'good_var' [quickfix, 1 edit]",
    "Plan: Replace 'bad_var' with 'good_var' (quickfix, 1 fix, 1 edit)",
    'No changes written.',
    ''
  ].join('\n'));

  assert.equal(formatFixText(unchanged, { color: false, quiet: true }), '');
});

test('formatFixText colors severities and diff lines', () => {
  const colored = formatFixText(previewData(), { color: true });
  assert.match(colored, /\u001b\[31merror\u001b\[0m/);
  assert.match(colored, /\u001b\[33mwarning\u001b\[0m/);
  assert.match(colored, /\u001b\[31m-let int bad_var = 1;\u001b\[0m/);
  assert.match(colored, /\u001b\[32m\+let int good_var = 1;\u001b\[0m/);
  assert.match(colored, /\u001b\[36m@@ -1 \+1 @@\u001b\[0m/);
});
