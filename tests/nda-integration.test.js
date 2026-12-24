'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { runCli } = require('../src/cli/run');
const { createMemoryIO } = require('./helpers/io');

const NDA_CORE_PATH = process.env.NCA_NDA_CORE_PATH;
const WORKSPACE_FIXTURE = path.join(__dirname, 'fixtures', 'workspace');
const HAS_REAL_CORE = typeof NDA_CORE_PATH === 'string'
  && NDA_CORE_PATH.length > 0
  && fs.existsSync(NDA_CORE_PATH);

const skipReason = HAS_REAL_CORE
  ? false
  : 'NCA_NDA_CORE_PATH is not set to a readable NDA core entry point; skipping real-core integration tests';

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-real-core-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function runWithEnv(argv, cwd) {
  const mem = createMemoryIO();
  const result = runCli(argv, {
    io: mem.io,
    env: { ...process.env, NCA_NDA_CORE_PATH: NDA_CORE_PATH },
    cwd
  });
  return { result, mem };
}

test('doctor validates the real NDA shared analysis core from NCA_NDA_CORE_PATH', { skip: skipReason }, () => {
  const core = require(path.resolve(NDA_CORE_PATH));
  const { result, mem } = runWithEnv(['doctor', '--format', 'json'], process.cwd());
  assert.equal(result.exitCode, 0, mem.outText() + mem.errText());
  assert.equal(mem.errText(), '');
  const envelope = JSON.parse(mem.outText());
  assert.equal(envelope.ok, true);
  assert.equal(envelope.data.healthy, true);
  assert.equal(envelope.data.core.source, 'env');
  assert.deepEqual(envelope.core, {
    schemaVersion: core.SCHEMA_VERSION,
    languageVersion: core.LANGUAGE_VERSION,
    packageVersion: core.PACKAGE_VERSION
  });
  assert.equal(Number.isInteger(core.SCHEMA_VERSION), true);
  assert.equal(core.SCHEMA_VERSION, 1);
  assert.equal(typeof core.LANGUAGE_VERSION, 'string');
  assert.equal(envelope.data.checks.every((check) => check.ok), true);
});

test('analyze runs against the real NDA shared analysis core', { skip: skipReason }, (t) => {
  const core = require(path.resolve(NDA_CORE_PATH));
  const dir = tempDir(t);
  const file = path.join(dir, 'main.nrqba');
  fs.writeFileSync(file, 'int function main() {\n  return 0;\n}\n');

  const json = runWithEnv(['analyze', file, '--format', 'json'], dir);
  assert.notEqual(json.result.exitCode, undefined);
  assert.equal([0, 1].includes(json.result.exitCode), true, json.mem.outText() + json.mem.errText());
  assert.equal(json.mem.errText(), '');
  const envelope = JSON.parse(json.mem.outText());
  assert.equal(envelope.command, 'analyze');
  assert.equal(envelope.error, null);
  assert.equal(envelope.exitCode, json.result.exitCode);
  assert.equal(envelope.ok, json.result.exitCode === 0);
  assert.equal(envelope.core.languageVersion, core.LANGUAGE_VERSION);
  assert.equal(envelope.core.schemaVersion, core.SCHEMA_VERSION);
  assert.equal(envelope.data.file.path, file);
  assert.equal(Array.isArray(envelope.data.analysis.diagnostics), true);
  assert.equal(envelope.data.analysis.languageVersion, core.LANGUAGE_VERSION);
  assert.equal(envelope.data.failing, json.result.exitCode === 1);
  assert.equal(envelope.data.summary.total, envelope.data.analysis.diagnostics.length);

  const never = runWithEnv(['analyze', file, '--fail-on', 'never', '--format', 'json'], dir);
  assert.equal(never.result.exitCode, 0);
  const neverEnvelope = JSON.parse(never.mem.outText());
  assert.equal(neverEnvelope.ok, true);
  assert.equal(neverEnvelope.data.failOn, 'never');
});

