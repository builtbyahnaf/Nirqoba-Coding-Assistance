'use strict';

/**
 * Tokenizes raw process argv into long options, short options, positionals,
 * and the `--` separator. No semantic interpretation happens here.
 *
 * Token shapes:
 * - { kind: 'long', name, inlineValue, raw }
 * - { kind: 'short', name, inlineValue, raw }
 * - { kind: 'positional', value, raw }
 * - { kind: 'separator', raw }
 *
 * @param {Array<string>} argv
 * @returns {Array<object>}
 */
function tokenizeArgv(argv) {
  if (!Array.isArray(argv)) {
    throw new TypeError('tokenizeArgv(argv): argv must be an array of strings');
  }

  const tokens = [];
  let afterSeparator = false;

  for (const rawValue of argv) {
    const raw = String(rawValue);

    if (afterSeparator) {
      tokens.push({ kind: 'positional', value: raw, raw });
      continue;
    }

    if (raw === '--') {
      tokens.push({ kind: 'separator', raw });
      afterSeparator = true;
      continue;
    }

    if (raw.startsWith('--') && raw.length > 2) {
      const eqIndex = raw.indexOf('=');
      if (eqIndex === -1) {
        tokens.push({ kind: 'long', name: raw.slice(2), inlineValue: null, raw });
      } else {
        tokens.push({
          kind: 'long',
          name: raw.slice(2, eqIndex),
          inlineValue: raw.slice(eqIndex + 1),
          raw
        });
      }
      continue;
    }

    if (raw.startsWith('-') && raw.length > 1 && raw !== '-') {
      const eqIndex = raw.indexOf('=');
      if (eqIndex !== -1) {
        tokens.push({
          kind: 'short',
          name: raw.slice(1, eqIndex),
          inlineValue: raw.slice(eqIndex + 1),
          raw
        });
      } else {
        tokens.push({
          kind: 'short',
          name: raw.slice(1),
          inlineValue: null,
          raw
        });
      }
      continue;
    }

    tokens.push({ kind: 'positional', value: raw, raw });
  }

  return tokens;
}

module.exports = {
  tokenizeArgv
};
