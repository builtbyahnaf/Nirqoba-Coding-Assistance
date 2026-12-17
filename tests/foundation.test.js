'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..');

test('package.json defines zero runtime dependencies and Node >= 20', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));

  assert.equal(pkg.name, 'nirqoba-coding-assistance');
  assert.equal(pkg.license, 'MIT');
  assert.equal(pkg.engines && pkg.engines.node, '>=20.0.0');
  assert.equal(pkg.dependencies, undefined);
});

test('required foundation documentation and FOR_AGENTS reference exist', () => {
  const expectedFiles = [
    'README.md',
    'AGENTS.md',
    'CONTRIBUTING.md',
    'CHANGELOG.md',
    'LICENSE',
    '.gitignore',
    'docs/ARCHITECTURE.md',
    'docs/DEVELOPMENT.md',
    'docs/PROJECT_CONTEXT.md',
    'docs/ROADMAP.md',
    'FOR_AGENTS/CODING_AGENTS.md',
    'FOR_AGENTS/DESIGN.md',
    'FOR_AGENTS/SYNTAX_GUIDELINES.md'
  ];

  for (const relPath of expectedFiles) {
    const fullPath = path.join(ROOT_DIR, relPath);
    assert.equal(fs.existsSync(fullPath), true, `Expected file to exist: ${relPath}`);
  }
});

test('NDA shared analysis core can be loaded when NCA_NDA_CORE_PATH is provided', (t) => {
  const ndaCorePath = process.env.NCA_NDA_CORE_PATH;
  if (!ndaCorePath) {
    t.skip('NCA_NDA_CORE_PATH is not set; skipping local NDA core integration check');
    return;
  }

  const ndaCore = require(path.resolve(ndaCorePath));
  assert.equal(ndaCore.SCHEMA_VERSION, 1);
  assert.equal(typeof ndaCore.analyzeFile, 'function');
  assert.equal(typeof ndaCore.createWorkspaceAnalyzer, 'function');

  const result = ndaCore.analyzeFile('int function main() {\n  return 0;\n}\n', {
    filePath: 'sample.nrqba'
  });
  assert.equal(result.schemaVersion, 1);
  assert.equal(result.syntax.declarationCount, 1);
  assert.equal(result.diagnostics.length, 0);
});