test('workspace analyzes the fixture against the real NDA shared analysis core', { skip: skipReason }, () => {
  const core = require(path.resolve(NDA_CORE_PATH));
  const { result, mem } = runWithEnv(['workspace', WORKSPACE_FIXTURE, '--format', 'json'], process.cwd());
  assert.equal(result.exitCode, 1, mem.outText() + mem.errText());
  assert.equal(mem.errText(), '');
  const envelope = JSON.parse(mem.outText());
  assert.equal(envelope.command, 'workspace');
  assert.equal(envelope.ok, false);
  assert.equal(envelope.exitCode, 1);
  assert.equal(envelope.error, null);
  assert.equal(envelope.core.languageVersion, core.LANGUAGE_VERSION);
  assert.equal(envelope.core.schemaVersion, core.SCHEMA_VERSION);

  const data = envelope.data;
  assert.equal(data.root, WORKSPACE_FIXTURE);
  assert.equal(data.displayRoot, 'tests/fixtures/workspace');
  assert.equal(data.projectRootFound, true);
  assert.equal(data.manifest.found, true);
  assert.equal(data.manifest.valid, true);
  assert.equal(data.manifest.path, 'Nirqoba.toml');
  assert.equal(data.manifest.package.name, 'fixture_workspace');
  assert.equal(data.summary.fileCount, 6);
  assert.equal(data.summary.moduleCount, 6);
  assert.equal(data.summary.diagnostics.error, 4);
  assert.equal(data.files.length, 6);
  assert.deepEqual(data.graph.edges, [
    { from: 'src/cycle_a.nrqba', to: 'src/cycle_b.nrqba' },
    { from: 'src/cycle_b.nrqba', to: 'src/cycle_a.nrqba' },
    { from: 'src/main.nrqba', to: 'src/math.nrqba' },
    { from: 'src/main.nrqba', to: 'src/util.nrqba' }
  ]);
  assert.deepEqual(data.visibility.diagnostics.map((diag) => diag.code), [
    'NDA_WS_PRIVATE_ACCESS',
    'NDA_WS_UNRESOLVED_IMPORT_MEMBER'
  ]);
  assert.equal(data.files.some((file) => file.diagnostics.some((diag) => diag.code === 'NDA_WS_CYCLIC_IMPORT')), true);
  assert.equal(data.files.some((file) => file.diagnostics.some((diag) => diag.code === 'NDA_WS_MISSING_MODULE')), true);
});

test('workspace applies rule overrides and fail-on thresholds on the real core', { skip: skipReason }, () => {
  const { result, mem } = runWithEnv([
    'workspace', WORKSPACE_FIXTURE,
    '--rule', 'NDA_WS_CYCLIC_IMPORT=off',
    '--rule', 'NDA_WS_UNRESOLVED_IMPORT_MEMBER=off',
    '--rule', 'NDA_WS_MISSING_MODULE=off',
    '--rule', 'NDA_WS_PRIVATE_ACCESS=warning',
    '--fail-on', 'warning',
    '--format', 'json'
  ], process.cwd());
  assert.equal(result.exitCode, 1, mem.outText() + mem.errText());
  assert.equal(mem.errText(), '');
  const envelope = JSON.parse(mem.outText());
  assert.equal(envelope.ok, false);
  assert.equal(envelope.exitCode, 1);
  assert.equal(envelope.data.failing, true);
  assert.equal(envelope.data.failOn, 'warning');
  assert.equal(envelope.data.summary.diagnostics.error, 0);
  assert.equal(envelope.data.summary.diagnostics.warning, 1);
  assert.deepEqual(envelope.data.ruleOverrides, {
    NDA_WS_CYCLIC_IMPORT: 'off',
    NDA_WS_MISSING_MODULE: 'off',
    NDA_WS_PRIVATE_ACCESS: 'warning',
    NDA_WS_UNRESOLVED_IMPORT_MEMBER: 'off'
  });
  assert.equal(envelope.data.visibility.diagnostics.length, 1);
  assert.equal(envelope.data.visibility.diagnostics[0].code, 'NDA_WS_PRIVATE_ACCESS');
  assert.equal(envelope.data.visibility.diagnostics[0].severity, 'warning');
});

