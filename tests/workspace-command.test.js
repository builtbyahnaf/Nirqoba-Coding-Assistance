'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const workspace = require('../src/commands/workspace');
const { createMemoryIO } = require('./helpers/io');
const { UsageError } = require('../src/cli/errors');

const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');
const WORKSPACE_FIXTURE = path.join(__dirname, 'fixtures', 'workspace');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-ws-cmd-'));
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

test('workspace emits a deterministic JSON envelope with graph and visibility data', () => {
  const mem = createMemoryIO();
  const cwd = path.resolve(__dirname, '..');
  const result = runWorkspace({}, [WORKSPACE_FIXTURE], mem.io, { cwd });
  assert.equal(result.exitCode, 1);
  assert.equal(mem.errText(), '');

  const envelope = JSON.parse(mem.outText());
  assert.deepEqual(Object.keys(envelope), [
    'schemaVersion', 'tool', 'command', 'ok', 'exitCode', 'core', 'error', 'data'
  ]);
  assert.equal(envelope.command, 'workspace');
  assert.equal(envelope.ok, false);
  assert.equal(envelope.exitCode, 1);
  assert.equal(envelope.error, null);
  assert.deepEqual(envelope.core, {
    schemaVersion: 1,
    languageVersion: '1.0-mock',
    packageVersion: '0.0.1'
  });

  const data = envelope.data;
  assert.equal(data.root, WORKSPACE_FIXTURE);
  assert.equal(data.displayRoot, 'tests/fixtures/workspace');
  assert.equal(data.projectRootFound, true);
  assert.equal(data.manifest.path, 'Nirqoba.toml');
  assert.equal(data.manifest.valid, true);
  assert.equal(data.target, null);
  assert.deepEqual(data.ruleOverrides, {});
  assert.equal(data.failOn, 'error');
  assert.equal(data.failing, true);
  assert.deepEqual(data.summary.diagnostics, {
    total: 4,
    error: 4,
    warning: 0,
    information: 0,
    hint: 0
  });
  assert.equal(data.files.length, 6);
  assert.deepEqual(data.graph.edges, [
    { from: 'src/cycle_a.nrqba', to: 'src/cycle_b.nrqba' },
    { from: 'src/cycle_b.nrqba', to: 'src/cycle_a.nrqba' },
    { from: 'src/main.nrqba', to: 'src/math.nrqba' },
    { from: 'src/main.nrqba', to: 'src/util.nrqba' }
  ]);
  assert.equal(data.visibility.diagnostics.some((diag) => diag.code === 'NDA_WS_PRIVATE_ACCESS'), true);
});

test('workspace JSON output is byte-identical across repeated runs', (t) => {
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, 'main.nrqba'), 'module main;\npublic int function main() { return 0; }\n');
  const first = createMemoryIO();
  const second = createMemoryIO();
  const overrides = { cwd: dir, format: 'json' };
  runWorkspace({}, [dir], first.io, overrides);
  runWorkspace({}, [dir], second.io, overrides);
  assert.equal(first.outText(), second.outText());
});

test('workspace accepts a file path and falls back when no manifest exists', (t) => {
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, 'app.nrqba'), 'module app;\npublic int function main() { return 0; }\n');
  const mem = createMemoryIO();
  const result = runWorkspace({}, [path.join(dir, 'app.nrqba')], mem.io, { cwd: dir });
  assert.equal(result.exitCode, 0);
  const envelope = JSON.parse(mem.outText());
  assert.equal(envelope.ok, true);
  assert.equal(envelope.data.projectRootFound, false);
  assert.equal(envelope.data.manifest.found, false);
  assert.equal(envelope.data.manifest.path, null);
  assert.equal(envelope.data.displayRoot, '.');
  assert.equal(envelope.data.files.length, 1);
  assert.equal(envelope.data.files[0].path, 'app.nrqba');
});

test('workspace applies fail-on thresholds and rule overrides', () => {
  const cwd = path.resolve(__dirname, '..');
  const quietRules = {
    rule: [
      'NDA_WS_CYCLIC_IMPORT=off',
      'NDA_WS_UNRESOLVED_IMPORT_MEMBER=off',
      'NDA_WS_MISSING_MODULE=off',
      'NDA_WS_PRIVATE_ACCESS=warning'
    ]
  };

  const defaultMem = createMemoryIO();
  assert.equal(runWorkspace(quietRules, [WORKSPACE_FIXTURE], defaultMem.io, { cwd }).exitCode, 0);
  const defaultEnvelope = JSON.parse(defaultMem.outText());
  assert.equal(defaultEnvelope.ok, true);
  assert.equal(defaultEnvelope.data.summary.diagnostics.warning, 1);
  assert.equal(defaultEnvelope.data.summary.diagnostics.error, 0);
  assert.deepEqual(defaultEnvelope.data.ruleOverrides, {
    NDA_WS_CYCLIC_IMPORT: 'off',
    NDA_WS_MISSING_MODULE: 'off',
    NDA_WS_PRIVATE_ACCESS: 'warning',
    NDA_WS_UNRESOLVED_IMPORT_MEMBER: 'off'
  });

  const strictMem = createMemoryIO();
  assert.equal(
    runWorkspace({ ...quietRules, 'fail-on': 'warning' }, [WORKSPACE_FIXTURE], strictMem.io, { cwd }).exitCode,
    1
  );
  assert.equal(JSON.parse(strictMem.outText()).data.failing, true);

  const neverMem = createMemoryIO();
  assert.equal(
    runWorkspace({ 'fail-on': 'never' }, [WORKSPACE_FIXTURE], neverMem.io, { cwd }).exitCode,
    0
  );
  const neverEnvelope = JSON.parse(neverMem.outText());
  assert.equal(neverEnvelope.ok, true);
  assert.equal(neverEnvelope.data.failing, false);
  assert.equal(neverEnvelope.data.summary.diagnostics.error, 4);

  assert.throws(
    () => runWorkspace({ rule: ['NOPE=off'] }, [WORKSPACE_FIXTURE], createMemoryIO().io, { cwd }),
    (err) => err instanceof UsageError && err.code === 'NCA_UNKNOWN_RULE'
  );
});

test('workspace pretty-prints JSON and forwards target metadata', () => {
  const cwd = path.resolve(__dirname, '..');
  const mem = createMemoryIO();
  runWorkspace({ target: 'windows-x64', 'fail-on': 'never' }, [WORKSPACE_FIXTURE], mem.io, {
    cwd,
    pretty: true
  });
  assert.match(mem.outText(), /\n {2}"schemaVersion": 1,/);
  const envelope = JSON.parse(mem.outText());
  assert.equal(envelope.data.target, 'windows-x64');
  assert.equal(envelope.exitCode, 0);
});
