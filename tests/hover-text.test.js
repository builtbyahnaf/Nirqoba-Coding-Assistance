'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { formatHoverText } = require('../src/format/hoverText');

test('formatHoverText renders a location header and markdown blocks', () => {
  const text = formatHoverText({
    file: { displayPath: 'src/main.nrqba' },
    position: { line: 2, column: 9 },
    hovers: [
      { markdown: '**NDA_TEST_BAD_VAR** (error) - *Bad variable marker*' },
      { markdown: '**NDA_TEST_DEPRECATED** (warning) - *Deprecated type marker*' }
    ]
  });
  assert.equal(text, [
    'src/main.nrqba:2:9',
    '',
    '**NDA_TEST_BAD_VAR** (error) - *Bad variable marker*',
    '',
    '**NDA_TEST_DEPRECATED** (warning) - *Deprecated type marker*',
    ''
  ].join('\n'));
});

test('formatHoverText reports missing hover information', () => {
  const text = formatHoverText({
    file: { displayPath: 'main.nrqba' },
    position: { line: 4, column: 1 },
    hovers: []
  });
  assert.equal(text, 'main.nrqba:4:1\nNo hover information at line 4, column 1.\n');
});

test('formatHoverText honors quiet mode and ignores non-string markdown', () => {
  const withHover = formatHoverText({
    file: { displayPath: 'main.nrqba' },
    position: { line: 1, column: 1 },
    hovers: [{ markdown: '**CODE**' }, { markdown: null }, null]
  }, { quiet: true });
  assert.equal(withHover, '**CODE**\n');

  const withoutHover = formatHoverText({
    file: { displayPath: 'main.nrqba' },
    position: { line: 1, column: 1 },
    hovers: []
  }, { quiet: true });
  assert.equal(withoutHover, '');
});
