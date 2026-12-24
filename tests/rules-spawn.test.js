'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const BIN_PATH = path.resolve(__dirname, '..', 'bin', 'nca.js');
const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');

function spawnNca(args, options = {}) {
  const env = { ...process.env };
  delete env.NCA_NDA_CORE_PATH;
  return spawnSync(process.execPath, [BIN_PATH, ...args], {
    cwd: options.cwd || path.resolve(__dirname, '..'),
    env: { ...env, ...(options.env || {}) },
    encoding: 'utf8'
  });
}

test('spawned CLI lists and shows rules with the mock core', () => {
  const list = spawnNca(['rules', 'list', '--core-path', MOCK_CORE_PATH, '--format', 'json']);
  assert.equal(list.status, 0);
  assert.equal(list.stderr, '');
  const envelope = JSON.parse(list.stdout);
  assert.equal(envelope.command, 'rules');
  assert.equal(envelope.ok, true);
  assert.equal(envelope.data.totalRules, 11);
  assert.equal(envelope.data.rules.length, 11);

  const text = spawnNca(['rules', 'list', '--category', 'syntax', '--core-path', MOCK_CORE_PATH, '--no-color']);
  assert.equal(text.status, 0);
  assert.equal(text.stderr, '');
  assert.match(text.stdout, /^Rules: 11 total, 1 shown \(category: syntax\)\n/);
  assert.match(text.stdout, /NDA_TEST_BAD_VAR/);

  const show = spawnNca(['rules', 'show', 'NDA_TEST_BAD_VAR', '--core-path', MOCK_CORE_PATH, '--no-color']);
  assert.equal(show.status, 0);
  assert.equal(show.stderr, '');
  assert.match(show.stdout, /^NDA_TEST_BAD_VAR\n/);
  assert.match(show.stdout, /Title: Bad variable marker/);
});

test('spawned CLI maps rules usage errors to the contract streams and exit codes', () => {
  const missing = spawnNca(['rules', '--no-color']);
  assert.equal(missing.status, 2);
  assert.equal(missing.stdout, '');
  assert.match(missing.stderr, /Error \[NCA_MISSING_SUBCOMMAND\]/);

  const unknown = spawnNca(['rules', 'show', 'NDA_NOPE', '--format', 'json', '--core-path', MOCK_CORE_PATH]);
  assert.equal(unknown.status, 2);
  assert.equal(unknown.stderr, '');
  const envelope = JSON.parse(unknown.stdout);
  assert.equal(envelope.error.code, 'NCA_UNKNOWN_RULE');
  assert.equal(envelope.data, null);
});
