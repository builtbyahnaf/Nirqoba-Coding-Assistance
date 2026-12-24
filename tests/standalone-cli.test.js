'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { createStandaloneBundle } = require('../src/packaging/bundle');
const {
  REPO_ROOT,
  tempDir,
  writeFile,
  cleanEnv
} = require('./helpers/packaging-fixtures');

function makeMockCorePackage(dir) {
  const root = path.join(dir, 'mock-core');
  writeFile(root, 'package.json', `${JSON.stringify({
    name: 'mock-nda',
    version: '0.0.1',
    license: 'MIT'
  }, null, 2)}\n`);
  writeFile(
    root,
    'src/index.js',
    fs.readFileSync(path.join(REPO_ROOT, 'tests', 'fixtures', 'mock-core.js'), 'utf8')
  );
  return root;
}

function runBundledCli(bundleDir, args, options = {}) {
  const entryPath = path.join(bundleDir, 'bin', 'nca.js');
  const result = spawnSync(process.execPath, [entryPath, ...args], {
    cwd: options.cwd || bundleDir,
    env: cleanEnv(options.env || {}),
    encoding: 'utf8',
    windowsHide: true
  });
  return {
    status: result.status,
    stdout: typeof result.stdout === 'string' ? result.stdout : '',
    stderr: typeof result.stderr === 'string' ? result.stderr : ''
  };
}

function parseEnvelope(result) {
  assert.equal(result.stderr, '', `unexpected stderr: ${result.stderr}`);
  return JSON.parse(result.stdout);
}

test('standalone bundle CLI runs doctor and analyze with the vendored core and no path overrides', (t) => {
  const dir = tempDir(t);
  const coreRoot = makeMockCorePackage(dir);
  const bundleOut = path.join(dir, 'standalone');
  const bundle = createStandaloneBundle({ corePath: coreRoot, outDir: bundleOut });
  const workspaceDir = path.join(dir, 'workspace');
  fs.mkdirSync(workspaceDir);

  const doctorRun = runBundledCli(bundleOut, ['doctor', '--format', 'json'], { cwd: workspaceDir });
  assert.equal(doctorRun.status, 0, doctorRun.stderr);
  const doctor = parseEnvelope(doctorRun);
  assert.equal(doctor.ok, true);
  assert.equal(doctor.command, 'doctor');
  assert.equal(doctor.exitCode, 0);
  assert.equal(doctor.core.schemaVersion, 1);
  assert.equal(doctor.core.languageVersion, '1.0-mock');
  assert.equal(doctor.data.healthy, true);
  assert.equal(doctor.data.core.resolved, true);
  assert.equal(doctor.data.core.source, 'bundled');
  assert.equal(
    doctor.data.core.entryPath,
    path.join(bundleOut, 'vendor', 'analysis-core', 'src', 'index.js')
  );
  assert.equal(
    Object.values(doctor.data.core.capabilities).every((value) => value === true),
    true
  );

  const sourcePath = path.join(workspaceDir, 'bad.nrqba');
  fs.writeFileSync(sourcePath, 'bad_var x = 1;\n');
  const analyzeRun = runBundledCli(bundleOut, ['analyze', sourcePath, '--format', 'json'], { cwd: workspaceDir });
  assert.equal(analyzeRun.status, 1, analyzeRun.stderr);
  const analyzed = parseEnvelope(analyzeRun);
  assert.equal(analyzed.command, 'analyze');
  assert.equal(analyzed.ok, false);
  assert.equal(analyzed.exitCode, 1);
  assert.equal(analyzed.error, null);
  assert.equal(analyzed.core.schemaVersion, 1);
  assert.equal(analyzed.core.languageVersion, '1.0-mock');
  assert.equal(analyzed.core.packageVersion, '0.0.1');
  assert.equal(analyzed.data.file.path, sourcePath);
  assert.equal(analyzed.data.failing, true);
  assert.equal(analyzed.data.summary.error, 1);
  assert.equal(analyzed.data.analysis.diagnostics[0].code, 'NDA_TEST_BAD_VAR');
  assert.equal(bundle.version, require('../package.json').version);
});
