'use strict';

/**
 * Creates a small injectable IO facade so commands never write to process
 * streams directly. This keeps the CLI testable and guarantees a strict
 * stdout/stderr separation.
 *
 * @param {{
 *   stdout?: { write: (chunk: string) => unknown },
 *   stderr?: { write: (chunk: string) => unknown }
 * }} [streams]
 */
function createIO(streams = {}) {
  const stdout = streams.stdout || process.stdout;
  const stderr = streams.stderr || process.stderr;
  let wroteOut = false;
  let wroteErr = false;

  return {
    writeOut(text) {
      if (typeof text !== 'string' || text.length === 0) return;
      wroteOut = true;
      stdout.write(text);
    },
    writeErr(text) {
      if (typeof text !== 'string' || text.length === 0) return;
      wroteErr = true;
      stderr.write(text);
    },
    writeOutLine(text = '') {
      this.writeOut(`${text}\n`);
    },
    writeErrLine(text = '') {
      this.writeErr(`${text}\n`);
    },
    hasWrittenOut() {
      return wroteOut;
    },
    hasWrittenErr() {
      return wroteErr;
    }
  };
}

module.exports = {
  createIO
};