test('workspace discovers the project root from a file on the real core', { skip: skipReason }, () => {
  const mainFile = path.join(WORKSPACE_FIXTURE, 'src', 'main.nrqba');
  const { result, mem } = runWithEnv(['workspace', mainFile, '--fail-on', 'never', '--format', 'json'], process.cwd());
  assert.equal(result.exitCode, 0, mem.outText() + mem.errText());
  assert.equal(mem.errText(), '');
  const envelope = JSON.parse(mem.outText());
  assert.equal(envelope.ok, true);
  assert.equal(envelope.data.projectRootFound, true);
  assert.equal(envelope.data.root, WORKSPACE_FIXTURE);
  assert.equal(envelope.data.manifest.found, true);
  assert.equal(envelope.data.files.length, 6);
  assert.equal(envelope.data.failing, false);
});

test('rules list reports the real NDA core rule registry metadata', { skip: skipReason }, () => {
  const core = require(path.resolve(NDA_CORE_PATH));
  const registry = core.RULE_REGISTRY;
  const expectedCodes = Object.keys(registry).sort();
  const expectedCategories = Array.from(new Set(
    Object.values(registry)
      .map((rule) => rule.category)
      .filter((category) => typeof category === 'string' && category.length > 0)
      .map((category) => category.toLowerCase())
  )).sort();

  const { result, mem } = runWithEnv(['rules', 'list', '--format', 'json'], process.cwd());
  assert.equal(result.exitCode, 0, mem.outText() + mem.errText());
  assert.equal(mem.errText(), '');
  const envelope = JSON.parse(mem.outText());
  assert.equal(envelope.command, 'rules');
  assert.equal(envelope.ok, true);
  assert.equal(envelope.error, null);
  assert.equal(envelope.core.languageVersion, core.LANGUAGE_VERSION);
  assert.equal(envelope.core.schemaVersion, core.SCHEMA_VERSION);

  const data = envelope.data;
  assert.deepEqual(Object.keys(data), ['subcommand', 'filters', 'totalRules', 'count', 'categories', 'rules']);
  assert.equal(data.subcommand, 'list');
  assert.deepEqual(data.filters, { category: null, severity: null });
  assert.equal(data.totalRules, expectedCodes.length);
  assert.equal(data.totalRules > 0, true);
  assert.equal(data.count, expectedCodes.length);
  assert.deepEqual(data.categories, expectedCategories);
  assert.deepEqual(data.rules.map((rule) => rule.code), expectedCodes);

  for (const rule of data.rules) {
    const source = registry[rule.code];
    assert.deepEqual(Object.keys(rule), [
      'code', 'defaultSeverity', 'category', 'nirqobaVersion',
      'title', 'description', 'rationale', 'example', 'suggestion'
    ]);
    for (const field of Object.keys(rule)) {
      const expected = typeof source[field] === 'string' ? source[field] : null;
      assert.equal(rule[field], expected, `${rule.code}.${field}`);
    }
  }
});

