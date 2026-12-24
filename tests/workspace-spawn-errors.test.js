'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const BIN_PATH = path.resolve(__dirname, '..', 'bin', 'nca.js');

function spawnNca(args, options = {}) {
  const env = { ...process.env };
  delete env.NCA_NDA_CORE_PATH;
  return spawnSync(process.execPath, [BIN_PATH, ...args], {
    cwd: options.cwd || path.resolve(__dirname, '..'),
    env,
    encoding: 'utf8'
  });
}

test('spawned CLI reports workspace help and IO errors with stable exit codes', () => {
  const help = spawnNca(['help', 'workspace']);
  assert.equal(help.status, 0);
  assert.equal(help.stderr, '');
  assert.match(help.stdout, /Usage: nca workspace \[path\] \[options\]/);

  const missing = spawnNca(['workspace', path.join(__dirname, 'fixtures', 'no-such-dir')]);
  assert.equal(missing.status, 3);
  assert.equal(missing.stdout, '');
  assert.match(missing.stderr, /Error \[NCA_PATH_NOT_FOUND\]/);
});
