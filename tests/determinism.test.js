'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { runCli } = require('../src/cli/run');
const { createMemoryIO } = require('./helpers/io');

const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-determinism-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function runCapture(argv, cwd) {
  const mem = createMemoryIO();
  const result = runCli(argv, { io: mem.io, env: {}, cwd });
  return { exitCode: result.exitCode, stdout: mem.outText(), stderr: mem.errText() };
}

test('repeated analyze runs produce byte-identical JSON and text output', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'sample.nrqba');
  fs.writeFileSync(file, 'int function main() {\r\n  let old_type value = 1;\r\n  let int bad_var = 2;\r\n  return 0;\r\n}\r\n');

  const jsonArgs = ['analyze', file, '--core-path', MOCK_CORE_PATH, '--format', 'json'];
  const first = runCapture(jsonArgs, dir);
  const second = runCapture(jsonArgs, dir);
  assert.equal(first.exitCode, 1);
  assert.equal(first.stderr, '');
  assert.equal(first.stdout, second.stdout);
  assert.equal(first.exitCode, second.exitCode);

  const prettyArgs = [...jsonArgs, '--pretty'];
  assert.equal(runCapture(prettyArgs, dir).stdout, runCapture(prettyArgs, dir).stdout);

  const textArgs = ['analyze', file, '--core-path', MOCK_CORE_PATH, '--no-color'];
  const firstText = runCapture(textArgs, dir);
  const secondText = runCapture(textArgs, dir);
  assert.equal(firstText.exitCode, 1);
  assert.equal(firstText.stdout, secondText.stdout);
  assert.equal(firstText.stderr, '');
  assert.match(firstText.stdout, /2:7: warning NDA_TEST_DEPRECATED/);
  assert.match(firstText.stdout, /3:11: error NDA_TEST_BAD_VAR/);
  assert.match(firstText.stdout, /Summary: 1 error, 1 warning/);
});

test('repeated error envelopes are byte-identical and keep fixed key order', (t) => {
  const dir = tempDir(t);
  const args = ['analyze', path.join(dir, 'missing.nrqba'), '--format', 'json'];
  const first = runCapture(args, dir);
  const second = runCapture(args, dir);
  assert.equal(first.exitCode, 3);
  assert.equal(first.stdout, second.stdout);
  assert.equal(first.stderr, '');

  const envelope = JSON.parse(first.stdout);
  assert.deepEqual(Object.keys(envelope), [
    'schemaVersion', 'tool', 'command', 'ok', 'exitCode', 'core', 'error', 'data'
  ]);
  assert.deepEqual(Object.keys(envelope.error), ['code', 'kind', 'message', 'details']);
});