test('rules show and filters read real NDA core metadata including null optional fields', { skip: skipReason }, () => {
  const core = require(path.resolve(NDA_CORE_PATH));
  const alias = core.getRuleMetadata('NDA_CONV_DEPRECATED_TYPE_ALIAS');
  const emptyFile = core.getRuleMetadata('NDA_DIAG_EMPTY_FILE');
  assert.equal(Boolean(alias), true);
  assert.equal(Boolean(emptyFile), true);
  assert.equal(typeof emptyFile.example, 'undefined');

  const showAlias = runWithEnv(['rules', 'show', 'NDA_CONV_DEPRECATED_TYPE_ALIAS', '--format', 'json'], process.cwd());
  assert.equal(showAlias.result.exitCode, 0, showAlias.mem.outText() + showAlias.mem.errText());
  assert.equal(showAlias.mem.errText(), '');
  const aliasEnvelope = JSON.parse(showAlias.mem.outText());
  assert.equal(aliasEnvelope.command, 'rules');
  assert.equal(aliasEnvelope.data.subcommand, 'show');
  assert.equal(aliasEnvelope.data.rule.code, 'NDA_CONV_DEPRECATED_TYPE_ALIAS');
  assert.equal(aliasEnvelope.data.rule.defaultSeverity, alias.defaultSeverity);
  assert.equal(aliasEnvelope.data.rule.category, alias.category);
  assert.equal(aliasEnvelope.data.rule.title, alias.title);

  const showEmpty = runWithEnv(['rules', 'show', 'NDA_DIAG_EMPTY_FILE', '--format', 'json'], process.cwd());
  assert.equal(showEmpty.result.exitCode, 0, showEmpty.mem.outText() + showEmpty.mem.errText());
  const emptyEnvelope = JSON.parse(showEmpty.mem.outText());
  assert.equal(emptyEnvelope.data.rule.code, 'NDA_DIAG_EMPTY_FILE');
  assert.equal(emptyEnvelope.data.rule.example, null);
  assert.equal(emptyEnvelope.data.rule.rationale, emptyFile.rationale);

  const filtered = runWithEnv([
    'rules', 'list',
    '--category', 'convention',
    '--severity', 'warn',
    '--format', 'json'
  ], process.cwd());
  assert.equal(filtered.result.exitCode, 0, filtered.mem.outText() + filtered.mem.errText());
  const filteredEnvelope = JSON.parse(filtered.mem.outText());
  const expectedCodes = Object.values(core.RULE_REGISTRY)
    .filter((rule) => String(rule.category || '').toLowerCase() === 'convention' && rule.defaultSeverity === 'warning')
    .map((rule) => rule.code)
    .sort();
  assert.deepEqual(filteredEnvelope.data.filters, { category: 'convention', severity: 'warning' });
  assert.deepEqual(filteredEnvelope.data.rules.map((rule) => rule.code), expectedCodes);
  assert.equal(filteredEnvelope.data.totalRules, Object.keys(core.RULE_REGISTRY).length);
  assert.equal(filteredEnvelope.data.count, expectedCodes.length);

  const unknown = runWithEnv(['rules', 'show', 'NDA_WS_NOT_A_REAL_RULE', '--format', 'json'], process.cwd());
  assert.equal(unknown.result.exitCode, 2);
  assert.equal(unknown.mem.errText(), '');
  const unknownEnvelope = JSON.parse(unknown.mem.outText());
  assert.equal(unknownEnvelope.ok, false);
  assert.equal(unknownEnvelope.error.code, 'NCA_UNKNOWN_RULE');
  assert.equal(unknownEnvelope.error.kind, 'usage');
  assert.equal(unknownEnvelope.data, null);
});

test('fix previews safe fixes on the real NDA core without writing', { skip: skipReason }, (t) => {
  const core = require(path.resolve(NDA_CORE_PATH));
  const dir = tempDir(t);
  const file = path.join(dir, 'main.nrqba');
  const source = 'let i32 x = 1;\n';
  fs.writeFileSync(file, source, 'utf8');

  const preview = runWithEnv(['fix', 'main.nrqba', '--format', 'json'], dir);
  assert.equal(preview.result.exitCode, 0, preview.mem.outText() + preview.mem.errText());
  assert.equal(preview.mem.errText(), '');
  const envelope = JSON.parse(preview.mem.outText());
  assert.equal(envelope.command, 'fix');
  assert.equal(envelope.ok, true);
  assert.equal(envelope.error, null);
  assert.equal(envelope.core.languageVersion, core.LANGUAGE_VERSION);
  assert.equal(envelope.core.schemaVersion, core.SCHEMA_VERSION);

  const data = envelope.data;
  assert.deepEqual(data.file, { path: file, displayPath: 'main.nrqba' });
  assert.equal(data.target, null);
  assert.deepEqual(data.ruleOverrides, {});
  assert.equal(data.mode, 'preview');
  assert.equal(data.dryRun, false);
  assert.deepEqual(data.codeFilters, []);
  assert.deepEqual(data.summary, { total: 1, error: 0, warning: 1, information: 0, hint: 0 });
  assert.equal(data.selectedDiagnosticCount, 1);
  assert.equal(data.fixableDiagnosticCount, 1);
  assert.deepEqual(data.fixes, [{
    diagnosticCode: 'NDA_CONV_DEPRECATED_TYPE_ALIAS',
    severity: 'warning',
    message: "Deprecated numeric type alias 'i32'; use canonical 'int32' instead.",
    title: "Replace 'i32' with 'int32'",
    kind: 'quickfix',
    isPreferred: true,
    safe: true,
    editCount: 1
  }]);
  assert.equal(data.plan.available, true);
  assert.equal(data.plan.title, "Replace 'i32' with 'int32'");
  assert.equal(data.plan.kind, 'quickfix');
  assert.equal(data.plan.fixCount, 1);
  assert.deepEqual(data.plan.edits, [{
    range: {
      start: { line: 0, column: 4, offset: 4 },
      end: { line: 0, column: 7, offset: 7 }
    },
    newText: 'int32'
  }]);
  assert.equal(data.diff, [
    '--- a/main.nrqba',
    '+++ b/main.nrqba',
    '@@ -1 +1 @@',
    '-let i32 x = 1;',
    '+let int32 x = 1;',
    ''
  ].join('\n'));
  assert.equal(data.changed, true);
  assert.equal(data.applied, false);
  assert.equal(fs.readFileSync(file, 'utf8'), source);

  const dryRun = runWithEnv(['fix', 'main.nrqba', '--dry-run', '--format', 'json'], dir);
  assert.equal(dryRun.result.exitCode, 0, dryRun.mem.outText() + dryRun.mem.errText());
  const dryRunData = JSON.parse(dryRun.mem.outText()).data;
  assert.equal(dryRunData.mode, 'preview');
  assert.equal(dryRunData.dryRun, true);
  assert.equal(dryRunData.applied, false);
  assert.equal(dryRunData.diff, data.diff);
  assert.equal(fs.readFileSync(file, 'utf8'), source);
});

