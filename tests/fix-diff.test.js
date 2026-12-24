'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { buildUnifiedDiff, splitTextLines, computeLineOps, NO_NEWLINE_MARKER } = require('../src/fix/diff');

test('buildUnifiedDiff returns an empty string for identical text', () => {
  assert.equal(buildUnifiedDiff('', ''), '');
  assert.equal(buildUnifiedDiff('same\n', 'same\n'), '');
  assert.throws(() => buildUnifiedDiff('a', null), /both texts must be strings/);
});

test('buildUnifiedDiff renders a single-line replacement with a/b labels', () => {
  const diff = buildUnifiedDiff(
    'let int old_type = 1;\n',
    'let int new_type = 1;\n',
    { label: 'src\\main.nrqba' }
  );
  assert.equal(
    diff,
    [
      '--- a/src/main.nrqba',
      '+++ b/src/main.nrqba',
      '@@ -1 +1 @@',
      '-let int old_type = 1;',
      '+let int new_type = 1;',
      ''
    ].join('\n')
  );
});

test('buildUnifiedDiff supports pure insertions and deletions including empty files', () => {
  const insert = buildUnifiedDiff('a\nb\n', 'a\nx\nb\n', { label: 'x.nrqba' });
  assert.match(insert, /@@ -1,2 \+1,3 @@/);
  assert.match(insert, / a\n\+x\n b/);

  const emptyInsert = buildUnifiedDiff('', 'new\n', { label: 'empty.nrqba' });
  assert.match(emptyInsert, /@@ -0,0 \+1 @@/);
  assert.match(emptyInsert, /\+new/);

  const emptyDelete = buildUnifiedDiff('old\n', '', { label: 'empty.nrqba' });
  assert.match(emptyDelete, /@@ -1 \+0,0 @@/);
  assert.match(emptyDelete, /-old/);

  const deleteLine = buildUnifiedDiff('a\nb\nc\n', 'a\nc\n', { label: 'x.nrqba' });
  assert.match(deleteLine, /@@ -1,3 \+1,2 @@/);
  assert.match(deleteLine, / a\n-b\n c/);
});

test('buildUnifiedDiff splits distant changes into separate hunks and honors context', () => {
  const oldLines = Array.from({ length: 12 }, (_, i) => `line ${i + 1}`);
  const newLines = oldLines.slice();
  newLines[0] = 'line 1 changed';
  newLines[11] = 'line 12 changed';
  const diff = buildUnifiedDiff(`${oldLines.join('\n')}\n`, `${newLines.join('\n')}\n`, { label: 'long.nrqba' });
  const headers = diff.split('\n').filter((line) => line.startsWith('@@'));
  assert.equal(headers.length, 2);
  assert.equal(headers[0], '@@ -1,4 +1,4 @@');
  assert.equal(headers[1], '@@ -9,4 +9,4 @@');

  const tight = buildUnifiedDiff('a\nb\nc\nd\ne\n', 'a\nB\nc\nd\nE\n', { context: 0, label: 'x.nrqba' });
  assert.equal(tight.split('\n').filter((line) => line.startsWith('@@')).length, 2);
});

test('buildUnifiedDiff normalizes CRLF display and marks missing trailing newlines', () => {
  const crlf = buildUnifiedDiff('a\r\nb\r\n', 'a\r\nc\r\n', { label: 'win.nrqba' });
  assert.equal(crlf.includes('\r'), false);
  assert.match(crlf, /-b\n\+c/);

  const noNewline = buildUnifiedDiff('a', 'a\n', { label: 'x.nrqba' });
  assert.match(noNewline, new RegExp(`-a\\n${NO_NEWLINE_MARKER.replace(/\\/g, '\\\\')}\\n\\+a`));
});

test('splitTextLines and computeLineOps expose deterministic line operations', () => {
  assert.deepEqual(splitTextLines(''), []);
  assert.deepEqual(splitTextLines('a\nb'), [
    { raw: 'a\n', display: 'a' },
    { raw: 'b', display: 'b' }
  ]);
  const oldLines = splitTextLines('a\nb\n');
  const newLines = splitTextLines('b\na\n');
  const ops = computeLineOps(oldLines, newLines);
  assert.equal(ops.filter((op) => op.type === 'delete').length, 1);
  assert.equal(ops.filter((op) => op.type === 'insert').length, 1);
  assert.equal(ops.filter((op) => op.type === 'equal').length, 1);
});
