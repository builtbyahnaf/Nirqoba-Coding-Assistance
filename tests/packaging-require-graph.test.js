'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  extractRequireSpecifiers,
  classifySpecifier,
  resolveRelativeModule
} = require('../src/packaging/requireGraph');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-require-graph-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('extractRequireSpecifiers finds literal requires in source order without duplicates', () => {
  const source = [
    "'use strict';",
    "const core = require('./core/analysisCore');",
    "const workspace = require(\"./workspace\");",
    "const again = require('./core/analysisCore');",
    "const spaced = require (  './spaced'  );",
    "const builtIn = require('node:fs');"
  ].join('\n');
  assert.deepEqual(extractRequireSpecifiers(source), [
    './core/analysisCore',
    './workspace',
    './spaced',
    'node:fs'
  ]);
});

test('extractRequireSpecifiers ignores comments, strings, regex literals, and computed requires', () => {
  const source = [
    '#!/usr/bin/env node',
    "// require('./line-comment')",
    "/* require('./block-comment') */",
    "const text = \"require('./in-a-string')\";",
    "const single = 'require(\"./in-single\")';",
    "const template = `require('./in-template')`;",
    'const pattern = /[\'"]/g;',
    "const afterRegex = require('./after-regex');",
    'const dynamic = require(target);',
    'const member = object.require(\'./member-call\');',
    "const real = require('./real');"
  ].join('\n');
  assert.deepEqual(extractRequireSpecifiers(source), ['./after-regex', './real']);
});

test('extractRequireSpecifiers keeps builtin literals and returns empty for clean files', () => {
  assert.deepEqual(extractRequireSpecifiers("'use strict';\nconst fs = require('fs');\n"), ['fs']);
  assert.deepEqual(extractRequireSpecifiers("'use strict';\nconst value = 1;\n"), []);
  assert.throws(
    () => extractRequireSpecifiers(null),
    (error) => error instanceof TypeError
  );
});

test('classifySpecifier distinguishes relative, builtin, and external specifiers', () => {
  assert.equal(classifySpecifier('./core'), 'relative');
  assert.equal(classifySpecifier('../workspace'), 'relative');
  assert.equal(classifySpecifier('node:fs'), 'builtin');
  assert.equal(classifySpecifier('fs'), 'builtin');
  assert.equal(classifySpecifier('path'), 'builtin');
  assert.equal(classifySpecifier('vscode'), 'external');
  assert.equal(classifySpecifier('@scope/package'), 'external');
  assert.throws(
    () => classifySpecifier(''),
    (error) => error instanceof TypeError
  );
});

test('resolveRelativeModule resolves exact files, extensions, and directory indexes', (t) => {
  const dir = tempDir(t);
  fs.mkdirSync(path.join(dir, 'src', 'folder'), { recursive: true });
  const exact = path.join(dir, 'src', 'exact.js');
  const json = path.join(dir, 'src', 'data.json');
  const index = path.join(dir, 'src', 'folder', 'index.js');
  fs.writeFileSync(exact, 'module.exports = 1;\n');
  fs.writeFileSync(json, '{}\n');
  fs.writeFileSync(index, 'module.exports = 2;\n');

  const fromFile = path.join(dir, 'src', 'main.js');
  assert.equal(resolveRelativeModule(fromFile, './exact.js'), exact);
  assert.equal(resolveRelativeModule(fromFile, './exact'), exact);
  assert.equal(resolveRelativeModule(fromFile, './data'), json);
  assert.equal(resolveRelativeModule(fromFile, './folder'), index);
  assert.equal(resolveRelativeModule(fromFile, './missing'), null);
  assert.throws(
    () => resolveRelativeModule('', './x'),
    (error) => error instanceof TypeError
  );
});
