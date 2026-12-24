'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const workspace = require('../src/commands/workspace');
const { runCli } = require('../src/cli/run');
const { createMemoryIO } = require('./helpers/io');
const { UsageError, IoError, CoreError } = require('../src/cli/errors');

const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');
const WORKSPACE_FIXTURE = path.join(__dirname, 'fixtures', 'workspace');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-ws-cmd-errors-'));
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

test('workspace rejects extra arguments, missing paths, and missing core', (t) => {
  const dir = tempDir(t);
  const cwd = path.resolve(__dirname, '..');

  assert.throws(
    () => runWorkspace({}, [WORKSPACE_FIXTURE, 'extra'], createMemoryIO().io, { cwd }),
    (err) => err instanceof UsageError && err.code === 'NCA_UNEXPECTED_ARGUMENT' && err.exitCode === 2
  );

  assert.throws(
    () => runWorkspace({}, [path.join(dir, 'missing-dir')], createMemoryIO().io, { cwd: dir }),
    (err) => err instanceof IoError && err.code === 'NCA_PATH_NOT_FOUND' && err.exitCode === 3
  );

  const file = path.join(dir, 'main.nrqba');
  fs.writeFileSync(file, 'module main;\npublic int function main() { return 0; }\n');
  assert.throws(
    () => runWorkspace({}, [dir], createMemoryIO().io, {
      cwd: dir,
      corePath: path.join(dir, 'missing-core.js')
    }),
    (err) => err instanceof CoreError && err.code === 'NCA_CORE_NOT_FOUND' && err.exitCode === 4
  );
});

test('workspace command routes through runCli and exposes help', () => {
  const cwd = path.resolve(__dirname, '..');
  const mem = createMemoryIO();
  const result = runCli(
    ['workspace', WORKSPACE_FIXTURE, '--core-path', MOCK_CORE_PATH, '--format', 'json'],
    { io: mem.io, env: {}, cwd }
  );
  assert.equal(result.exitCode, 1);
  assert.equal(mem.errText(), '');
  const envelope = JSON.parse(mem.outText());
  assert.equal(envelope.command, 'workspace');
  assert.equal(envelope.data.graph.nodes.length, 6);

  const helpMem = createMemoryIO();
  const helpResult = runCli(['help', 'workspace'], { io: helpMem.io, env: {}, cwd });
  assert.equal(helpResult.exitCode, 0);
  assert.match(helpMem.outText(), /Usage: nca workspace \[path\] \[options\]/);
  assert.match(helpMem.outText(), /--fail-on/);

  const errorMem = createMemoryIO();
  const errorResult = runCli(
    ['workspace', path.join(cwd, 'missing-path'), '--core-path', MOCK_CORE_PATH, '--format', 'json'],
    { io: errorMem.io, env: {}, cwd }
  );
  assert.equal(errorResult.exitCode, 3);
  assert.equal(errorMem.errText(), '');
  const envelopeError = JSON.parse(errorMem.outText());
  assert.equal(envelopeError.command, 'workspace');
  assert.equal(envelopeError.error.code, 'NCA_PATH_NOT_FOUND');
});
