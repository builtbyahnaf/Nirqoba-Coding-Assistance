'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const hover = require('../src/commands/hover');
const { createMemoryIO } = require('./helpers/io');

const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-hover-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function runHover(argvOptions, positionals, io, overrides = {}) {
  return hover.execute({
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
    env: overrides.env || {}
  });
}

test('hover emits deterministic JSON hover entries for a one-based position', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'main.nrqba');
  fs.writeFileSync(file, 'let int bad_var = 1;\n');

  const mem = createMemoryIO();
  const result = runHover({ line: '1', column: '9' }, [file], mem.io, { cwd: dir });
  assert.equal(result.exitCode, 0);
  assert.equal(mem.errText(), '');

  const envelope = JSON.parse(mem.outText());
  assert.deepEqual(Object.keys(envelope), [
    'schemaVersion', 'tool', 'command', 'ok', 'exitCode', 'core', 'error', 'data'
  ]);
  assert.equal(envelope.command, 'hover');
  assert.equal(envelope.ok, true);
  assert.equal(envelope.exitCode, 0);
  assert.equal(envelope.error, null);
  assert.equal(envelope.core.languageVersion, '1.0-mock');

  const data = envelope.data;
  assert.deepEqual(Object.keys(data), [
    'file', 'target', 'ruleOverrides', 'position', 'corePosition', 'hoverCount', 'hovers'
  ]);
  assert.equal(data.file.path, file);
  assert.equal(data.file.displayPath, 'main.nrqba');
  assert.equal(data.target, null);
  assert.deepEqual(data.ruleOverrides, {});
  assert.deepEqual(data.position, { line: 1, column: 9 });
  assert.deepEqual(data.corePosition, { line: 0, column: 8 });
  assert.equal(data.hoverCount, 1);
  assert.equal(data.hovers.length, 1);
  assert.equal(data.hovers[0].code, 'NDA_TEST_BAD_VAR');
  assert.match(data.hovers[0].markdown, /Bad variable marker/);
});

test('hover returns an empty list when no diagnostic covers the position', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'main.nrqba');
  fs.writeFileSync(file, 'let int bad_var = 1;\n');

  const mem = createMemoryIO();
  const result = runHover({ line: '1', column: '1' }, [file], mem.io, { cwd: dir });
  assert.equal(result.exitCode, 0);
  const data = JSON.parse(mem.outText()).data;
  assert.equal(data.hoverCount, 0);
  assert.deepEqual(data.hovers, []);
});

test('hover applies rule overrides and forwards target metadata', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'main.nrqba');
  fs.writeFileSync(file, 'let int bad_var = 1;\n');

  const suppressed = createMemoryIO();
  assert.equal(
    runHover(
      { line: '1', column: '9', rule: ['NDA_TEST_BAD_VAR=off'], target: 'windows-x64' },
      [file],
      suppressed.io,
      { cwd: dir }
    ).exitCode,
    0
  );
  const suppressedData = JSON.parse(suppressed.outText()).data;
  assert.deepEqual(suppressedData.ruleOverrides, { NDA_TEST_BAD_VAR: 'off' });
  assert.equal(suppressedData.target, 'windows-x64');
  assert.equal(suppressedData.hoverCount, 0);
});

test('hover renders text output, quiet mode, and pretty JSON deterministically', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'main.nrqba');
  fs.writeFileSync(file, 'let int bad_var = 1;\n');

  const textMem = createMemoryIO();
  runHover({ line: '1', column: '9' }, [file], textMem.io, { cwd: dir, format: 'text' });
  assert.match(textMem.outText(), /^main\.nrqba:1:9\n\n\*\*NDA_TEST_BAD_VAR\*\*/);
  assert.match(textMem.outText(), /Bad variable marker/);

  const emptyMem = createMemoryIO();
  runHover({ line: '1', column: '1' }, [file], emptyMem.io, { cwd: dir, format: 'text' });
  assert.equal(emptyMem.outText(), 'main.nrqba:1:1\nNo hover information at line 1, column 1.\n');

  const quietMem = createMemoryIO();
  runHover({ line: '1', column: '9' }, [file], quietMem.io, {
    cwd: dir,
    format: 'text',
    quiet: true
  });
  assert.equal(quietMem.outText().startsWith('main.nrqba'), false);
  assert.match(quietMem.outText(), /^\*\*NDA_TEST_BAD_VAR\*\*/);

  const quietEmptyMem = createMemoryIO();
  runHover({ line: '1', column: '1' }, [file], quietEmptyMem.io, {
    cwd: dir,
    format: 'text',
    quiet: true
  });
  assert.equal(quietEmptyMem.outText(), '');

  const first = createMemoryIO();
  const second = createMemoryIO();
  runHover({ line: '1', column: '9' }, [file], first.io, { cwd: dir, pretty: true });
  runHover({ line: '1', column: '9' }, [file], second.io, { cwd: dir, pretty: true });
  assert.equal(first.outText(), second.outText());
  assert.match(first.outText(), /\n {2}"schemaVersion": 1,/);
});
