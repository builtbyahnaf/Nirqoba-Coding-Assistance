'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { runCli } = require('../src/cli/run');
const { createMemoryIO } = require('./helpers/io');

const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');

function run(argv) {
  const mem = createMemoryIO();
  const result = runCli(argv, { io: mem.io, env: {}, cwd: process.cwd() });
  return { result, mem };
}

test('rules routes list and show through the CLI with JSON output', () => {
  const list = run(['rules', 'list', '--core-path', MOCK_CORE_PATH, '--format', 'json']);
  assert.equal(list.result.exitCode, 0);
  assert.equal(list.mem.errText(), '');
  const listEnvelope = JSON.parse(list.mem.outText());
  assert.equal(listEnvelope.command, 'rules');
  assert.equal(listEnvelope.ok, true);
  assert.equal(listEnvelope.data.subcommand, 'list');
  assert.equal(listEnvelope.data.count, 11);

  const show = run(['rules', 'show', 'NDA_TEST_NULL', '--core-path', MOCK_CORE_PATH, '--format', 'json']);
  assert.equal(show.result.exitCode, 0);
  const showEnvelope = JSON.parse(show.mem.outText());
  assert.equal(showEnvelope.command, 'rules');
  assert.equal(showEnvelope.data.subcommand, 'show');
  assert.equal(showEnvelope.data.rule.code, 'NDA_TEST_NULL');
});

test('rules maps usage errors to JSON envelopes on stdout and text errors on stderr', () => {
  const missingJson = run(['rules', '--format', 'json', '--core-path', MOCK_CORE_PATH]);
  assert.equal(missingJson.result.exitCode, 2);
  assert.equal(missingJson.mem.errText(), '');
  const missingEnvelope = JSON.parse(missingJson.mem.outText());
  assert.equal(missingEnvelope.command, 'rules');
  assert.equal(missingEnvelope.error.code, 'NCA_MISSING_SUBCOMMAND');
  assert.equal(missingEnvelope.error.kind, 'usage');

  const unknownJson = run(['rules', 'show', 'NDA_NOPE', '--format', 'json', '--core-path', MOCK_CORE_PATH]);
  assert.equal(unknownJson.result.exitCode, 2);
  assert.equal(unknownJson.mem.errText(), '');
  assert.equal(JSON.parse(unknownJson.mem.outText()).error.code, 'NCA_UNKNOWN_RULE');

  const badFilter = run(['rules', 'list', '--severity', 'fatal', '--format', 'json', '--core-path', MOCK_CORE_PATH]);
  assert.equal(badFilter.result.exitCode, 2);
  assert.equal(JSON.parse(badFilter.mem.outText()).error.code, 'NCA_INVALID_OPTION_VALUE');

  const unknownSubcommand = run(['rules', 'bogus', '--no-color']);
  assert.equal(unknownSubcommand.result.exitCode, 2);
  assert.equal(unknownSubcommand.mem.outText(), '');
  assert.match(unknownSubcommand.mem.errText(), /Error \[NCA_UNKNOWN_SUBCOMMAND\]/);
  assert.match(unknownSubcommand.mem.errText(), /Run 'nca help rules' for usage\./);
});

test('rules text output and command help work through the router', () => {
  const text = run(['rules', 'list', '--category', 'memory', '--core-path', MOCK_CORE_PATH, '--no-color']);
  assert.equal(text.result.exitCode, 0);
  assert.equal(text.mem.errText(), '');
  assert.match(text.mem.outText(), /^Rules: 11 total, 1 shown \(category: memory\)\n/);
  assert.match(text.mem.outText(), /NDA_TEST_NULL/);

  const help = run(['help', 'rules']);
  assert.equal(help.result.exitCode, 0);
  assert.equal(help.mem.errText(), '');
  assert.match(help.mem.outText(), /Usage: nca rules <list\|show> \[options\]/);
  assert.match(help.mem.outText(), /--category/);
  assert.match(help.mem.outText(), /--severity/);
});
