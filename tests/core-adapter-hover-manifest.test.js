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
    LANGUAGE_VERSION: 'test',
    PACKAGE_VERSION: 'test',
    getHoversAtPosition: () => [],
    parseNirqobaToml: () => ({ valid: true, diagnostics: [] }),
    findProjectRoot: () => ({ projectRoot: null, manifestPath: null }),
    ...overrides
  };
}

test('CoreAdapter delegates hover lookup with a zero-based position', () => {
  const adapter = createCoreAdapter({ explicitPath: MOCK_CORE_PATH, env: {} });
  const analysis = adapter.analyzeFile('let int bad_var = 1;\n', { filePath: 'main.nrqba' });
  const hovers = adapter.getHoversAtPosition(analysis.diagnostics, { line: 0, column: 8 });
  assert.equal(Array.isArray(hovers), true);
  assert.equal(hovers.length, 1);
  assert.equal(hovers[0].code, 'NDA_TEST_BAD_VAR');
  assert.match(hovers[0].markdown, /Bad variable marker/);
  assert.deepEqual(
    adapter.getHoversAtPosition(analysis.diagnostics, { line: 5, column: 0 }),
    []
  );
});

test('CoreAdapter rejects invalid hover results and wraps thrown hover errors', () => {
  const invalid = new CoreAdapter(stubCore({ getHoversAtPosition: () => null }));
  assert.throws(
    () => invalid.getHoversAtPosition([], { line: 0, column: 0 }),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_INVALID_RESULT'
  );

  const throwing = new CoreAdapter(stubCore({
    getHoversAtPosition() { throw new Error('hover boom'); }
  }));
  assert.throws(
    () => throwing.getHoversAtPosition([], { line: 0, column: 0 }),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_HOVER_FAILED' && /hover boom/.test(err.message)
  );
});

test('CoreAdapter parses Nirqoba.toml through the shared core', () => {
  const adapter = createCoreAdapter({ explicitPath: MOCK_CORE_PATH, env: {} });
  const parsed = adapter.parseNirqobaToml('[package]\nname = "demo"\n', null);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.package.name, 'demo');
  assert.deepEqual(parsed.diagnostics, []);
});

test('CoreAdapter rejects invalid manifest results and wraps thrown manifest errors', () => {
  const invalid = new CoreAdapter(stubCore({ parseNirqobaToml: () => ({ valid: true }) }));
  assert.throws(
    () => invalid.parseNirqobaToml('', null),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_INVALID_RESULT'
  );

  const throwing = new CoreAdapter(stubCore({
    parseNirqobaToml() { throw new Error('manifest boom'); }
  }));
  assert.throws(
    () => throwing.parseNirqobaToml('', null),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_MANIFEST_FAILED' && /manifest boom/.test(err.message)
  );
});

test('CoreAdapter validates project root lookups and wraps thrown errors', () => {
  const adapter = new CoreAdapter(stubCore({
    findProjectRoot: () => ({ projectRoot: '/tmp/project', manifestPath: '/tmp/project/Nirqoba.toml' })
  }));
  assert.deepEqual(adapter.findProjectRoot('/tmp/project'), {
    projectRoot: '/tmp/project',
    manifestPath: '/tmp/project/Nirqoba.toml'
  });

  const invalid = new CoreAdapter(stubCore({ findProjectRoot: () => null }));
  assert.throws(
    () => invalid.findProjectRoot('/tmp/project'),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_INVALID_RESULT'
  );

  const throwing = new CoreAdapter(stubCore({
    findProjectRoot() { throw new Error('root boom'); }
  }));
  assert.throws(
    () => throwing.findProjectRoot('/tmp/project'),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_MANIFEST_FAILED' && /root boom/.test(err.message)
  );
});
