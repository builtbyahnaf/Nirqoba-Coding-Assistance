'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { createCoreAdapter } = require('../src/core/adapter');
const { UsageError } = require('../src/cli/errors');
const {
  normalizeCodeFilters,
  filterDiagnosticsByCode,
  collectApplicableFixes,
  buildFixPlan,
  applyFixPlan
} = require('../src/fix/plan');

const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');

function mockAdapter() {
  return createCoreAdapter({ explicitPath: MOCK_CORE_PATH, env: {} });
}

test('normalizeCodeFilters validates, deduplicates, and sorts codes', () => {
  assert.deepEqual(normalizeCodeFilters(undefined), []);
  assert.deepEqual(normalizeCodeFilters(null), []);
  assert.deepEqual(
    normalizeCodeFilters(['NDA_TEST_NULL', 'NDA_TEST_BAD_VAR', 'NDA_TEST_NULL'], ['NDA_TEST_BAD_VAR', 'NDA_TEST_NULL']),
    ['NDA_TEST_BAD_VAR', 'NDA_TEST_NULL']
  );
  assert.throws(
    () => normalizeCodeFilters(['NOPE'], ['NDA_TEST_BAD_VAR']),
    (err) => err instanceof UsageError && err.code === 'NCA_UNKNOWN_RULE' && err.details.code === 'NOPE'
  );
  assert.throws(
    () => normalizeCodeFilters(['   '], ['NDA_TEST_BAD_VAR']),
    (err) => err instanceof UsageError && err.code === 'NCA_EMPTY_OPTION_VALUE'
  );
  assert.throws(() => normalizeCodeFilters('NOT_ARRAY'), /must be an array/);
});

test('filterDiagnosticsByCode copies without filters and filters selected codes', () => {
  const diagnostics = [
    { code: 'NDA_A', message: 'a' },
    { code: 'NDA_B', message: 'b' }
  ];
  const copy = filterDiagnosticsByCode(diagnostics, []);
  assert.deepEqual(copy, diagnostics);
  assert.notEqual(copy, diagnostics);
  assert.deepEqual(filterDiagnosticsByCode(diagnostics, ['NDA_B']).map((d) => d.code), ['NDA_B']);
  assert.deepEqual(filterDiagnosticsByCode(null, []), []);
});

test('collectApplicableFixes keeps only the first safe fix with edits', () => {
  const adapter = {
    getFixesForDiagnostic: (diagnostic) => {
      if (diagnostic.code === 'NDA_UNSAFE') {
        return [{ title: 'Unsafe', kind: 'quickfix', safe: false, edits: [{ range: {}, newText: 'x' }] }];
      }
      if (diagnostic.code === 'NDA_EMPTY') {
        return [{ title: 'Empty', kind: 'quickfix', safe: true, edits: [] }];
      }
      return [
        { title: 'Second', kind: 'quickfix', diagnosticCode: 'NDA_A', isPreferred: false, safe: true, edits: [{}, {}] },
        { title: 'First', kind: 'quickfix', diagnosticCode: 'NDA_A', isPreferred: true, safe: true, edits: [{}] }
      ];
    }
  };
  const diagnostics = [
    { code: 'NDA_A', severity: 'error', message: 'A message' },
    { code: 'NDA_UNSAFE', severity: 'warning', message: 'Unsafe' },
    { code: 'NDA_EMPTY', severity: 'error', message: 'Empty' }
  ];
  const entries = collectApplicableFixes(adapter, diagnostics, 'source');
  assert.equal(entries.length, 1);
  assert.equal(entries[0].metadata.title, 'Second');
  assert.equal(entries[0].metadata.diagnosticCode, 'NDA_A');
  assert.equal(entries[0].metadata.severity, 'error');
  assert.equal(entries[0].metadata.message, 'A message');
  assert.equal(entries[0].metadata.safe, true);
  assert.equal(entries[0].metadata.editCount, 2);
  assert.deepEqual(entries[0].metadata.isPreferred, false);
});

