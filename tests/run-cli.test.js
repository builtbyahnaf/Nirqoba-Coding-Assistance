'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { runCli, buildRootHelpText, formatErrorText } = require('../src/cli/run');
const { createMemoryIO } = require('./helpers/io');
const { normalizeError, UsageError } = require('../src/cli/errors');
const pkg = require('../package.json');

const MOCK_CORE_PATH = path.join(__dirname, 'fixtures', 'mock-core.js');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-run-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function run(argv, options = {}) {
  const mem = createMemoryIO();
  const result = runCli(argv, {
    io: mem.io,
    env: {},
    cwd: options.cwd || process.cwd()
  });
  return { result, mem };
}

test('root help renders commands and exit codes', () => {
  const text = buildRootHelpText();
  assert.match(text, /NCA \(Nirqoba Coding Assistance\)/);
  assert.match(text, /analyze/);
  assert.match(text, /doctor/);
  assert.match(text, /version/);
  assert.match(text, /Exit codes:/);
  assert.match(text, /Run 'nca help <command>'/);
});

test('formatErrorText includes hint, tried candidates, and usage guidance', () => {
  const usage = formatErrorText(normalizeError(new UsageError('Bad input.', {
    code: 'NCA_TEST_USAGE',
    details: { hint: 'Try this.', tried: [{ source: 'env', target: 'x.js' }] }
  })), 'analyze');
  assert.match(usage, /Error \[NCA_TEST_USAGE\]: Bad input\./);
  assert.match(usage, /Hint: Try this\./);
  assert.match(usage, /Tried: env:x\.js/);
  assert.match(usage, /Run 'nca help analyze' for usage\./);

  const plain = formatErrorText(normalizeError(new Error('boom')), null);
  assert.match(plain, /Error \[NCA_INTERNAL_ERROR\]: boom/);
  assert.equal(plain.includes('Run '), false);
});

test('missing command emits usage error to stderr in text mode', () => {
  const { result, mem } = run([]);
  assert.equal(result.exitCode, 2);
  assert.equal(mem.outText(), '');
  assert.match(mem.errText(), /Error \[NCA_MISSING_COMMAND\]: Missing command\./);
  assert.match(mem.errText(), /Run 'nca help' for usage\./);
});

test('missing command in JSON mode emits an error envelope on stdout', () => {
  const { result, mem } = run(['--format', 'json']);
  assert.equal(result.exitCode, 2);
  assert.equal(mem.errText(), '');
  const envelope = JSON.parse(mem.outText());
  assert.equal(envelope.ok, false);
  assert.equal(envelope.exitCode, 2);
  assert.equal(envelope.command, null);
  assert.equal(envelope.data, null);
  assert.equal(envelope.error.code, 'NCA_MISSING_COMMAND');
  assert.equal(envelope.error.kind, 'usage');
});

test('root --help, -h, and the help command print root help', () => {
  for (const argv of [['--help'], ['-h'], ['help']]) {
    const { result, mem } = run(argv);
    assert.equal(result.exitCode, 0, `argv ${argv.join(' ')}`);
    assert.equal(mem.errText(), '');
    assert.match(mem.outText(), /Usage: nca <command> \[options\]/);
  }
});

test('help <command> renders command-specific help', () => {
  const analyzeHelp = run(['help', 'analyze']);
  assert.equal(analyzeHelp.result.exitCode, 0);
  assert.match(analyzeHelp.mem.outText(), /Usage: nca analyze <file> \[options\]/);
  assert.match(analyzeHelp.mem.outText(), /--fail-on/);
  assert.match(analyzeHelp.mem.outText(), /--core-path/);
  assert.match(analyzeHelp.mem.outText(), /Examples:/);

  const versionHelp = run(['help', 'version']);
  assert.match(versionHelp.mem.outText(), /Usage: nca version \[options\]/);

  const unknown = run(['help', 'bogus']);
  assert.equal(unknown.result.exitCode, 2);
  assert.equal(unknown.mem.outText(), '');
  assert.match(unknown.mem.errText(), /NCA_UNKNOWN_COMMAND/);

  const unknownJson = run(['help', 'bogus', '--format', 'json']);
  assert.equal(unknownJson.result.exitCode, 2);
  assert.equal(unknownJson.mem.errText(), '');
  const envelope = JSON.parse(unknownJson.mem.outText());
  assert.equal(envelope.error.code, 'NCA_UNKNOWN_COMMAND');
  assert.deepEqual(envelope.error.details.available, ['analyze', 'workspace', 'rules', 'fix', 'doctor', 'version']);
});

