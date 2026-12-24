'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createCoreAdapter } = require('../src/core/adapter');
const { runWorkspaceAnalysis } = require('../src/workspace/run');

const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');
const WORKSPACE_FIXTURE = path.join(__dirname, 'fixtures', 'workspace');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-ws-report-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function mockAdapter() {
  return createCoreAdapter({ corePath: MOCK_CORE_PATH, env: {} });
}

test('workspace report captures manifest, files, graph, and visibility diagnostics', () => {
  const adapter = mockAdapter();
  const report = runWorkspaceAnalysis(adapter, WORKSPACE_FIXTURE, { displayRoot: 'fixture' });

  assert.equal(report.root, WORKSPACE_FIXTURE);
  assert.equal(report.displayRoot, 'fixture');
  assert.equal(report.manifest.found, true);
  assert.equal(report.manifest.path, 'Nirqoba.toml');
  assert.equal(report.manifest.valid, true);
  assert.equal(report.manifest.package.name, 'fixture_workspace');
  assert.equal(report.manifest.bin.path, 'src/main.nrqba');
  assert.deepEqual(report.manifest.diagnostics, []);

  assert.equal(report.summary.fileCount, 6);
  assert.equal(report.summary.moduleCount, 6);
  assert.equal(report.summary.manifestDiagnosticCount, 0);
  assert.equal(report.summary.filesWithDiagnostics, 3);
  assert.deepEqual(report.summary.diagnostics, {
    total: 4,
    error: 4,
    warning: 0,
    information: 0,
    hint: 0
  });

  assert.deepEqual(report.files.map((file) => file.path), [
    'src/cycle_a.nrqba',
    'src/cycle_b.nrqba',
    'src/main.nrqba',
    'src/math.nrqba',
    'src/missing_import.nrqba',
    'src/util.nrqba'
  ]);

  const main = report.files.find((file) => file.path === 'src/main.nrqba');
  assert.equal(main.moduleName, 'main');
  assert.deepEqual(main.imports.map((imp) => ({
    target: imp.target,
    localAlias: imp.localAlias,
    status: imp.status,
    targetPath: imp.targetPath
  })), [
    { target: 'math', localAlias: 'm', status: 'resolved', targetPath: 'src/math.nrqba' },
    { target: 'util', localAlias: 'u', status: 'resolved', targetPath: 'src/util.nrqba' }
  ]);
  assert.deepEqual(main.dependencies, ['src/math.nrqba', 'src/util.nrqba']);
  assert.deepEqual(main.dependents, []);
  assert.deepEqual(main.diagnostics.map((diag) => diag.code), [
    'NDA_WS_PRIVATE_ACCESS',
    'NDA_WS_UNRESOLVED_IMPORT_MEMBER'
  ]);
  assert.deepEqual(main.exports, [{ name: 'run', kind: 'function', visibility: 'public' }]);

  const missingImport = report.files.find((file) => file.path === 'src/missing_import.nrqba');
  assert.equal(missingImport.moduleName, 'missing_user');
  assert.equal(missingImport.imports[0].status, 'missing');
  assert.equal(missingImport.imports[0].targetPath, null);
  assert.deepEqual(missingImport.diagnostics.map((diag) => diag.code), ['NDA_WS_MISSING_MODULE']);

  const util = report.files.find((file) => file.path === 'src/util.nrqba');
  assert.deepEqual(util.exports, [
    { name: 'public_value', kind: 'function', visibility: 'public' },
    { name: 'secret', kind: 'function', visibility: 'private' }
  ]);
  assert.deepEqual(util.dependents, ['src/main.nrqba']);

  const cycleA = report.files.find((file) => file.path === 'src/cycle_a.nrqba');
  assert.deepEqual(cycleA.dependencies, ['src/cycle_b.nrqba']);
  assert.deepEqual(cycleA.dependents, ['src/cycle_b.nrqba']);
  const cycleFilesWithDiagnostics = report.files
    .filter((file) => file.diagnostics.some((diag) => diag.code === 'NDA_WS_CYCLIC_IMPORT'))
    .map((file) => file.path);
  assert.equal(cycleFilesWithDiagnostics.length >= 1, true);

  assert.deepEqual(report.graph.nodes.map((node) => node.path), report.files.map((file) => file.path));
  assert.deepEqual(report.graph.edges, [
    { from: 'src/cycle_a.nrqba', to: 'src/cycle_b.nrqba' },
    { from: 'src/cycle_b.nrqba', to: 'src/cycle_a.nrqba' },
    { from: 'src/main.nrqba', to: 'src/math.nrqba' },
    { from: 'src/main.nrqba', to: 'src/util.nrqba' }
  ]);

  assert.deepEqual(report.visibility.diagnostics.map((diag) => ({
    path: diag.path,
    code: diag.code,
    severity: diag.severity
  })), [
    { path: 'src/main.nrqba', code: 'NDA_WS_PRIVATE_ACCESS', severity: 'error' },
    { path: 'src/main.nrqba', code: 'NDA_WS_UNRESOLVED_IMPORT_MEMBER', severity: 'error' }
  ]);
  const visibilityModule = report.visibility.modules.find((mod) => mod.path === 'src/math.nrqba');
  assert.deepEqual(visibilityModule.exports, [
    { name: 'add', kind: 'function', visibility: 'public' },
    { name: 'internal', kind: 'function', visibility: 'private' }
  ]);

  const portablePaths = [
    ...report.files.map((file) => file.path),
    ...report.graph.nodes.map((node) => node.path),
    ...report.graph.edges.flatMap((edge) => [edge.from, edge.to]),
    ...report.visibility.modules.map((mod) => mod.path),
    ...report.visibility.diagnostics.map((diag) => diag.path),
    ...report.files.flatMap((file) => file.imports.map((imp) => imp.targetPath || ''))
  ];
  assert.equal(portablePaths.some((value) => value.includes('\\')), false, 'report paths must use forward slashes');
  assert.equal(JSON.stringify(portablePaths).includes('\\\\'), false);
});

