'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const workspace = require('../src/commands/workspace');
const { createMemoryIO } = require('./helpers/io');

const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');
const WORKSPACE_FIXTURE = path.join(__dirname, 'fixtures', 'workspace');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-ws-cmd-text-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function runWorkspace(argvOptions, positionals, io, overrides = {}) {
  return workspace.execute({
    options: argvOptions,
    positionals,
    global: {
      format: 'json',
      pretty: false,
      color: false,
      quiet: false,
      corePath: MOCK_CORE_PATH,
      ...overrides
    },
    io,
    cwd: overrides.cwd || process.cwd(),
    env: {}
  });
}

test('workspace renders human-readable text and respects quiet', () => {
  const cwd = path.resolve(__dirname, '..');
  const mem = createMemoryIO();
  const result = runWorkspace({}, [WORKSPACE_FIXTURE], mem.io, { cwd, format: 'text' });
  assert.equal(result.exitCode, 1);
  assert.equal(mem.errText(), '');
  const text = mem.outText();
  assert.match(text, /^Workspace: tests\/fixtures\/workspace\n/);
  assert.match(text, /Manifest: Nirqoba\.toml \(valid\)/);
  assert.match(text, /NDA_WS_PRIVATE_ACCESS/);
  assert.match(text, /Dependencies:/);
  assert.match(text, /Summary: 4 errors/);

  const quietMem = createMemoryIO();
  runWorkspace({}, [WORKSPACE_FIXTURE], quietMem.io, { cwd, format: 'text', quiet: true });
  const quietText = quietMem.outText();
  assert.equal(quietText.includes('Workspace:'), false);
  assert.equal(quietText.includes('Summary:'), false);
  assert.match(quietText, /NDA_WS_PRIVATE_ACCESS/);
});

test('workspace reports invalid manifests and text manifest status', (t) => {
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, 'Nirqoba.toml'), '[package\n');
  fs.writeFileSync(path.join(dir, 'main.nrqba'), 'module main;\npublic int function main() { return 0; }\n');

  const mem = createMemoryIO();
  const result = runWorkspace({}, [dir], mem.io, { cwd: dir, format: 'text' });
  assert.equal(result.exitCode, 1);
  assert.match(mem.outText(), /Manifest: Nirqoba\.toml \(invalid\)/);
  assert.match(mem.outText(), /Nirqoba\.toml:1:1: error NDA_WS_INVALID_MANIFEST/);

  const jsonMem = createMemoryIO();
  runWorkspace({}, [dir], jsonMem.io, { cwd: dir });
  const envelope = JSON.parse(jsonMem.outText());
  assert.equal(envelope.data.manifest.valid, false);
  assert.equal(envelope.data.summary.manifestDiagnosticCount >= 1, true);
});