test('--help and --version work after a command name and before validation', () => {
  const analyzeHelp = run(['analyze', '--help']);
  assert.equal(analyzeHelp.result.exitCode, 0);
  assert.match(analyzeHelp.mem.outText(), /Usage: nca analyze <file>/);

  const analyzeVersion = run(['analyze', '--version', '--format', 'json']);
  assert.equal(analyzeVersion.result.exitCode, 0);
  const envelope = JSON.parse(analyzeVersion.mem.outText());
  assert.equal(envelope.command, 'version');
  assert.equal(envelope.data.tool.version, pkg.version);
});

test('root --version and -V print version text or JSON', () => {
  const text = run(['--version']);
  assert.equal(text.result.exitCode, 0);
  assert.match(text.mem.outText(), new RegExp(pkg.version.replace(/\./g, '\\.')));
  assert.match(text.mem.outText(), /^NCA \(Nirqoba Coding Assistance\) /);

  const short = run(['-V', '--format', 'json', '--pretty']);
  assert.equal(short.result.exitCode, 0);
  const envelope = JSON.parse(short.mem.outText());
  assert.equal(envelope.command, 'version');
  assert.equal(envelope.ok, true);
  assert.match(short.mem.outText(), /\n {2}"schemaVersion": 1,/);

  const extra = run(['--version', 'extra', '--format', 'json']);
  assert.equal(extra.result.exitCode, 2);
  const errEnvelope = JSON.parse(extra.mem.outText());
  assert.equal(errEnvelope.command, 'version');
  assert.equal(errEnvelope.error.code, 'NCA_UNEXPECTED_ARGUMENT');
});

test('version command runs directly', () => {
  const { result, mem } = run(['version']);
  assert.equal(result.exitCode, 0);
  assert.equal(mem.errText(), '');
  const envelope = JSON.parse(run(['version', '--format', 'json']).mem.outText());
  assert.equal(result.exitCode, 0);
  const text = run(['version', '--format', 'text']);
  assert.match(text.mem.outText(), /^NCA \(Nirqoba Coding Assistance\) /);
  assert.equal(envelope.command, 'version');
});

test('unknown command fails with usage error on stderr or JSON envelope on stdout', () => {
  const text = run(['nope']);
  assert.equal(text.result.exitCode, 2);
  assert.equal(text.mem.outText(), '');
  assert.match(text.mem.errText(), /Error \[NCA_UNKNOWN_COMMAND\]: Unknown command 'nope'\./);

  const json = run(['nope', '--format', 'json']);
  assert.equal(json.result.exitCode, 2);
  assert.equal(json.mem.errText(), '');
  const envelope = JSON.parse(json.mem.outText());
  assert.equal(envelope.error.code, 'NCA_UNKNOWN_COMMAND');
  assert.equal(envelope.error.details.command, 'nope');
});

test('unknown and invalid options fail before execution', () => {
  const unknown = run(['version', '--bogus', '--format', 'json']);
  assert.equal(unknown.result.exitCode, 2);
  assert.equal(unknown.mem.errText(), '');
  const envelope = JSON.parse(unknown.mem.outText());
  assert.equal(envelope.error.code, 'NCA_UNKNOWN_OPTION');
  assert.equal(envelope.error.details.option, '--bogus');

  const badFormat = run(['version', '--format', 'xml']);
  assert.equal(badFormat.result.exitCode, 2);
  assert.equal(badFormat.mem.outText(), '');
  assert.match(badFormat.mem.errText(), /NCA_INVALID_OPTION_VALUE/);

  const missingValue = run(['version', '--format']);
  assert.equal(missingValue.result.exitCode, 2);
  assert.match(missingValue.mem.errText(), /NCA_MISSING_OPTION_VALUE/);
});

