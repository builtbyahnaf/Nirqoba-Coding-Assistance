'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  NcaError,
  UsageError,
  IoError,
  CoreError,
  normalizeError
} = require('../src/cli/errors');
const { EXIT_CODES } = require('../src/cli/exitCodes');
const { createIO } = require('../src/cli/io');

test('UsageError carries usage kind, stable code, and exit code 2', () => {
  const err = new UsageError('Unknown flag --wat', { code: 'NCA_UNKNOWN_OPTION', details: { option: '--wat' } });
  assert.ok(err instanceof NcaError);
  assert.ok(err instanceof Error);
  assert.equal(err.kind, 'usage');
  assert.equal(err.code, 'NCA_UNKNOWN_OPTION');
  assert.equal(err.exitCode, EXIT_CODES.USAGE_ERROR);
  assert.deepEqual(err.toJSON(), {
    code: 'NCA_UNKNOWN_OPTION',
    kind: 'usage',
    message: 'Unknown flag --wat',
    details: { option: '--wat' }
  });
});

test('IoError and CoreError map to their contract exit codes', () => {
  assert.equal(new IoError('missing file').exitCode, EXIT_CODES.IO_ERROR);
  assert.equal(new IoError('missing file').code, 'NCA_IO_ERROR');
  assert.equal(new CoreError('core unavailable').exitCode, EXIT_CODES.CORE_ERROR);
  assert.equal(new CoreError('core unavailable').code, 'NCA_CORE_ERROR');
});

test('NcaError supports an explicit exit code override', () => {
  const err = new NcaError('custom', { code: 'NCA_CUSTOM', kind: 'internal', exitCode: 9 });
  assert.equal(err.exitCode, 9);
});

test('normalizeError converts expected and unexpected failures', () => {
  const expected = normalizeError(new UsageError('bad input'));
  assert.deepEqual(expected, {
    code: 'NCA_USAGE_ERROR',
    kind: 'usage',
    message: 'bad input',
    details: null,
    exitCode: EXIT_CODES.USAGE_ERROR
  });

  const thrownObject = normalizeError({ code: 'ENOENT', message: 'no such file' });
  assert.equal(thrownObject.code, 'ENOENT');
  assert.equal(thrownObject.kind, 'internal');
  assert.equal(thrownObject.exitCode, EXIT_CODES.INTERNAL_ERROR);

  const thrownString = normalizeError('boom');
  assert.equal(thrownString.code, 'NCA_INTERNAL_ERROR');
  assert.equal(thrownString.message, 'boom');
});

test('createIO keeps stdout and stderr separate and ignores empty writes', () => {
  const out = [];
  const err = [];
  const io = createIO({
    stdout: { write: (chunk) => out.push(chunk) },
    stderr: { write: (chunk) => err.push(chunk) }
  });
  io.writeOut('');
  io.writeOut('hello');
  io.writeOutLine(' world');
  io.writeErrLine('oops');
  io.writeErr(null);
  assert.deepEqual(out, ['hello', ' world\n']);
  assert.deepEqual(err, ['oops\n']);
  assert.equal(io.hasWrittenOut(), true);
  assert.equal(io.hasWrittenErr(), true);
});

test('createIO with no writes reports no output', () => {
  const io = createIO({ stdout: { write() {} }, stderr: { write() {} } });
  assert.equal(io.hasWrittenOut(), false);
  assert.equal(io.hasWrittenErr(), false);
});
