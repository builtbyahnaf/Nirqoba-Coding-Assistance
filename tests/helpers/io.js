'use strict';

const { createIO } = require('../../src/cli/io');

/**
 * Creates an in-memory IO facade capturing stdout and stderr chunks.
 */
function createMemoryIO() {
  const stdout = [];
  const stderr = [];
  const io = createIO({
    stdout: { write: (chunk) => stdout.push(chunk) },
    stderr: { write: (chunk) => stderr.push(chunk) }
  });
  return {
    io,
    stdout,
    stderr,
    outText: () => stdout.join(''),
    errText: () => stderr.join('')
  };
}

module.exports = {
  createMemoryIO
};
