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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-fix-cli-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function run(argv, cwd) {
  const mem = createMemoryIO();
  const result = runCli(argv, { io: mem.io, env: {}, cwd });
  return { result, mem };
}

test('fix previews and applies through the CLI router', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'main.nrqba');
  fs.writeFileSync(file, 'let int bad_var = 1;\n', 'utf8');

  const preview = run(['fix', 'main.nrqba', '--core-path', MOCK_CORE_PATH, '--format', 'json'], dir);
  assert.equal(preview.result.exitCode, 0);
  assert.equal(preview.mem.errText(), '');
  const previewEnvelope = JSON.parse(preview.mem.outText());
  assert.equal(previewEnvelope.command, 'fix');
  assert.equal(previewEnvelope.ok, true);
  assert.equal(previewEnvelope.data.mode, 'preview');
  assert.equal(previewEnvelope.data.applied, false);
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int bad_var = 1;\n');

  const apply = run(['fix', 'main.nrqba', '--apply', '--core-path', MOCK_CORE_PATH, '--format', 'json'], dir);
  assert.equal(apply.result.exitCode, 0);
  assert.equal(apply.mem.errText(), '');
  const applyEnvelope = JSON.parse(apply.mem.outText());
  assert.equal(applyEnvelope.data.mode, 'apply');
  assert.equal(applyEnvelope.data.applied, true);
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int good_var = 1;\n');
});

test('fix maps conflicts, IO failures, and text output through the router', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'main.nrqba');
  fs.writeFileSync(file, 'let int bad_var = 1;\n', 'utf8');

  const conflict = run([
    'fix', 'main.nrqba', '--apply', '--dry-run',
    '--core-path', MOCK_CORE_PATH, '--format', 'json'
  ], dir);
  assert.equal(conflict.result.exitCode, 2);
  assert.equal(conflict.mem.errText(), '');
  const conflictEnvelope = JSON.parse(conflict.mem.outText());
  assert.equal(conflictEnvelope.command, 'fix');
  assert.equal(conflictEnvelope.error.code, 'NCA_CONFLICTING_OPTIONS');
  assert.equal(conflictEnvelope.error.kind, 'usage');
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int bad_var = 1;\n');

  const missing = run(['fix', 'missing.nrqba', '--core-path', MOCK_CORE_PATH], dir);
  assert.equal(missing.result.exitCode, 3);
  assert.equal(missing.mem.outText(), '');
  assert.match(missing.mem.errText(), /Error \[NCA_FILE_NOT_FOUND\]:/);

  const text = run(['fix', 'main.nrqba', '--core-path', MOCK_CORE_PATH, '--no-color'], dir);
  assert.equal(text.result.exitCode, 0);
  assert.equal(text.mem.errText(), '');
  assert.match(text.mem.outText(), /^File: main\.nrqba\n/);
  assert.match(text.mem.outText(), /^Preview only\. Run with --apply to write changes\.$/m);
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int bad_var = 1;\n');
});

test('fix command help documents apply and dry-run', () => {
  const help = run(['help', 'fix'], process.cwd());
  assert.equal(help.result.exitCode, 0);
  assert.equal(help.mem.errText(), '');
  assert.match(help.mem.outText(), /Usage: nca fix <file> \[options\]/);
  assert.match(help.mem.outText(), /--apply/);
  assert.match(help.mem.outText(), /--dry-run/);
  assert.match(help.mem.outText(), /--code/);
  assert.match(help.mem.outText(), /--rule/);
});
