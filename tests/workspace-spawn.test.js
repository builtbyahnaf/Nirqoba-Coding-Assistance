'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const BIN_PATH = path.resolve(__dirname, '..', 'bin', 'nca.js');
const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');
const WORKSPACE_FIXTURE = path.join(__dirname, 'fixtures', 'workspace');

function spawnNca(args, options = {}) {
  const env = { ...process.env };
  delete env.NCA_NDA_CORE_PATH;
  return spawnSync(process.execPath, [BIN_PATH, ...args], {
    cwd: options.cwd || path.resolve(__dirname, '..'),
    env,
    encoding: 'utf8'
  });
}

test('spawned CLI runs workspace JSON analysis and maps diagnostic exit code', () => {
  const result = spawnNca([
    'workspace', WORKSPACE_FIXTURE,
    '--core-path', MOCK_CORE_PATH,
    '--format', 'json'
  ]);
  assert.equal(result.status, 1);
  assert.equal(result.stderr, '');
  const envelope = JSON.parse(result.stdout);
  assert.equal(envelope.command, 'workspace');
  assert.equal(envelope.ok, false);
  assert.equal(envelope.exitCode, 1);
  assert.equal(envelope.data.summary.fileCount, 6);
  assert.equal(envelope.data.graph.edges.length, 4);
});

test('spawned CLI runs workspace text analysis and honors --fail-on never', () => {
  const result = spawnNca([
    'workspace', WORKSPACE_FIXTURE,
    '--core-path', MOCK_CORE_PATH,
    '--no-color',
    '--fail-on', 'never'
  ]);
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  assert.match(result.stdout, /^Workspace: tests\/fixtures\/workspace/);
  assert.match(result.stdout, /Summary: 4 errors/);
});
