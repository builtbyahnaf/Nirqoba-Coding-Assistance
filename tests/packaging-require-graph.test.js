'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  extractRequireSpecifiers,
  classifySpecifier,
  resolveRelativeModule,
  collectRequireGraph
} = require('../src/packaging/requireGraph');
const { PackagingError } = require('../src/packaging/errors');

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

test('collectRequireGraph walks relative JavaScript and JSON dependencies deterministically', (t) => {
  const dir = tempDir(t);
  const src = path.join(dir, 'src');
  const lib = path.join(dir, 'lib');
  fs.mkdirSync(path.join(src, 'core'), { recursive: true });
  fs.mkdirSync(lib, { recursive: true });
  const entry = path.join(src, 'index.js');
  const core = path.join(src, 'core', 'analysis.js');
  const helper = path.join(lib, 'helper.js');
  const data = path.join(lib, 'data.json');
  fs.writeFileSync(entry, "const a = require('./core/analysis');\nconst fs = require('node:fs');\nmodule.exports = { a };\n");
  fs.writeFileSync(core, "const b = require('../../lib/helper');\nconst data = require('../../lib/data.json');\nmodule.exports = { b, data };\n");
  fs.writeFileSync(helper, "const again = require('./data.json');\nmodule.exports = again;\n");
  fs.writeFileSync(data, '{"ok":true}\n');

  const graph = collectRequireGraph(entry, { rootDir: dir });
  assert.equal(graph.entryPath, entry);
  assert.deepEqual(graph.files, [entry, core, data, helper].sort((left, right) => {
    const a = left.replace(/\\/g, '/');
    const b = right.replace(/\\/g, '/');
    return a < b ? -1 : a > b ? 1 : 0;
  }));
  assert.equal(graph.edges.length, 4);
  assert.deepEqual(
    graph.edges.map((edge) => edge.specifier).sort(),
    ['../../lib/data.json', '../../lib/helper', './core/analysis', './data.json']
  );
  assert.equal(graph.files.includes(entry), true);
  assert.equal(graph.files.filter((file) => file === helper).length, 1);
});

test('collectRequireGraph rejects external, missing, outside-root, and missing-entry cases', (t) => {
  const dir = tempDir(t);
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  const entry = path.join(dir, 'src', 'index.js');

  fs.writeFileSync(entry, "require('vscode');\n");
  assert.throws(
    () => collectRequireGraph(entry, { rootDir: dir }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_UNSUPPORTED_DEPENDENCY'
      && error.details.specifier === 'vscode'
  );

  fs.writeFileSync(entry, "require('./missing');\n");
  assert.throws(
    () => collectRequireGraph(entry, { rootDir: dir }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_DEPENDENCY_NOT_FOUND'
      && error.details.specifier === './missing'
  );

  const outside = path.join(dir, 'outside.js');
  fs.writeFileSync(outside, 'module.exports = 1;\n');
  const nestedRoot = path.join(dir, 'src');
  fs.writeFileSync(entry, "require('../outside');\n");
  assert.throws(
    () => collectRequireGraph(entry, { rootDir: nestedRoot }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_DEPENDENCY_OUTSIDE_ROOT'
      && error.details.specifier === '../outside'
  );

  assert.throws(
    () => collectRequireGraph(path.join(dir, 'missing.js'), { rootDir: dir }),
    (error) => error instanceof PackagingError && error.code === 'NCA_PACKAGE_ENTRY_NOT_FOUND'
  );
  assert.throws(
    () => collectRequireGraph(''),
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