test('buildFixPlan plans and applies one safe fix from the mock core', () => {
  const adapter = mockAdapter();
  const source = 'let int bad_var = 1;\n';
  const analysis = adapter.analyzeFile(source);
  const result = buildFixPlan(adapter, source, analysis.diagnostics);

  assert.equal(result.fixableDiagnosticCount, 1);
  assert.equal(result.fixes.length, 1);
  assert.equal(result.fixes[0].diagnosticCode, 'NDA_TEST_BAD_VAR');
  assert.equal(result.fixes[0].title, "Replace 'bad_var' with 'good_var'");
  assert.equal(result.fixes[0].kind, 'quickfix');
  assert.equal(result.plan.available, true);
  assert.equal(result.plan.title, "Replace 'bad_var' with 'good_var'");
  assert.equal(result.plan.kind, 'quickfix');
  assert.equal(result.plan.fixCount, 1);
  assert.equal(result.plan.edits.length, 1);
  assert.deepEqual(result.plan.edits, result.sortedEdits);

  const applied = applyFixPlan(adapter, source, result.sortedEdits);
  assert.equal(applied.changed, true);
  assert.equal(applied.text, 'let int good_var = 1;\n');
});

test('buildFixPlan uses the core Fix-All action for multiple safe fixes', () => {
  const adapter = mockAdapter();
  const source = 'let int bad_var = 1;\nlet old_type value = 2;\n';
  const analysis = adapter.analyzeFile(source);
  const result = buildFixPlan(adapter, source, analysis.diagnostics);

  assert.equal(result.fixableDiagnosticCount, 2);
  assert.deepEqual(result.fixes.map((fix) => fix.diagnosticCode), ['NDA_TEST_BAD_VAR', 'NDA_TEST_DEPRECATED']);
  assert.equal(result.plan.available, true);
  assert.equal(result.plan.title, 'Fix all safe mock issues (2)');
  assert.equal(result.plan.kind, 'source.fixAll');
  assert.equal(result.plan.fixCount, 2);
  assert.equal(result.plan.edits.length, 2);
  assert.equal(result.plan.edits[0].newText, 'good_var');
  assert.equal(result.plan.edits[1].newText, 'new_type');

  const applied = applyFixPlan(adapter, source, result.sortedEdits);
  assert.equal(applied.text, 'let int good_var = 1;\nlet new_type value = 2;\n');
});

test('buildFixPlan reports no plan for unfixable diagnostics and ignores non-fixable ones', () => {
  const adapter = mockAdapter();
  const unfixableSource = 'int unfixable_marker = 1;\n';
  const unfixable = buildFixPlan(adapter, unfixableSource, adapter.analyzeFile(unfixableSource).diagnostics);
  assert.equal(unfixable.fixableDiagnosticCount, 0);
  assert.deepEqual(unfixable.fixes, []);
  assert.deepEqual(unfixable.plan, {
    available: false,
    title: null,
    kind: null,
    fixCount: 0,
    edits: []
  });
  assert.deepEqual(unfixable.sortedEdits, []);
  assert.deepEqual(applyFixPlan(adapter, unfixableSource, []), { text: unfixableSource, changed: false });

  const mixedSource = 'let int bad_var = 1;\nint unfixable_marker = 2;\n';
  const mixed = buildFixPlan(adapter, mixedSource, adapter.analyzeFile(mixedSource).diagnostics);
  assert.equal(mixed.fixableDiagnosticCount, 1);
  assert.equal(mixed.fixes.length, 1);
  assert.equal(mixed.plan.available, true);
});

test('buildFixPlan falls back to per-diagnostic safe fixes when Fix-All is unavailable', () => {
  const adapter = mockAdapter();
  const source = 'let int bad_var = 1;\nlet old_type value = 2;\n';
  const analysis = adapter.analyzeFile(source);
  adapter.getFixAllAction = () => null;
  const result = buildFixPlan(adapter, source, analysis.diagnostics);
  assert.equal(result.plan.available, true);
  assert.equal(result.plan.title, 'Apply 2 safe fixes');
  assert.equal(result.plan.kind, 'source.fixAll');
  assert.equal(result.plan.fixCount, 2);
  assert.equal(result.plan.edits.length, 2);
});

test('fix plan output is deterministic across repeated runs', () => {
  const adapter = mockAdapter();
  const source = 'let int bad_var = 1;\nlet old_type value = 2;\n';
  const diagnostics = adapter.analyzeFile(source).diagnostics;
  const first = buildFixPlan(adapter, source, diagnostics);
  const second = buildFixPlan(adapter, source, diagnostics);
  assert.equal(JSON.stringify(first), JSON.stringify(second));
});
