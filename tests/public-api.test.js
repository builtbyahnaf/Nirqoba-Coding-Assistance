'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const api = require('../src/index');
const pkg = require('../package.json');

test('package metadata exposes the nca bin, module entry, exports, and zero dependencies', () => {
  assert.equal(pkg.main, 'src/index.js');
  assert.equal(pkg.bin.nca, 'bin/nca.js');
  assert.equal(pkg.exports['.'], './src/index.js');
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.engines.node, '>=20.0.0');
  assert.equal(fs.existsSync(path.resolve(__dirname, '..', pkg.bin.nca)), true);
  assert.equal(pkg.files.includes('bin'), true);
  assert.equal(pkg.files.includes('src'), true);
});

test('src/index.js exports the public CLI building blocks', () => {
  assert.equal(api.TOOL_NAME, 'nca');
  assert.equal(api.TOOL_VERSION, pkg.version);
  assert.equal(api.OUTPUT_SCHEMA_VERSION, 1);
  assert.equal(api.CORE_ENV_VAR, 'NCA_NDA_CORE_PATH');
  assert.equal(typeof api.runCli, 'function');
  assert.equal(typeof api.createCoreAdapter, 'function');
  assert.equal(typeof api.validateCoreSurface, 'function');
  assert.equal(typeof api.resolveCorePath, 'function');
  assert.equal(typeof api.parseRuleOverrides, 'function');
  assert.equal(typeof api.buildSuccessEnvelope, 'function');
  assert.equal(typeof api.buildErrorEnvelope, 'function');
  assert.equal(typeof api.normalizeError, 'function');
  assert.equal(api.EXIT_CODES.DIAGNOSTICS_FOUND, 1);
  assert.equal(api.UsageError.name, 'UsageError');
  assert.equal(api.IoError.name, 'IoError');
  assert.equal(api.CoreError.name, 'CoreError');
});

test('src/index.js exports rule metadata helpers with stable behavior', () => {
  assert.deepEqual(api.FILTER_SEVERITIES, ['error', 'warning', 'information', 'hint']);
  assert.equal(typeof api.normalizeRuleMetadata, 'function');
  assert.equal(typeof api.listRuleMetadata, 'function');
  assert.equal(typeof api.getRuleMetadata, 'function');
  assert.equal(typeof api.listRuleCategories, 'function');
  assert.equal(typeof api.normalizeSeverityFilter, 'function');
  assert.equal(typeof api.normalizeCategoryFilter, 'function');
  assert.equal(typeof api.validateCategoryFilter, 'function');
  assert.equal(typeof api.filterRuleMetadata, 'function');
  assert.equal(typeof api.createUnknownRuleError, 'function');

  assert.deepEqual(api.normalizeRuleMetadata({ code: 'NDA_X', title: 'Example' }), {
    code: 'NDA_X',
    defaultSeverity: null,
    category: null,
    nirqobaVersion: null,
    title: 'Example',
    description: null,
    rationale: null,
    example: null,
    suggestion: null
  });
  assert.equal(api.normalizeRuleMetadata(null), null);
  assert.equal(api.normalizeSeverityFilter('WARN'), 'warning');
  assert.equal(api.normalizeCategoryFilter(' Convention '), 'convention');
  assert.throws(
    () => api.normalizeSeverityFilter('off'),
    (error) => error.code === 'NCA_INVALID_OPTION_VALUE' && error.exitCode === 2
  );
  const unknown = api.createUnknownRuleError('NDA_NOPE');
  assert.equal(unknown.code, 'NCA_UNKNOWN_RULE');
  assert.equal(unknown.details.code, 'NDA_NOPE');
});

test('bin/nca.js starts with the Node shebang and is CommonJS strict mode', () => {
  const content = fs.readFileSync(path.resolve(__dirname, '..', 'bin', 'nca.js'), 'utf8');
  assert.equal(content.startsWith('#!/usr/bin/env node\n'), true);
  assert.match(content, /'use strict';/);
  assert.match(content, /runCli\(process\.argv\.slice\(2\)/);
});
