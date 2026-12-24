'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  SUPPORTED_SCHEMA_VERSION,
  REQUIRED_FUNCTIONS,
  validateCoreSurface,
  loadCoreModule,
  CoreAdapter,
  createCoreAdapter
} = require('../src/core/adapter');
const { CoreError } = require('../src/cli/errors');

const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-adapter-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('validateCoreSurface accepts the mock core and reports missing functions/objects', () => {
  const mock = require(MOCK_CORE_PATH);
  assert.equal(SUPPORTED_SCHEMA_VERSION, 1);
  assert.deepEqual(validateCoreSurface(mock), { valid: true, missing: [] });

  const broken = { analyzeFile() {} };
  const result = validateCoreSurface(broken);
  assert.equal(result.valid, false);
  assert.ok(result.missing.includes(`function ${REQUIRED_FUNCTIONS[1]}`));
  assert.ok(result.missing.includes('object Severity'));
  assert.equal(validateCoreSurface(null).valid, false);
});

test('loadCoreModule loads a valid core from an explicit path', () => {
  const { core, resolution } = loadCoreModule({ explicitPath: MOCK_CORE_PATH, env: {} });
  assert.equal(core.SCHEMA_VERSION, 1);
  assert.equal(resolution.source, 'option');
  assert.equal(resolution.entryPath, MOCK_CORE_PATH);
});

test('loadCoreModule rejects modules that fail to load', (t) => {
  const dir = tempDir(t);
  const broken = path.join(dir, 'broken.js');
  fs.writeFileSync(broken, 'throw new Error("load boom");\n');
  assert.throws(
    () => loadCoreModule({ explicitPath: broken, env: {} }),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_LOAD_FAILED' && /load boom/.test(err.message)
  );
});

test('loadCoreModule rejects invalid surfaces and unsupported schema versions', (t) => {
  const dir = tempDir(t);
  const invalid = path.join(dir, 'invalid.js');
  fs.writeFileSync(invalid, 'module.exports = { SCHEMA_VERSION: 1 };\n');
  assert.throws(
    () => loadCoreModule({ explicitPath: invalid, env: {} }),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_INVALID_SURFACE' && err.details.missing.length > 0
  );

  const wrongSchema = path.join(dir, 'wrong-schema.js');
  const mock = fs.readFileSync(MOCK_CORE_PATH, 'utf8').replace('const SCHEMA_VERSION = 1;', 'const SCHEMA_VERSION = 99;');
  fs.writeFileSync(wrongSchema, mock);
  assert.throws(
    () => loadCoreModule({ explicitPath: wrongSchema, env: {} }),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_UNSUPPORTED_SCHEMA' && err.details.actualSchemaVersion === 99
  );
});

test('CoreAdapter exposes metadata, capabilities, and delegates analysis', () => {
  const adapter = createCoreAdapter({ explicitPath: MOCK_CORE_PATH, env: {} });
  assert.ok(adapter instanceof CoreAdapter);
  assert.deepEqual(adapter.metadata(), {
    schemaVersion: 1,
    languageVersion: '1.0-mock',
    packageVersion: '0.0.1'
  });
  const caps = adapter.capabilities();
  assert.equal(caps.singleFileAnalysis, true);
  assert.equal(caps.workspaceAnalysis, true);
  assert.equal(caps.quickFixes, true);
  assert.equal(caps.ruleRegistry, true);

  const result = adapter.analyzeFile('let int bad_var = 1;\n', { filePath: 'a.nrqba' });
  assert.equal(result.diagnostics.length, 1);
  assert.equal(result.diagnostics[0].code, 'NDA_TEST_BAD_VAR');
  assert.equal(adapter.listRules().length >= 4, true);
  assert.equal(adapter.getRuleMetadata('NDA_TEST_BAD_VAR').title, 'Bad variable marker');
  assert.equal(adapter.getRuleMetadata('NOPE'), null);
});

test('CoreAdapter rejects invalid analyzeFile results and wraps thrown errors', () => {
  const stub = {
    SCHEMA_VERSION: 1,
    LANGUAGE_VERSION: 'x',
    PACKAGE_VERSION: 'x',
    analyzeFile() { return { nope: true }; }
  };
  const adapter = new CoreAdapter(stub);
  assert.throws(
    () => adapter.analyzeFile('x'),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_INVALID_RESULT'
  );

  const throwing = new CoreAdapter({
    SCHEMA_VERSION: 1,
    LANGUAGE_VERSION: 'x',
    PACKAGE_VERSION: 'x',
    analyzeFile() { throw new Error('internal crash'); }
  });
  assert.throws(
    () => throwing.analyzeFile('x'),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_ANALYSIS_FAILED' && /internal crash/.test(err.message)
  );
});