test('workspace report output is deterministic for identical inputs', () => {
  const adapter = mockAdapter();
  const first = runWorkspaceAnalysis(adapter, WORKSPACE_FIXTURE, { displayRoot: 'fixture' });
  const second = runWorkspaceAnalysis(adapter, WORKSPACE_FIXTURE, { displayRoot: 'fixture' });
  assert.equal(JSON.stringify(first), JSON.stringify(second));
  assert.deepEqual(Object.keys(first), [
    'root', 'displayRoot', 'manifest', 'summary', 'files', 'graph', 'visibility'
  ]);
});

test('workspace report applies rule overrides through the shared core', () => {
  const adapter = mockAdapter();
  const report = runWorkspaceAnalysis(adapter, WORKSPACE_FIXTURE, {
    rules: { NDA_WS_MISSING_MODULE: 'off', NDA_WS_PRIVATE_ACCESS: 'warning' }
  });
  const missingImport = report.files.find((file) => file.path === 'src/missing_import.nrqba');
  assert.deepEqual(missingImport.diagnostics, []);
  const main = report.files.find((file) => file.path === 'src/main.nrqba');
  const privateDiag = main.diagnostics.find((diag) => diag.code === 'NDA_WS_PRIVATE_ACCESS');
  assert.equal(privateDiag.severity, 'warning');
  assert.equal(report.summary.diagnostics.warning, 1);
});

test('workspace report works without a manifest and with an invalid manifest', (t) => {
  const adapter = mockAdapter();

  const noManifestDir = tempDir(t);
  fs.mkdirSync(path.join(noManifestDir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(noManifestDir, 'src', 'app.nrqba'), 'module app;\npublic int function main() { return 0; }\n');
  const noManifest = runWorkspaceAnalysis(adapter, noManifestDir, { displayRoot: '.' });
  assert.equal(noManifest.manifest.found, false);
  assert.equal(noManifest.manifest.path, null);
  assert.equal(noManifest.manifest.valid, null);
  assert.equal(noManifest.summary.fileCount, 1);
  assert.deepEqual(noManifest.files[0].dependencies, []);

  const invalidDir = tempDir(t);
  fs.writeFileSync(path.join(invalidDir, 'Nirqoba.toml'), '[package\nname = "broken"\n');
  fs.writeFileSync(path.join(invalidDir, 'main.nrqba'), 'module main;\npublic int function main() { return 0; }\n');
  const invalid = runWorkspaceAnalysis(adapter, invalidDir, { displayRoot: '.' });
  assert.equal(invalid.manifest.found, true);
  assert.equal(invalid.manifest.valid, false);
  assert.equal(invalid.manifest.diagnostics.length > 0, true);
  assert.equal(invalid.manifest.diagnostics[0].code, 'NDA_WS_INVALID_MANIFEST');
  assert.equal(invalid.summary.manifestDiagnosticCount, invalid.manifest.diagnostics.length);
});
