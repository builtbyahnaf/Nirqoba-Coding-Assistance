'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const pkg = require('../package.json');

const BIN_PATH = path.resolve(__dirname, '..', 'bin', 'nca.js');
const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-spawn-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function cleanEnv(extra = {}) {
  const env = { ...process.env };
  delete env.NCA_NDA_CORE_PATH;
  return { ...env, ...extra };
}

function spawnNca(args, options = {}) {
  const result = spawnSync(process.execPath, [BIN_PATH, ...args], {
    cwd: options.cwd || process.cwd(),
    env: cleanEnv(options.env || {}),
    encoding: 'utf8'
  });
  return result;
}

test('spawned CLI prints version text and JSON', () => {
  const text = spawnNca(['--version']);
  assert.equal(text.status, 0);
  assert.equal(text.stderr, '');
  assert.match(text.stdout, new RegExp(pkg.version.replace(/\./g, '\\.')));
  assert.match(text.stdout, /NCA \(Nirqoba Coding Assistance\)/);

  const json = spawnNca(['version', '--format', 'json']);
  assert.equal(json.status, 0);
  assert.equal(json.stderr, '');
  const envelope = JSON.parse(json.stdout);
  assert.equal(envelope.command, 'version');
  assert.equal(envelope.ok, true);
  assert.equal(envelope.data.tool.version, pkg.version);
});

test('spawned CLI prints help and reports missing or unknown commands', () => {
  const help = spawnNca(['help', 'analyze']);
  assert.equal(help.status, 0);
  assert.equal(help.stderr, '');
  assert.match(help.stdout, /Usage: nca analyze <file> \[options\]/);

  const missing = spawnNca([]);
  assert.equal(missing.status, 2);
  assert.equal(missing.stdout, '');
  assert.match(missing.stderr, /NCA_MISSING_COMMAND/);

  const unknown = spawnNca(['bogus', '--format', 'json']);
  assert.equal(unknown.status, 2);
  assert.equal(unknown.stderr, '');
  const envelope = JSON.parse(unknown.stdout);
  assert.equal(envelope.error.code, 'NCA_UNKNOWN_COMMAND');
});

test('spawned CLI analyzes files with the mock core and maps exit codes', (t) => {
  const dir = tempDir(t);
  const failingFile = path.join(dir, 'bad.nrqba');
  fs.writeFileSync(failingFile, 'int function main() {\n  let int bad_var = 1;\n  return 0;\n}\n');
  const cleanFile = path.join(dir, 'clean.nrqba');
  fs.writeFileSync(cleanFile, 'int function main() { return 0; }\n');

  const failing = spawnNca(['analyze', failingFile, '--core-path', MOCK_CORE_PATH, '--format', 'json'], { cwd: dir });
  assert.equal(failing.status, 1);
  assert.equal(failing.stderr, '');
  const failingEnvelope = JSON.parse(failing.stdout);
  assert.equal(failingEnvelope.ok, false);
  assert.equal(failingEnvelope.exitCode, 1);
  assert.equal(failingEnvelope.error, null);
  assert.equal(failingEnvelope.data.analysis.diagnostics[0].code, 'NDA_TEST_BAD_VAR');

  const suppressed = spawnNca([
    'analyze', failingFile,
    '--core-path', MOCK_CORE_PATH,
    '--rule', 'NDA_TEST_BAD_VAR=off',
    '--format', 'json'
  ], { cwd: dir });
  assert.equal(suppressed.status, 0);
  assert.equal(JSON.parse(suppressed.stdout).ok, true);

  const clean = spawnNca(['analyze', cleanFile, '--core-path', MOCK_CORE_PATH, '--format', 'json'], { cwd: dir });
  assert.equal(clean.status, 0);
  assert.equal(JSON.parse(clean.stdout).data.summary.total, 0);

  const missing = spawnNca(['analyze', path.join(dir, 'missing.nrqba')], { cwd: dir });
  assert.equal(missing.status, 3);
  assert.equal(missing.stdout, '');
  assert.match(missing.stderr, /NCA_FILE_NOT_FOUND/);
});

test('spawned CLI resolves the core from the environment and runs doctor', (t) => {
  const dir = tempDir(t);
  const doctor = spawnNca(['doctor', '--format', 'json'], {
    cwd: dir,
    env: { NCA_NDA_CORE_PATH: MOCK_CORE_PATH }
  });
  assert.equal(doctor.status, 0);
  assert.equal(doctor.stderr, '');
  const envelope = JSON.parse(doctor.stdout);
  assert.equal(envelope.data.healthy, true);
  assert.equal(envelope.data.core.source, 'env');
  assert.equal(envelope.data.checks.every((check) => check.ok), true);

  const unhealthy = spawnNca(['doctor', '--format', 'json'], {
    cwd: dir,
    env: { NCA_NDA_CORE_PATH: path.join(dir, 'missing-core.js') }
  });
  assert.equal(unhealthy.status, 4);
  const failed = JSON.parse(unhealthy.stdout);
  assert.equal(failed.ok, false);
  assert.equal(failed.data.healthy, false);
  assert.equal(failed.data.core.error.code, 'NCA_CORE_NOT_FOUND');
});

test('spawned CLI reports a missing core for analyze with exit code 4', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'clean.nrqba');
  fs.writeFileSync(file, 'int function main() { return 0; }\n');
  const result = spawnNca(['analyze', file, '--format', 'json'], { cwd: dir });
  assert.equal(result.status, 4);
  assert.equal(result.stderr, '');
  const envelope = JSON.parse(result.stdout);
  assert.equal(envelope.ok, false);
  assert.equal(envelope.error.code, 'NCA_CORE_NOT_FOUND');
  assert.equal(envelope.error.kind, 'core');
});
