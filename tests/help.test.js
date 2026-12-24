'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  optionLeft,
  formatOptionsList,
  commandUsageLine,
  renderCommandHelp,
  renderRootHelp
} = require('../src/cli/help');
const { TOOL_VERSION } = require('../src/version');

test('optionLeft renders short, long, and value placeholders', () => {
  assert.equal(optionLeft({ name: 'pretty', type: 'boolean' }), '--pretty');
  assert.equal(optionLeft({ name: 'quiet', short: 'q', type: 'boolean' }), '-q --quiet');
  assert.equal(optionLeft({ name: 'format', short: 'f', type: 'string', valueName: '<json|text>' }), '-f --format <json|text>');
  assert.equal(optionLeft({ name: 'rule', type: 'multi' }), '--rule <value>');
});

test('formatOptionsList aligns descriptions deterministically', () => {
  const lines = formatOptionsList([
    { name: 'a', type: 'boolean', description: 'first' },
    { name: 'longer', type: 'boolean', description: 'second' }
  ]);
  assert.deepEqual(lines, [
    '  --a       first',
    '  --longer  second'
  ]);
  assert.deepEqual(formatOptionsList([]), []);
});

test('renderCommandHelp includes usage, arguments, options, examples', () => {
  const text = renderCommandHelp(
    {
      name: 'analyze',
      summary: 'Analyze a file.',
      usage: 'nca analyze <file>',
      arguments: [{ name: '<file>', description: 'Source file.' }],
      options: [{ name: 'fail-on', type: 'string', valueName: '<severity>', description: 'Failure threshold.' }],
      examples: ['nca analyze main.nrqba --format json']
    },
    [{ name: 'pretty', type: 'boolean', description: 'Pretty JSON.' }]
  );
  assert.match(text, /^Usage: nca analyze <file>/);
  assert.match(text, /Analyze a file\./);
  assert.match(text, /--fail-on <severity>/);
  assert.match(text, /--pretty/);
  assert.match(text, /nca analyze main\.nrqba --format json/);
});

test('renderRootHelp lists commands, globals, exit codes, and version', () => {
  const text = renderRootHelp(
    [
      { name: 'analyze', summary: 'Analyze one file.' },
      { name: 'doctor', summary: 'Check the environment.' }
    ],
    {
      globalOptions: [{ name: 'format', type: 'string', valueName: '<json|text>', description: 'Output format.' }],
      exitCodes: [{ code: 0, description: 'Success.' }]
    }
  );
  assert.match(text, new RegExp(TOOL_VERSION.replace(/\./g, '\\.')));
  assert.match(text, /analyze\s+Analyze one file\./);
  assert.match(text, /--format <json\|text>/);
  assert.match(text, /0\s+Success\./);
  assert.match(text, /nca help <command>/);
});

test('commandUsageLine falls back to generic usage', () => {
  assert.equal(commandUsageLine({ name: 'rules' }), 'Usage: nca rules');
});