test('fix filters previews with real NDA core --code and --rule options', { skip: skipReason }, (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'main.nrqba');
  const source = 'let i32 x = 1;\nlet register int y = 2;\n';
  fs.writeFileSync(file, source, 'utf8');

  const filtered = runWithEnv([
    'fix', 'main.nrqba',
    '--code', 'NDA_CONV_REGISTER_ORDER',
    '--format', 'json'
  ], dir);
  assert.equal(filtered.result.exitCode, 0, filtered.mem.outText() + filtered.mem.errText());
  const filteredData = JSON.parse(filtered.mem.outText()).data;
  assert.deepEqual(filteredData.codeFilters, ['NDA_CONV_REGISTER_ORDER']);
  assert.deepEqual(filteredData.summary, { total: 1, error: 1, warning: 0, information: 0, hint: 0 });
  assert.equal(filteredData.selectedDiagnosticCount, 1);
  assert.equal(filteredData.fixableDiagnosticCount, 1);
  assert.equal(filteredData.fixes[0].diagnosticCode, 'NDA_CONV_REGISTER_ORDER');
  assert.equal(filteredData.fixes[0].title, "Move 'register' before 'let'");
  assert.equal(filteredData.plan.title, "Move 'register' before 'let'");
  assert.deepEqual(filteredData.plan.edits, [{
    range: {
      start: { line: 1, column: 0, offset: 15 },
      end: { line: 1, column: 12, offset: 27 }
    },
    newText: 'register let'
  }]);
  assert.equal(filteredData.diff, [
    '--- a/main.nrqba',
    '+++ b/main.nrqba',
    '@@ -1,2 +1,2 @@',
    ' let i32 x = 1;',
    '-let register int y = 2;',
    '+register let int y = 2;',
    ''
  ].join('\n'));
  assert.equal(fs.readFileSync(file, 'utf8'), source);

  const overridden = runWithEnv([
    'fix', 'main.nrqba',
    '--rule', 'NDA_WS_CYCLIC_IMPORT=off',
    '--rule', 'NDA_CONV_DEPRECATED_TYPE_ALIAS=off',
    '--format', 'json'
  ], dir);
  assert.equal(overridden.result.exitCode, 0, overridden.mem.outText() + overridden.mem.errText());
  const overriddenData = JSON.parse(overridden.mem.outText()).data;
  assert.deepEqual(overriddenData.ruleOverrides, {
    NDA_CONV_DEPRECATED_TYPE_ALIAS: 'off',
    NDA_WS_CYCLIC_IMPORT: 'off'
  });
  assert.equal(overriddenData.summary.warning, 0);
  assert.equal(overriddenData.summary.error, 3);
  assert.equal(overriddenData.selectedDiagnosticCount, 3);
  assert.equal(overriddenData.fixableDiagnosticCount, 1);
  assert.deepEqual(overriddenData.fixes.map((fix) => fix.diagnosticCode), ['NDA_CONV_REGISTER_ORDER']);
  assert.equal(overriddenData.diff, filteredData.diff);
  assert.equal(fs.readFileSync(file, 'utf8'), source);
});

