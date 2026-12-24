'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const BIN_PATH = path.resolve(__dirname, '..', 'bin', 'nca.js');
const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-fix-spawn-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function spawnNca(args, options = {}) {
  const env = { ...process.env };
  delete env.NCA_NDA_CORE_PATH;
  return spawnSync(process.execPath, [BIN_PATH, ...args], {
    cwd: options.cwd || path.resolve(__dirname, '..'),
    env: { ...env, ...(options.env || {}) },
    encoding: 'utf8'
  });
}

test('spawned CLI previews fixes without writing and applies fixes with --apply', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'main.nrqba');
  fs.writeFileSync(file, 'let int bad_var = 1;\n', 'utf8');

  const preview = spawnNca(['fix', 'main.nrqba', '--core-path', MOCK_CORE_PATH, '--format', 'json'], { cwd: dir });
  assert.equal(preview.status, 0);
  assert.equal(preview.stderr, '');
  const previewEnvelope = JSON.parse(preview.stdout);
  assert.equal(previewEnvelope.command, 'fix');
  assert.equal(previewEnvelope.ok, true);
  assert.equal(previewEnvelope.data.mode, 'preview');
  assert.equal(previewEnvelope.data.applied, false);
  assert.match(previewEnvelope.data.diff, /^--- a\/main\.nrqba$/m);
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int bad_var = 1;\n');

  const text = spawnNca(['fix', 'main.nrqba', '--dry-run', '--core-path', MOCK_CORE_PATH, '--no-color'], { cwd: dir });
  assert.equal(text.status, 0);
  assert.equal(text.stderr, '');
  assert.match(text.stdout, /^Mode: preview \(dry run\)$/m);
  assert.match(text.stdout, /^Preview only\. Run with --apply to write changes\.$/m);
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int bad_var = 1;\n');

  const apply = spawnNca(['fix', 'main.nrqba', '--apply', '--core-path', MOCK_CORE_PATH, '--format', 'json'], { cwd: dir });
  assert.equal(apply.status, 0);
  assert.equal(apply.stderr, '');
  const applyEnvelope = JSON.parse(apply.stdout);
  assert.equal(applyEnvelope.data.mode, 'apply');
  assert.equal(applyEnvelope.data.applied, true);
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int good_var = 1;\n');
});

test('spawned CLI resolves the core from the environment for fix', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'main.nrqba');
  fs.writeFileSync(file, 'let old_type value = 2;\n', 'utf8');

  const result = spawnNca(['fix', 'main.nrqba', '--code', 'NDA_TEST_DEPRECATED', '--format', 'json'], {
    cwd: dir,
    env: { NCA_NDA_CORE_PATH: MOCK_CORE_PATH }
  });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const envelope = JSON.parse(result.stdout);
  assert.equal(envelope.ok, true);
  assert.equal(envelope.core.languageVersion, '1.0-mock');
  assert.equal(envelope.data.fixes[0].diagnosticCode, 'NDA_TEST_DEPRECATED');
});

test('spawned CLI maps fix conflicts and IO errors to the contract streams and exit codes', (t) => {
  const dir = tempDir(t);

  const conflict = spawnNca([
    'fix', 'missing.nrqba', '--apply', '--dry-run',
    '--core-path', MOCK_CORE_PATH, '--format', 'json'
  ], { cwd: dir });
  assert.equal(conflict.status, 2);
  assert.equal(conflict.stderr, '');
  const envelope = JSON.parse(conflict.stdout);
  assert.equal(envelope.error.code, 'NCA_CONFLICTING_OPTIONS');

  const missing = spawnNca(['fix', 'missing.nrqba', '--core-path', MOCK_CORE_PATH, '--no-color'], { cwd: dir });
  assert.equal(missing.status, 3);
  assert.equal(missing.stdout, '');
  assert.match(missing.stderr, /Error \[NCA_FILE_NOT_FOUND\]/);
});
