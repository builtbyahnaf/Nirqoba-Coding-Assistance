'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { CoreAdapter, createCoreAdapter } = require('../src/core/adapter');
const { CoreError } = require('../src/cli/errors');

const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');

function stubCore(overrides = {}) {
  return {
    SCHEMA_VERSION: 1,
    LANGUAGE_VERSION: 'x',
    PACKAGE_VERSION: 'x',
    ...overrides
  };
}

test('CoreAdapter delegates fix APIs to the mock core and validates shapes', () => {
  const adapter = createCoreAdapter({ explicitPath: MOCK_CORE_PATH, env: {} });
  const source = 'let int bad_var = 1;\nlet int bad_var = 2;\n';
  const diagnostic = adapter.analyzeFile(source).diagnostics[0];

  const fixes = adapter.getFixesForDiagnostic(diagnostic, source);
  assert.equal(fixes.length, 1);
  assert.equal(fixes[0].safe, true);
  assert.equal(fixes[0].edits[0].newText, 'good_var');

  const action = adapter.getFixAllAction([diagnostic, { ...diagnostic, range: { ...diagnostic.range } }], source);
  assert.equal(action, null);

  const validation = adapter.validateEdits(fixes[0].edits, source.length);
  assert.equal(validation.valid, true);
  assert.equal(validation.sortedEdits.length, 1);

  const applied = adapter.applyEdits(source, validation.sortedEdits);
  assert.equal(applied.applied, true);
  assert.match(applied.text, /good_var/);
});

test('CoreAdapter wraps thrown fix API failures as core errors', () => {
  const boom = () => { throw new Error('fix crash'); };
  const adapter = new CoreAdapter(stubCore({
    getFixesForDiagnostic: boom,
    getFixAllAction: boom,
    validateEdits: boom,
    applyEdits: boom
  }));

  for (const call of [
    () => adapter.getFixesForDiagnostic({}, 'x'),
    () => adapter.getFixAllAction([], 'x'),
    () => adapter.validateEdits([], 0),
    () => adapter.applyEdits('x', [])
  ]) {
    assert.throws(
      call,
      (err) => err instanceof CoreError
        && err.code === 'NCA_CORE_FIX_FAILED'
        && err.exitCode === 4
        && /fix crash/.test(err.message)
    );
  }
});

test('CoreAdapter rejects malformed fix API results and preserves CoreError causes', () => {
  const adapter = new CoreAdapter(stubCore({
    getFixesForDiagnostic: () => ({ nope: true }),
    getFixAllAction: () => 'invalid',
    validateEdits: () => ({ valid: 'yes' }),
    applyEdits: () => ({ applied: true })
  }));

  for (const call of [
    () => adapter.getFixesForDiagnostic({}, 'x'),
    () => adapter.getFixAllAction([], 'x'),
    () => adapter.validateEdits([], 0),
    () => adapter.applyEdits('x', [])
  ]) {
    assert.throws(
      call,
      (err) => err instanceof CoreError && err.code === 'NCA_CORE_INVALID_RESULT' && err.exitCode === 4
    );
  }

  const allowedNull = new CoreAdapter(stubCore({ getFixAllAction: () => null }));
  assert.equal(allowedNull.getFixAllAction([], 'x'), null);

  const passthrough = new CoreAdapter(stubCore({
    getFixesForDiagnostic: () => { throw new CoreError('already wrapped', { code: 'NCA_CUSTOM_CORE' }); }
  }));
  assert.throws(
    () => passthrough.getFixesForDiagnostic({}, 'x'),
    (err) => err instanceof CoreError && err.code === 'NCA_CUSTOM_CORE'
  );
});
