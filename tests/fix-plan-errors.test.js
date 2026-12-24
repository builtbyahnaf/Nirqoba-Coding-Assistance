'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { createCoreAdapter } = require('../src/core/adapter');
const { CoreError } = require('../src/cli/errors');
const { buildFixPlan, applyFixPlan } = require('../src/fix/plan');

const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');

function mockAdapterWith(overrides = {}) {
  const base = createCoreAdapter({ explicitPath: MOCK_CORE_PATH, env: {} });
  return Object.assign(Object.create(Object.getPrototypeOf(base)), base, overrides);
}

const SOURCE = 'let int bad_var = 1;\n';
const EDIT = {
  range: {
    start: { line: 0, column: 8, offset: 8 },
    end: { line: 0, column: 15, offset: 15 }
  },
  newText: 'good_var'
};
const DIAGNOSTIC = { code: 'NDA_TEST_BAD_VAR', severity: 'error', message: 'Bad variable' };

function adapterReturning(validateResult) {
  return {
    getFixesForDiagnostic: () => [{
      title: 'Fix',
      kind: 'quickfix',
      safe: true,
      edits: [EDIT]
    }],
    getFixAllAction: () => null,
    validateEdits: () => validateResult,
    applyEdits: () => ({ applied: true, text: SOURCE })
  };
}

test('buildFixPlan reports validation failure reasons as NCA_CORE_INVALID_RESULT', () => {
  const adapter = adapterReturning({ valid: false, reason: 'Overlapping edits at offset 4.', sortedEdits: [] });
  assert.throws(
    () => buildFixPlan(adapter, SOURCE, [DIAGNOSTIC]),
    (err) => err instanceof CoreError
      && err.code === 'NCA_CORE_INVALID_RESULT'
      && err.exitCode === 4
      && err.details.reason === 'Overlapping edits at offset 4.'
      && /Overlapping edits at offset 4\./.test(err.message)
  );

  const noReason = adapterReturning({ valid: false, sortedEdits: [] });
  assert.throws(
    () => buildFixPlan(noReason, SOURCE, [DIAGNOSTIC]),
    (err) => err instanceof CoreError
      && err.code === 'NCA_CORE_INVALID_RESULT'
      && err.details.reason === 'Edit validation failed.'
  );
});

test('buildFixPlan rejects a missing sortedEdits array', () => {
  const adapter = adapterReturning({ valid: true });
  assert.throws(
    () => buildFixPlan(adapter, SOURCE, [DIAGNOSTIC]),
    (err) => err instanceof CoreError
      && err.code === 'NCA_CORE_INVALID_RESULT'
      && err.details.expected === 'sortedEdits array'
  );

  const notArray = adapterReturning({ valid: true, sortedEdits: 'nope' });
  assert.throws(
    () => buildFixPlan(notArray, SOURCE, [DIAGNOSTIC]),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_INVALID_RESULT'
  );
});

test('buildFixPlan rejects malformed validated edits', () => {
  const malformedEdits = [
    null,
    {},
    { range: { start: { line: 0, column: 0, offset: 0 }, end: { line: 0, column: 0, offset: 0 } } },
    { range: { start: { line: 0, column: 0, offset: 0 }, end: { line: 0, column: 0, offset: 0 } }, newText: 42 },
    {
      range: {
        start: { line: '0', column: 0, offset: 0 },
        end: { line: 0, column: 0, offset: 0 }
      },
      newText: 'x'
    },
    {
      range: {
        start: { line: 0, column: 0, offset: -1 },
        end: { line: 0, column: 0, offset: 0 }
      },
      newText: 'x'
    },
    {
      range: {
        start: { line: 0, column: 0, offset: 0 },
        end: { line: 0, column: 0, offset: 1.5 }
      },
      newText: 'x'
    }
  ];

  for (const malformed of malformedEdits) {
    const adapter = adapterReturning({ valid: true, sortedEdits: [malformed] });
    assert.throws(
      () => buildFixPlan(adapter, SOURCE, [DIAGNOSTIC]),
      (err) => err instanceof CoreError
        && err.code === 'NCA_CORE_INVALID_RESULT'
        && /malformed edit/.test(err.message),
      `expected malformed edit to be rejected: ${JSON.stringify(malformed)}`
    );
  }
});

test('buildFixPlan rejects Fix-All actions whose edits fail validation', () => {
  const source = 'let int bad_var = 1;\nlet old_type value = 2;\n';
  const adapter = mockAdapterWith({
    validateEdits: () => ({ valid: false, reason: 'Fix-All overlap.', sortedEdits: [] })
  });
  const diagnostics = adapter.analyzeFile(source).diagnostics;
  assert.throws(
    () => buildFixPlan(adapter, source, diagnostics),
    (err) => err instanceof CoreError
      && err.code === 'NCA_CORE_INVALID_RESULT'
      && err.details.reason === 'Fix-All overlap.'
  );
});

test('applyFixPlan reports failed applications as NCA_CORE_INVALID_RESULT', () => {
  const adapter = {
    applyEdits: () => ({ applied: false, text: SOURCE, reason: 'Stale edits.' })
  };
  assert.throws(
    () => applyFixPlan(adapter, SOURCE, [EDIT]),
    (err) => err instanceof CoreError
      && err.code === 'NCA_CORE_INVALID_RESULT'
      && err.exitCode === 4
      && err.details.reason === 'Stale edits.'
      && /Stale edits\./.test(err.message)
  );

  const noReason = { applyEdits: () => ({ applied: false, text: SOURCE }) };
  assert.throws(
    () => applyFixPlan(noReason, SOURCE, [EDIT]),
    (err) => err instanceof CoreError
      && err.code === 'NCA_CORE_INVALID_RESULT'
      && err.details.reason === 'Core did not apply the edits.'
  );
});

test('applyFixPlan reports unchanged text when applied result equals source', () => {
  const adapter = { applyEdits: () => ({ applied: true, text: SOURCE }) };
  assert.deepEqual(applyFixPlan(adapter, SOURCE, [EDIT]), { text: SOURCE, changed: false });
  assert.deepEqual(applyFixPlan(adapter, SOURCE, []), { text: SOURCE, changed: false });
  assert.deepEqual(applyFixPlan(adapter, SOURCE, null), { text: SOURCE, changed: false });
});
