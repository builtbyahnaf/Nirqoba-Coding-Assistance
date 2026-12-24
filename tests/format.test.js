'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { stringifyJson, writeJson } = require('../src/format/json');
const { OUTPUT_SCHEMA_VERSION, buildSuccessEnvelope, buildErrorEnvelope } = require('../src/format/envelope');
const { UsageError } = require('../src/cli/errors');
const { TOOL_VERSION } = require('../src/version');
const {
  summarizeDiagnostics,
  formatDiagnosticCounts,
  formatDiagnostic,
  formatDiagnostics
} = require('../src/format/diagnosticsText');

const SAMPLE_STANZA = {
  code: 'NDA_TEST_BAD_VAR',
  severity: 'error',
  message: "Mock diagnostic for 'bad_var'.",
  explanation: 'Mock rationale.',
  suggestion: "Replace 'bad_var' with 'good_var'.",
  range: {
    start: { line: 1, column: 8, offset: 15 },
    end: { line: 1, column: 15, offset: 22 }
  },
  sourceContext: 'let int bad_var = 1;'
};

test('stringifyJson emits compact and pretty JSON with fixed field order', () => {
  const value = { b: 1, a: 2 };
  assert.equal(stringifyJson(value), '{"b":1,"a":2}\n');
  assert.equal(stringifyJson(value, { pretty: true }), '{\n  "b": 1,\n  "a": 2\n}\n');
  assert.throws(() => stringifyJson(undefined), /not JSON-serializable/);
});

test('writeJson writes to the IO stdout stream', () => {
  const chunks = [];
  writeJson({ writeOut: (text) => chunks.push(text) }, { ok: true });
  assert.deepEqual(chunks, ['{"ok":true}\n']);
});

test('success envelope has a stable key order and schema version', () => {
  const envelope = buildSuccessEnvelope({
    command: 'analyze',
    data: { diagnostics: [] },
    core: { schemaVersion: 1, languageVersion: 'x', packageVersion: 'y' }
  });
  assert.equal(OUTPUT_SCHEMA_VERSION, 1);
  assert.deepEqual(Object.keys(envelope), ['schemaVersion', 'tool', 'command', 'ok', 'exitCode', 'core', 'error', 'data']);
  assert.equal(envelope.ok, true);
  assert.equal(envelope.exitCode, 0);
  assert.equal(envelope.tool.version, TOOL_VERSION);
  assert.equal(envelope.error, null);
});

test('error envelope normalizes expected errors and preserves exit code', () => {
  const envelope = buildErrorEnvelope({
    command: 'analyze',
    error: new UsageError('Missing file argument.', { code: 'NCA_MISSING_ARGUMENT', details: { argument: '<file>' } })
  });
  assert.deepEqual(Object.keys(envelope), ['schemaVersion', 'tool', 'command', 'ok', 'exitCode', 'core', 'error', 'data']);
  assert.equal(envelope.ok, false);
  assert.equal(envelope.exitCode, 2);
  assert.deepEqual(envelope.error, {
    code: 'NCA_MISSING_ARGUMENT',
    kind: 'usage',
    message: 'Missing file argument.',
    details: { argument: '<file>' }
  });
  assert.equal(envelope.data, null);

  const override = buildErrorEnvelope({ error: new Error('boom'), exitCode: 9 });
  assert.equal(override.exitCode, 9);
  assert.equal(override.command, null);
});

test('summarizeDiagnostics and formatDiagnosticCounts handle all severities', () => {
  const counts = summarizeDiagnostics([
    { severity: 'error' },
    { severity: 'warning' },
    { severity: 'warning' },
    { severity: 'information' },
    { severity: 'hint' }
  ]);
  assert.deepEqual(counts, { total: 5, error: 1, warning: 2, information: 1, hint: 1 });
  assert.equal(formatDiagnosticCounts(counts), '1 error, 2 warnings, 1 information, 1 hint');
  assert.equal(formatDiagnosticCounts({ error: 1, warning: 0, information: 0, hint: 0 }), '1 error');
  assert.equal(formatDiagnosticCounts({ error: 0, warning: 0, information: 0, hint: 0 }), '0 diagnostics');
});

test('formatDiagnostic renders 1-based location, snippet, carets, and help text', () => {
  const text = formatDiagnostic(SAMPLE_STANZA, { filePath: 'sample.nrqba', color: false });
  const lines = text.split('\n');
  assert.equal(lines[0], "sample.nrqba:2:9: error NDA_TEST_BAD_VAR: Mock diagnostic for 'bad_var'.");
  assert.equal(lines[1], '  2 | let int bad_var = 1;');
  assert.equal(lines[2], '    |         ^^^^^^^');
  assert.equal(lines[3], "  help: Replace 'bad_var' with 'good_var'.");
  assert.equal(lines[4], '  note: Mock rationale.');
});

test('formatDiagnostic supports color, omitted location paths, and disabled context', () => {
  const colored = formatDiagnostic(SAMPLE_STANZA, { color: true });
  assert.match(colored, /\u001b\[31merror\u001b\[0m/);
  assert.match(colored.split('\n')[0], /^2:9: /);
  const compact = formatDiagnostic(SAMPLE_STANZA, { filePath: 'a.nrqba', showContext: false });
  assert.equal(compact.split('\n').length, 3);
});

test('formatDiagnostics returns empty string for no diagnostics and joins with blank lines', () => {
  assert.equal(formatDiagnostics([]), '');
  assert.equal(formatDiagnostics(null), '');
  const joined = formatDiagnostics([SAMPLE_STANZA, SAMPLE_STANZA], { filePath: 'a.nrqba' });
  assert.equal(joined.split('\n\n').length, 2);
});
