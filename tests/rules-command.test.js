'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const rules = require('../src/commands/rules');
const { createMemoryIO } = require('./helpers/io');

const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');

function runRules(argvOptions, positionals, io, overrides = {}) {
  return rules.execute({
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

test('rules list emits deterministic JSON metadata with fixed field order', () => {
  const mem = createMemoryIO();
  const result = runRules({}, ['list'], mem.io);
  assert.equal(result.exitCode, 0);
  assert.equal(mem.errText(), '');

  const envelope = JSON.parse(mem.outText());
  assert.deepEqual(Object.keys(envelope), [
    'schemaVersion', 'tool', 'command', 'ok', 'exitCode', 'core', 'error', 'data'
  ]);
  assert.equal(envelope.command, 'rules');
  assert.equal(envelope.ok, true);
  assert.equal(envelope.exitCode, 0);
  assert.equal(envelope.error, null);
  assert.deepEqual(envelope.core, {
    schemaVersion: 1,
    languageVersion: '1.0-mock',
    packageVersion: '0.0.1'
  });

  const data = envelope.data;
  assert.deepEqual(Object.keys(data), [
    'subcommand', 'filters', 'totalRules', 'count', 'categories', 'rules'
  ]);
  assert.equal(data.subcommand, 'list');
  assert.deepEqual(data.filters, { category: null, severity: null });
  assert.equal(data.totalRules, 11);
  assert.equal(data.count, 11);
  assert.deepEqual(data.categories, ['convention', 'memory', 'syntax', 'workspace']);
  assert.deepEqual(
    data.rules.map((rule) => rule.code),
    [
      'NDA_TEST_BAD_VAR',
      'NDA_TEST_DEPRECATED',
      'NDA_TEST_NULL',
      'NDA_TEST_UNFIXABLE',
      'NDA_WS_CYCLIC_IMPORT',
      'NDA_WS_DUPLICATE_MODULE',
      'NDA_WS_INVALID_MANIFEST',
      'NDA_WS_MISSING_ENTRY_POINT',
      'NDA_WS_MISSING_MODULE',
      'NDA_WS_PRIVATE_ACCESS',
      'NDA_WS_UNRESOLVED_IMPORT_MEMBER'
    ]
  );
  assert.deepEqual(Object.keys(data.rules[0]), [
    'code', 'defaultSeverity', 'category', 'nirqobaVersion', 'title',
    'description', 'rationale', 'example', 'suggestion'
  ]);
  assert.equal(data.rules[0].title, 'Bad variable marker');
  assert.equal(data.rules[2].example, '@Nullable var ptr void raw = nullptr;');
  assert.equal(data.rules[3].example, null);
});

test('rules list filters by normalized category and severity values', () => {
  const mem = createMemoryIO();
  runRules({ category: '  Convention ', severity: 'WARN' }, ['list'], mem.io);
  const data = JSON.parse(mem.outText()).data;
  assert.deepEqual(data.filters, { category: 'convention', severity: 'warning' });
  assert.equal(data.totalRules, 11);
  assert.equal(data.count, 1);
  assert.equal(data.rules[0].code, 'NDA_TEST_DEPRECATED');

  const errorMem = createMemoryIO();
  runRules({ severity: 'info' }, ['list'], errorMem.io);
  const errorData = JSON.parse(errorMem.outText()).data;
  assert.deepEqual(errorData.filters, { category: null, severity: 'information' });
  assert.equal(errorData.count, 1);
  assert.equal(errorData.rules[0].code, 'NDA_TEST_UNFIXABLE');

  const emptyMem = createMemoryIO();
  runRules({ category: 'memory', severity: 'hint' }, ['list'], emptyMem.io);
  const emptyData = JSON.parse(emptyMem.outText()).data;
  assert.equal(emptyData.count, 0);
  assert.deepEqual(emptyData.rules, []);
});

test('rules show emits normalized metadata for a known code', () => {
  const mem = createMemoryIO();
  const result = runRules({}, ['show', 'NDA_TEST_BAD_VAR'], mem.io);
  assert.equal(result.exitCode, 0);
  assert.equal(mem.errText(), '');
  const envelope = JSON.parse(mem.outText());
  assert.equal(envelope.command, 'rules');
  assert.equal(envelope.ok, true);
  assert.deepEqual(Object.keys(envelope.data), ['subcommand', 'rule']);
  assert.equal(envelope.data.subcommand, 'show');
  assert.deepEqual(envelope.data.rule, {
    code: 'NDA_TEST_BAD_VAR',
    defaultSeverity: 'error',
    category: 'syntax',
    nirqobaVersion: '1.0-mock',
    title: 'Bad variable marker',
    description: "The identifier 'bad_var' is rejected by the mock core.",
    rationale: 'Mock rule used to exercise error diagnostics and quick fixes.',
    example: 'let int good_var = 1;',
    suggestion: "Replace 'bad_var' with 'good_var'."
  });
});

test('rules list and show render human-readable text and quiet modes', () => {
  const listMem = createMemoryIO();
  runRules({ category: 'convention' }, ['list'], listMem.io, { format: 'text' });
  assert.match(listMem.outText(), /^Rules: 11 total, 2 shown \(category: convention\)\n/);
  assert.match(listMem.outText(), /NDA_TEST_DEPRECATED/);
  assert.match(listMem.outText(), /Deprecated type marker/);

  const quietMem = createMemoryIO();
  runRules({}, ['list'], quietMem.io, { format: 'text', quiet: true });
  assert.equal(quietMem.outText().includes('Rules:'), false);
  assert.match(quietMem.outText(), /^ {2}NDA_TEST_BAD_VAR/);

  const showMem = createMemoryIO();
  runRules({}, ['show', 'NDA_TEST_NULL'], showMem.io, { format: 'text' });
  assert.match(showMem.outText(), /^NDA_TEST_NULL\n/);
  assert.match(showMem.outText(), /Default severity: error/);
  assert.match(showMem.outText(), /Category: memory/);
  assert.match(showMem.outText(), /Title: Missing @Nullable marker/);
  assert.match(showMem.outText(), /Example:\n {2}@Nullable var ptr void raw = nullptr;/);

  const showQuietMem = createMemoryIO();
  runRules({}, ['show', 'NDA_TEST_NULL'], showQuietMem.io, { format: 'text', quiet: true });
  assert.equal(showQuietMem.outText().startsWith('NDA_TEST_NULL\n'), false);
  assert.match(showQuietMem.outText(), /Title: Missing @Nullable marker/);
});

test('rules JSON output is byte-identical across repeated runs and pretty prints', () => {
  const first = createMemoryIO();
  const second = createMemoryIO();
  runRules({ category: 'workspace' }, ['list'], first.io);
  runRules({ category: 'workspace' }, ['list'], second.io);
  assert.equal(first.outText(), second.outText());

  const pretty = createMemoryIO();
  runRules({}, ['show', 'NDA_TEST_BAD_VAR'], pretty.io, { pretty: true });
  assert.match(pretty.outText(), /\n {2}"schemaVersion": 1,/);
});