test('fix --apply writes real NDA core fixes and re-analyzes clean', { skip: skipReason }, (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'main.nrqba');
  fs.writeFileSync(file, 'let i32 x = 1;\n', 'utf8');

  const apply = runWithEnv(['fix', 'main.nrqba', '--apply', '--format', 'json'], dir);
  assert.equal(apply.result.exitCode, 0, apply.mem.outText() + apply.mem.errText());
  assert.equal(apply.mem.errText(), '');
  const envelope = JSON.parse(apply.mem.outText());
  assert.equal(envelope.command, 'fix');
  assert.equal(envelope.ok, true);
  assert.equal(envelope.error, null);
  assert.equal(envelope.data.mode, 'apply');
  assert.equal(envelope.data.changed, true);
  assert.equal(envelope.data.applied, true);
  assert.equal(envelope.data.diff, [
    '--- a/main.nrqba',
    '+++ b/main.nrqba',
    '@@ -1 +1 @@',
    '-let i32 x = 1;',
    '+let int32 x = 1;',
    ''
  ].join('\n'));
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int32 x = 1;\n');

  const analyzed = runWithEnv(['analyze', 'main.nrqba', '--format', 'json'], dir);
  assert.equal(analyzed.result.exitCode, 0, analyzed.mem.outText() + analyzed.mem.errText());
  const analyzedData = JSON.parse(analyzed.mem.outText()).data;
  assert.equal(analyzedData.failing, false);
  assert.equal(analyzedData.summary.total, 0);

  const repeat = runWithEnv(['fix', 'main.nrqba', '--apply', '--format', 'json'], dir);
  assert.equal(repeat.result.exitCode, 0, repeat.mem.outText() + repeat.mem.errText());
  const repeatData = JSON.parse(repeat.mem.outText()).data;
  assert.equal(repeatData.mode, 'apply');
  assert.equal(repeatData.changed, false);
  assert.equal(repeatData.applied, false);
  assert.equal(repeatData.diff, '');
  assert.equal(repeatData.fixableDiagnosticCount, 0);
  assert.deepEqual(repeatData.plan, {
    available: false,
    title: null,
    kind: null,
    fixCount: 0,
    edits: []
  });
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int32 x = 1;\n');
});

test('fix plans and applies the real NDA core Fix-All action for multiple aliases', { skip: skipReason }, (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'main.nrqba');
  const source = 'let i32 a = 1;\nlet i64 b = 2;\n';
  fs.writeFileSync(file, source, 'utf8');

  const preview = runWithEnv(['fix', 'main.nrqba', '--format', 'json'], dir);
  assert.equal(preview.result.exitCode, 0, preview.mem.outText() + preview.mem.errText());
  const previewData = JSON.parse(preview.mem.outText()).data;
  assert.equal(previewData.summary.total, 2);
  assert.equal(previewData.summary.warning, 2);
  assert.equal(previewData.selectedDiagnosticCount, 2);
  assert.equal(previewData.fixableDiagnosticCount, 2);
  assert.deepEqual(previewData.fixes.map((fix) => fix.title), [
    "Replace 'i32' with 'int32'",
    "Replace 'i64' with 'int64'"
  ]);
  assert.equal(previewData.plan.available, true);
  assert.equal(previewData.plan.title, 'Fix all safe Nirqoba issues (2)');
  assert.equal(previewData.plan.kind, 'source.fixAll');
  assert.equal(previewData.plan.fixCount, 2);
  assert.deepEqual(previewData.plan.edits, [
    {
      range: {
        start: { line: 0, column: 4, offset: 4 },
        end: { line: 0, column: 7, offset: 7 }
      },
      newText: 'int32'
    },
    {
      range: {
        start: { line: 1, column: 4, offset: 19 },
        end: { line: 1, column: 7, offset: 22 }
      },
      newText: 'int64'
    }
  ]);
  assert.equal(previewData.diff, [
    '--- a/main.nrqba',
    '+++ b/main.nrqba',
    '@@ -1,2 +1,2 @@',
    '-let i32 a = 1;',
    '-let i64 b = 2;',
    '+let int32 a = 1;',
    '+let int64 b = 2;',
    ''
  ].join('\n'));
  assert.equal(previewData.applied, false);
  assert.equal(fs.readFileSync(file, 'utf8'), source);

  const apply = runWithEnv(['fix', 'main.nrqba', '--apply', '--format', 'json'], dir);
  assert.equal(apply.result.exitCode, 0, apply.mem.outText() + apply.mem.errText());
  const applyData = JSON.parse(apply.mem.outText()).data;
  assert.equal(applyData.applied, true);
  assert.equal(applyData.diff, previewData.diff);
  assert.equal(fs.readFileSync(file, 'utf8'), 'let int32 a = 1;\nlet int64 b = 2;\n');

  const analyzed = runWithEnv(['analyze', 'main.nrqba', '--format', 'json'], dir);
  assert.equal(analyzed.result.exitCode, 0, analyzed.mem.outText() + analyzed.mem.errText());
  assert.equal(JSON.parse(analyzed.mem.outText()).data.summary.total, 0);
});

