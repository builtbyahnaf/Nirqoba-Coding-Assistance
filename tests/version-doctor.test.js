'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const version = require('../src/commands/version');
const doctor = require('../src/commands/doctor');
const pkg = require('../package.json');
const { TOOL_VERSION, TOOL_DISPLAY_NAME } = require('../src/version');
const { createMemoryIO } = require('./helpers/io');

const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');

function baseGlobal(overrides = {}) {
  return {
    help: false,
    version: false,
    format: 'json',
    pretty: false,
    color: false,
    quiet: false,
    corePath: null,
    ...overrides
  };
}

test('version command emits a JSON envelope with tool and runtime metadata', () => {
  const mem = createMemoryIO();
  const result = version.execute({ global: baseGlobal(), io: mem.io });
  assert.equal(result.exitCode, 0);
  assert.equal(mem.errText(), '');
  const envelope = JSON.parse(mem.outText());
  assert.deepEqual(Object.keys(envelope), [
    'schemaVersion', 'tool', 'command', 'ok', 'exitCode', 'core', 'error', 'data'
  ]);
  assert.equal(envelope.command, 'version');
  assert.equal(envelope.ok, true);
  assert.equal(envelope.exitCode, 0);
  assert.equal(envelope.core, null);
  assert.equal(envelope.error, null);
  assert.equal(envelope.tool.version, pkg.version);
  assert.equal(TOOL_VERSION, pkg.version);
  assert.equal(envelope.data.tool.name, 'nca');
  assert.equal(envelope.data.tool.displayName, TOOL_DISPLAY_NAME);
  assert.equal(envelope.data.tool.version, pkg.version);
  assert.equal(typeof envelope.data.runtime.node, 'string');
  assert.equal(envelope.data.runtime.platform, process.platform);
  assert.equal(envelope.data.runtime.arch, process.arch);
});

test('version command emits text output and pretty JSON', () => {
  const textMem = createMemoryIO();
  version.execute({ global: baseGlobal({ format: 'text' }), io: textMem.io });
  assert.equal(textMem.outText(), `${TOOL_DISPLAY_NAME} ${pkg.version}\n`);
  assert.equal(textMem.errText(), '');

  const prettyMem = createMemoryIO();
  version.execute({ global: baseGlobal({ pretty: true }), io: prettyMem.io });
  assert.match(prettyMem.outText(), /\n {2}"schemaVersion": 1,/);
  assert.equal(version.buildVersionData().tool.version, pkg.version);
});

test('doctor parseNodeMajor handles valid and malformed versions', () => {
  assert.equal(doctor.parseNodeMajor('v20.11.1'), 20);
  assert.equal(doctor.parseNodeMajor('22.3.0'), 22);
  assert.equal(doctor.parseNodeMajor(''), null);
  assert.equal(doctor.parseNodeMajor(null), null);
  assert.equal(doctor.parseNodeMajor('node'), null);
});

test('doctor reports healthy JSON when the mock core resolves via explicit path', () => {
  const mem = createMemoryIO();
  const result = doctor.execute({
    global: baseGlobal({ corePath: MOCK_CORE_PATH }),
    io: mem.io,
    env: {},
    cwd: process.cwd()
  });
  assert.equal(result.exitCode, 0);
  assert.equal(mem.errText(), '');
  const envelope = JSON.parse(mem.outText());
  assert.equal(envelope.command, 'doctor');
  assert.equal(envelope.ok, true);
  assert.equal(envelope.exitCode, 0);
  assert.equal(envelope.error, null);
  assert.deepEqual(envelope.core, {
    schemaVersion: 1,
    languageVersion: '1.0-mock',
    packageVersion: '0.0.1'
  });
  assert.equal(envelope.data.healthy, true);
  assert.equal(envelope.data.tool.version, pkg.version);
  assert.equal(envelope.data.core.resolved, true);
  assert.equal(envelope.data.core.entryPath, MOCK_CORE_PATH);
  assert.equal(envelope.data.core.source, 'option');
  assert.equal(envelope.data.core.error, null);
  const names = envelope.data.checks.map((check) => check.name);
  assert.deepEqual(names, ['node', 'core', 'capabilities']);
  assert.equal(envelope.data.checks.every((check) => check.ok === true), true);
  assert.equal(Object.values(envelope.data.core.capabilities).every(Boolean), true);
});

test('doctor resolves the mock core from NCA_NDA_CORE_PATH', () => {
  const mem = createMemoryIO();
  const result = doctor.execute({
    global: baseGlobal({ format: 'text' }),
    io: mem.io,
    env: { NCA_NDA_CORE_PATH: MOCK_CORE_PATH },
    cwd: process.cwd()
  });
  assert.equal(result.exitCode, 0);
  const text = mem.outText();
  assert.match(text, /^NCA doctor: healthy/);
  assert.match(text, /core: ok - Resolved via env: schemaVersion 1, languageVersion 1\.0-mock\./);
  assert.match(text, new RegExp(`core entry: ${MOCK_CORE_PATH.replace(/\\/g, '\\\\')}`));
  assert.match(text, /core source: env/);
  assert.match(text, /capabilities: singleFileAnalysis, workspaceAnalysis/);
});

test('doctor reports unhealthy JSON when the core cannot be resolved', () => {
  const missing = path.join(process.cwd(), 'does-not-exist-core.js');
  const mem = createMemoryIO();
  const result = doctor.execute({
    global: baseGlobal(),
    io: mem.io,
    env: { NCA_NDA_CORE_PATH: missing },
    cwd: process.cwd()
  });
  assert.equal(result.exitCode, 4);
  assert.equal(mem.errText(), '');
  const envelope = JSON.parse(mem.outText());
  assert.equal(envelope.ok, false);
  assert.equal(envelope.exitCode, 4);
  assert.equal(envelope.error, null);
  assert.equal(envelope.core, null);
  assert.equal(envelope.data.healthy, false);
  assert.equal(envelope.data.core.resolved, false);
  assert.equal(envelope.data.core.error.code, 'NCA_CORE_NOT_FOUND');
  assert.equal(envelope.data.core.error.kind, 'core');
  assert.deepEqual(envelope.data.checks.map((check) => check.name), ['node', 'core']);
  assert.equal(envelope.data.checks[1].ok, false);
});

test('doctor reports unhealthy text with the setup hint', () => {
  const missing = path.join(process.cwd(), 'does-not-exist-core.js');
  const mem = createMemoryIO();
  const result = doctor.execute({
    global: baseGlobal({ format: 'text' }),
    io: mem.io,
    env: { NCA_NDA_CORE_PATH: missing },
    cwd: process.cwd()
  });
  assert.equal(result.exitCode, 4);
  const text = mem.outText();
  assert.match(text, /^NCA doctor: unhealthy/);
  assert.match(text, /core: FAILED - NCA_CORE_NOT_FOUND:/);
  assert.match(text, /hint: Update NCA_NDA_CORE_PATH/);
});
