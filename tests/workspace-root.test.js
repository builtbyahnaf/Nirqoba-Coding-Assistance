'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { resolveWorkspaceRoot } = require('../src/workspace/root');
const { createCoreAdapter } = require('../src/core/adapter');
const { IoError } = require('../src/cli/errors');

const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');
const WORKSPACE_FIXTURE = path.join(__dirname, 'fixtures', 'workspace');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-ws-root-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function mockAdapter() {
  return createCoreAdapter({ corePath: MOCK_CORE_PATH, env: {} });
}

test('resolveWorkspaceRoot discovers project root from a directory or file', () => {
  const adapter = mockAdapter();
  const cwd = process.cwd();
  const fromDir = resolveWorkspaceRoot(adapter, path.join(WORKSPACE_FIXTURE, 'src'), { cwd });
  assert.equal(fromDir.root, WORKSPACE_FIXTURE);
  assert.equal(fromDir.inputKind, 'directory');
  assert.equal(fromDir.projectRootFound, true);
  assert.equal(fromDir.manifestPath, path.join(WORKSPACE_FIXTURE, 'Nirqoba.toml'));
  assert.equal(fromDir.displayRoot, 'tests/fixtures/workspace');
  assert.equal(fromDir.displayRoot.includes('\\'), false);

  const fromFile = resolveWorkspaceRoot(adapter, path.join(WORKSPACE_FIXTURE, 'src', 'main.nrqba'), { cwd });
  assert.equal(fromFile.root, WORKSPACE_FIXTURE);
  assert.equal(fromFile.inputKind, 'file');
  assert.equal(fromFile.projectRootFound, true);

  const defaulted = resolveWorkspaceRoot(adapter, undefined, { cwd: WORKSPACE_FIXTURE });
  assert.equal(defaulted.root, WORKSPACE_FIXTURE);
  assert.equal(defaulted.requestedPath, '.');
  assert.equal(defaulted.displayRoot, '.');
});

test('resolveWorkspaceRoot falls back to the supplied directory without a manifest', (t) => {
  const dir = tempDir(t);
  const adapter = mockAdapter();
  const resolved = resolveWorkspaceRoot(adapter, dir, { cwd: dir });
  assert.equal(resolved.root, dir);
  assert.equal(resolved.projectRootFound, false);
  assert.equal(resolved.manifestPath, null);
  assert.equal(resolved.inputKind, 'directory');
});

test('resolveWorkspaceRoot reports missing paths as IO errors', (t) => {
  const dir = tempDir(t);
  const adapter = mockAdapter();
  assert.throws(
    () => resolveWorkspaceRoot(adapter, path.join(dir, 'missing-dir'), { cwd: dir }),
    (err) => err instanceof IoError && err.code === 'NCA_PATH_NOT_FOUND' && err.exitCode === 3
  );
});