test('fix applies the real NDA core register-order fix alongside unfixable diagnostics', { skip: skipReason }, (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'main.nrqba');
  const source = 'let register int x = 1;\n';
  fs.writeFileSync(file, source, 'utf8');

  const preview = runWithEnv(['fix', 'main.nrqba', '--format', 'json'], dir);
  assert.equal(preview.result.exitCode, 0, preview.mem.outText() + preview.mem.errText());
  const previewData = JSON.parse(preview.mem.outText()).data;
  assert.deepEqual(previewData.summary, { total: 3, error: 3, warning: 0, information: 0, hint: 0 });
  assert.equal(previewData.selectedDiagnosticCount, 3);
  assert.equal(previewData.fixableDiagnosticCount, 1);
  assert.deepEqual(previewData.fixes, [{
    diagnosticCode: 'NDA_CONV_REGISTER_ORDER',
    severity: 'error',
    message: "'register' must precede 'let' (write 'register let ...', not 'let register').",
    title: "Move 'register' before 'let'",
    kind: 'quickfix',
    isPreferred: true,
    safe: true,
    editCount: 1
  }]);
  assert.equal(previewData.plan.available, true);
  assert.equal(previewData.plan.title, "Move 'register' before 'let'");
  assert.equal(previewData.plan.kind, 'quickfix');
  assert.equal(previewData.plan.fixCount, 1);
  assert.deepEqual(previewData.plan.edits, [{
    range: {
      start: { line: 0, column: 0, offset: 0 },
      end: { line: 0, column: 12, offset: 12 }
    },
    newText: 'register let'
  }]);
  assert.equal(previewData.diff, [
    '--- a/main.nrqba',
    '+++ b/main.nrqba',
    '@@ -1 +1 @@',
    '-let register int x = 1;',
    '+register let int x = 1;',
    ''
  ].join('\n'));
  assert.equal(previewData.changed, true);
  assert.equal(previewData.applied, false);
  assert.equal(fs.readFileSync(file, 'utf8'), source);

  const apply = runWithEnv(['fix', 'main.nrqba', '--apply', '--format', 'json'], dir);
  assert.equal(apply.result.exitCode, 0, apply.mem.outText() + apply.mem.errText());
  const applyData = JSON.parse(apply.mem.outText()).data;
  assert.equal(applyData.applied, true);
  assert.equal(fs.readFileSync(file, 'utf8'), 'register let int x = 1;\n');

  const analyzed = runWithEnv(['analyze', 'main.nrqba', '--format', 'json'], dir);
  assert.equal(analyzed.result.exitCode, 0, analyzed.mem.outText() + analyzed.mem.errText());
  assert.equal(JSON.parse(analyzed.mem.outText()).data.summary.total, 0);
});
