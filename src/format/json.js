'use strict';

/**
 * Serializes a value as deterministic JSON with a trailing newline.
 *
 * @param {unknown} value
 * @param {{ pretty?: boolean }} [options]
 * @returns {string}
 */
function stringifyJson(value, options = {}) {
  const pretty = Boolean(options && options.pretty);
  const text = JSON.stringify(value, null, pretty ? 2 : 0);
  if (text === undefined) {
    throw new TypeError('stringifyJson(value): value is not JSON-serializable');
  }
  return `${text}\n`;
}

/**
 * Writes a JSON value to an IO facade's stdout stream.
 *
 * @param {object} io
 * @param {unknown} value
 * @param {{ pretty?: boolean }} [options]
 */
function writeJson(io, value, options = {}) {
  io.writeOut(stringifyJson(value, options));
}

module.exports = {
  stringifyJson,
  writeJson
};
