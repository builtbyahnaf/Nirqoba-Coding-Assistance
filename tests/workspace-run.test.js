'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { createCoreAdapter, CoreAdapter } = require('../src/core/adapter');
const { runWorkspaceAnalysis } = require('../src/workspace/run');
const { CoreError } = require('../src/cli/errors');

const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');
const WORKSPACE_FIXTURE = path.join(__dirname, 'fixtures', 'workspace');

test('workspace analysis rejects invalid analyzers and wraps analyzer failures', () => {
  const invalidAdapter = {
    createWorkspaceAnalyzer: () => ({})
  };
  assert.throws(
    () => runWorkspaceAnalysis(invalidAdapter, process.cwd()),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_INVALID_RESULT'
  );

  const throwingAdapter = {
    createWorkspaceAnalyzer: () => ({
      indexWorkspace() { throw new Error('workspace boom'); },
      dispose() { throw new Error('dispose should not mask'); }
    })
  };
  assert.throws(
    () => runWorkspaceAnalysis(throwingAdapter, process.cwd()),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_ANALYSIS_FAILED' && /workspace boom/.test(err.message)
  );

  let disposed = false;
  const disposingAdapter = {
    createWorkspaceAnalyzer: () => ({
      indexWorkspace() {},
      getSummary() { return {}; },
      getAllDiagnostics() { return { manifestDiagnostics: [], files: {} }; },
      dispose() { disposed = true; }
    })
  };
  const report = runWorkspaceAnalysis(disposingAdapter, process.cwd(), { displayRoot: '.' });
  assert.equal(disposed, true);
  assert.equal(report.summary.fileCount, 0);
});

test('CoreAdapter delegates analyzeWorkspace and validates its result shape', () => {
  const adapter = createCoreAdapter({ corePath: MOCK_CORE_PATH, env: {} });
  const result = adapter.analyzeWorkspace(WORKSPACE_FIXTURE, {});
  assert.equal(result.projectRoot, WORKSPACE_FIXTURE);
  assert.equal(result.hasManifest, true);
  assert.equal(result.fileCount, 6);
  assert.equal(Array.isArray(result.manifestDiagnostics), true);
  assert.equal(Object.keys(result.files).length, 6);

  const invalid = new CoreAdapter({
    SCHEMA_VERSION: 1,
    LANGUAGE_VERSION: 'x',
    PACKAGE_VERSION: 'x',
    analyzeWorkspace() { return { projectRoot: 'x' }; }
  });
  assert.throws(
    () => invalid.analyzeWorkspace('x'),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_INVALID_RESULT'
  );

  const throwing = new CoreAdapter({
    SCHEMA_VERSION: 1,
    LANGUAGE_VERSION: 'x',
    PACKAGE_VERSION: 'x',
    analyzeWorkspace() { throw new Error('ws crash'); }
  });
  assert.throws(
    () => throwing.analyzeWorkspace('x'),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_ANALYSIS_FAILED' && /ws crash/.test(err.message)
  );
});
