'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { toPosixPath, toDisplayPath, compareText, comparePaths } = require('../src/workspace/paths');

test('path helpers normalize separators and compare deterministically', () => {
  assert.equal(toPosixPath(`a${path.sep}b${path.sep}c.nrqba`), 'a/b/c.nrqba');
  assert.equal(compareText('a', 'b'), -1);
  assert.equal(compareText('b', 'a'), 1);
  assert.equal(compareText('a', 'a'), 0);
  assert.equal(comparePaths('B.nrqba', 'a.nrqba'), 1);
  assert.equal(comparePaths('A.nrqba', 'a.nrqba') < 0 || comparePaths('A.nrqba', 'a.nrqba') > 0, true);

  const root = path.resolve('/tmp/nca-root');
  assert.equal(toDisplayPath(path.join(root, 'src', 'main.nrqba'), root), 'src/main.nrqba');
  assert.equal(toDisplayPath(root, root), '.');
  const outside = toDisplayPath(path.resolve('/tmp/other/file.nrqba'), root);
  assert.equal(outside.includes('\\'), false);
  assert.equal(outside, toPosixPath(path.resolve('/tmp/other/file.nrqba')));
});

test('display paths use forward slashes for nested Windows-style paths', () => {
  const root = path.resolve('workspace-root');
  const nested = toDisplayPath(path.join(root, 'src', 'modules', 'math.nrqba'), root);
  assert.equal(nested, 'src/modules/math.nrqba');
  assert.equal(nested.includes(path.sep), path.sep === '/');
});
