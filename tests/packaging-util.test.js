'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { PackagingError, isPackagingError } = require('../src/packaging/errors');
const {
  toPosixPath,
  compareText,
  isPathWithin,
  hashContent
} = require('../src/packaging/util');

test('PackagingError carries a stable code, details, cause, and JSON shape', () => {
  const cause = new Error('root cause');
  const error = new PackagingError('Packaging failed.', {
    code: 'NCA_PACKAGE_TEST',
    details: { step: 'extract' },
    cause
  });
  assert.equal(error.name, 'PackagingError');
  assert.equal(error.message, 'Packaging failed.');
  assert.equal(error.code, 'NCA_PACKAGE_TEST');
  assert.deepEqual(error.details, { step: 'extract' });
  assert.equal(error.cause, cause);
  assert.equal(isPackagingError(error), true);
  assert.equal(isPackagingError(new Error('other')), false);
  assert.deepEqual(error.toJSON(), {
    code: 'NCA_PACKAGE_TEST',
    message: 'Packaging failed.',
    details: { step: 'extract' }
  });

  const fallback = new PackagingError('Default.');
  assert.equal(fallback.code, 'NCA_PACKAGE_ERROR');
  assert.equal(fallback.details, null);
});

test('toPosixPath normalizes separators without touching other characters', () => {
  assert.equal(toPosixPath('src\\core\\analysisCore.js'), 'src/core/analysisCore.js');
  assert.equal(toPosixPath('src/core/index.js'), 'src/core/index.js');
  assert.equal(toPosixPath('a\\\\b'), 'a//b');
});

test('compareText orders strings by code unit deterministically', () => {
  const rows = ['b', 'A', 'a', 'B'];
  rows.sort(compareText);
  assert.deepEqual(rows, ['A', 'B', 'a', 'b']);
  assert.equal(compareText('same', 'same'), 0);
});

test('isPathWithin accepts the root and children but rejects siblings and parents', () => {
  const root = path.resolve('/tmp/nca-root');
  assert.equal(isPathWithin(root, root), true);
  assert.equal(isPathWithin(root, path.join(root, 'src', 'index.js')), true);
  assert.equal(isPathWithin(root, path.resolve('/tmp/nca-root-other/file.js')), false);
  assert.equal(isPathWithin(root, path.dirname(root)), false);
  assert.equal(isPathWithin(root, path.join(root, '..', 'escape.js')), false);
});

test('hashContent returns stable SHA-256 hex digests for buffers and strings', () => {
  const fromString = hashContent('nirqoba');
  const fromBuffer = hashContent(Buffer.from('nirqoba', 'utf8'));
  assert.equal(fromString, fromBuffer);
  assert.match(fromString, /^[0-9a-f]{64}$/);
  assert.notEqual(hashContent('nirqoba'), hashContent('nirqoba\n'));
});