test('analyze runs end-to-end through the router with the mock core', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'bad.nrqba');
  fs.writeFileSync(file, 'int function main() {\n  let int bad_var = 1;\n  return 0;\n}\n');

  const failing = run(['analyze', file, '--core-path', MOCK_CORE_PATH, '--format', 'json'], { cwd: dir });
  assert.equal(failing.result.exitCode, 1);
  assert.equal(failing.mem.errText(), '');
  const envelope = JSON.parse(failing.mem.outText());
  assert.equal(envelope.ok, false);
  assert.equal(envelope.exitCode, 1);
  assert.equal(envelope.command, 'analyze');
  assert.equal(envelope.error, null);
  assert.equal(envelope.data.analysis.diagnostics.length, 1);

  const text = run(['analyze', file, '--core-path', MOCK_CORE_PATH, '--no-color'], { cwd: dir });
  assert.equal(text.result.exitCode, 1);
  assert.match(text.mem.outText(), /bad\.nrqba/);
  assert.match(text.mem.outText(), /NDA_TEST_BAD_VAR/);
  assert.equal(text.mem.errText(), '');
});

test('analyze reports IO and core failures through the error contract', (t) => {
  const dir = tempDir(t);
  const missingFile = path.join(dir, 'missing.nrqba');

  const ioText = run(['analyze', missingFile], { cwd: dir });
  assert.equal(ioText.result.exitCode, 3);
  assert.equal(ioText.mem.outText(), '');
  assert.match(ioText.mem.errText(), /Error \[NCA_FILE_NOT_FOUND\]: File not found:/);

  const ioJson = run(['analyze', missingFile, '--format', 'json'], { cwd: dir });
  assert.equal(ioJson.result.exitCode, 3);
  assert.equal(ioJson.mem.errText(), '');
  const ioEnvelope = JSON.parse(ioJson.mem.outText());
  assert.equal(ioEnvelope.command, 'analyze');
  assert.equal(ioEnvelope.error.code, 'NCA_FILE_NOT_FOUND');
  assert.equal(ioEnvelope.error.kind, 'io');
  assert.equal(ioEnvelope.exitCode, 3);

  const file = path.join(dir, 'clean.nrqba');
  fs.writeFileSync(file, 'int function main() { return 0; }\n');
  const coreText = run(['analyze', file, '--core-path', path.join(dir, 'missing-core.js')], { cwd: dir });
  assert.equal(coreText.result.exitCode, 4);
  assert.match(coreText.mem.errText(), /Error \[NCA_CORE_NOT_FOUND\]/);
  assert.match(coreText.mem.errText(), /Hint: Pass --core-path/);
  assert.match(coreText.mem.errText(), /Tried: option:/);

  const coreJson = run(['analyze', file, '--core-path', path.join(dir, 'missing-core.js'), '--format', 'json'], { cwd: dir });
  assert.equal(coreJson.result.exitCode, 4);
  const coreEnvelope = JSON.parse(coreJson.mem.outText());
  assert.equal(coreEnvelope.error.code, 'NCA_CORE_NOT_FOUND');
  assert.equal(coreEnvelope.error.kind, 'core');
  assert.equal(coreEnvelope.core, null);
});

test('analyze passes core-path through global options after the positional', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'clean.nrqba');
  fs.writeFileSync(file, 'int function main() { return 0; }\n');
  const { result, mem } = run(['analyze', file, '--format', 'json', '--core-path', MOCK_CORE_PATH], { cwd: dir });
  assert.equal(result.exitCode, 0);
  const envelope = JSON.parse(mem.outText());
  assert.equal(envelope.ok, true);
  assert.equal(envelope.core.languageVersion, '1.0-mock');
});

test('doctor runs through the router and respects the JSON format', () => {
  const { result, mem } = run(['doctor', '--core-path', MOCK_CORE_PATH, '--format', 'json']);
  assert.equal(result.exitCode, 0);
  const envelope = JSON.parse(mem.outText());
  assert.equal(envelope.command, 'doctor');
  assert.equal(envelope.data.healthy, true);

  const failing = run(['doctor', '--core-path', path.join(__dirname, 'fixtures', 'missing-core.js'), '--format', 'json']);
  assert.equal(failing.result.exitCode, 4);
  const failedEnvelope = JSON.parse(failing.mem.outText());
  assert.equal(failedEnvelope.data.healthy, false);
});
