'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { createCoreAdapter } = require('../src/core/adapter');
const { runWorkspaceAnalysis } = require('../src/workspace/run');
const { formatWorkspaceText } = require('../src/format/workspaceText');

const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');
const WORKSPACE_FIXTURE = path.join(__dirname, 'fixtures', 'workspace');

test('formatWorkspaceText renders summary, manifest, dependencies, diagnostics, and quiet output', () => {
  const adapter = createCoreAdapter({ corePath: MOCK_CORE_PATH, env: {} });
  const report = runWorkspaceAnalysis(adapter, WORKSPACE_FIXTURE, { displayRoot: 'fixture' });
  const data = {
    ...report,
    failOn: 'error',
    failing: true
  };
  const text = formatWorkspaceText(data, { color: false, quiet: false });
  assert.match(text, /^Workspace: fixture\n/);
  assert.match(text, /Manifest: Nirqoba\.toml \(valid\)/);
  assert.match(text, /src\/main\.nrqba:8:22: error NDA_WS_PRIVATE_ACCESS/);
  assert.match(text, /src\/main\.nrqba:9:23: error NDA_WS_UNRESOLVED_IMPORT_MEMBER/);
  assert.match(text, /src\/missing_import\.nrqba:3:1: error NDA_WS_MISSING_MODULE/);
  assert.match(text, /Dependencies:/);
  assert.match(text, /src\/main\.nrqba -> src\/math\.nrqba/);
  assert.match(text, /Files: 6, Modules: 6/);
  assert.match(text, /Summary: 4 errors/);
  assert.equal(text.endsWith('\n'), true);

  const quiet = formatWorkspaceText(data, { color: false, quiet: true });
  assert.equal(quiet.includes('Workspace:'), false);
  assert.equal(quiet.includes('Manifest:'), false);
  assert.equal(quiet.includes('Summary:'), false);
  assert.match(quiet, /NDA_WS_PRIVATE_ACCESS/);

  const cleanData = {
    ...data,
    files: data.files.map((file) => ({ ...file, diagnostics: [] })),
    manifest: { ...data.manifest, diagnostics: [] },
    graph: { nodes: data.graph.nodes, edges: [] },
    summary: { ...data.summary, diagnostics: { total: 0, error: 0, warning: 0, information: 0, hint: 0 } }
  };
  const cleanText = formatWorkspaceText(cleanData, { color: false });
  assert.match(cleanText, /No diagnostics\./);
  assert.match(cleanText, /Dependencies: none/);
  assert.match(cleanText, /Summary: 0 diagnostics/);

  const colored = formatWorkspaceText({
    ...data,
    files: [{
      ...data.files.find((file) => file.path === 'src/main.nrqba'),
      diagnostics: [data.files.find((file) => file.path === 'src/main.nrqba').diagnostics[0]]
    }]
  }, { color: true });
  assert.match(colored, /\u001b\[31merror\u001b\[0m/);
});
