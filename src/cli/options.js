'use strict';

const { UsageError } = require('./errors');

/**
 * Global options accepted by every command. Command parsers append their own
 * specs after these entries.
 */
const GLOBAL_OPTION_SPECS = Object.freeze([
  { name: 'help', type: 'boolean', short: 'h', description: 'Show help for the command.' },
  { name: 'version', type: 'boolean', short: 'V', description: 'Print the NCA version as JSON or text.' },
  { name: 'format', type: 'string', short: 'f', choices: ['json', 'text'], valueName: '<json|text>', description: 'Output format (default: text).' },
  { name: 'pretty', type: 'boolean', description: 'Pretty-print JSON output.' },
  { name: 'color', type: 'boolean', negatable: true, description: 'Use ANSI colors in text output (default: on when supported).' },
  { name: 'quiet', type: 'boolean', short: 'q', description: 'Suppress non-essential text output.' },
  { name: 'core-path', type: 'string', valueName: '<path>', description: 'Explicit path to the shared analysis core entry point.' }
].map((spec) => Object.freeze(spec)));

const VALID_FORMATS = Object.freeze(['json', 'text']);

/**
 * Normalizes raw parsed options into a complete global options object.
 *
 * @param {Record<string, unknown>} raw
 * @returns {{
 *   help: boolean,
 *   version: boolean,
 *   format: 'json' | 'text',
 *   pretty: boolean,
 *   color: boolean,
 *   quiet: boolean,
 *   corePath: string | null
 * }}
 */
function normalizeGlobalOptions(raw = {}) {
  const options = raw && typeof raw === 'object' ? raw : {};

  const format = options.format === undefined ? 'text' : options.format;
  if (!VALID_FORMATS.includes(format)) {
    throw new UsageError(`Invalid value '${String(format)}' for --format. Expected one of: json, text.`, {
      code: 'NCA_INVALID_OPTION_VALUE',
      details: { option: '--format', value: format, choices: VALID_FORMATS.slice() }
    });
  }

  let corePath = null;
  if (options['core-path'] !== undefined) {
    if (typeof options['core-path'] !== 'string' || options['core-path'].length === 0) {
      throw new UsageError('Option --core-path requires a non-empty path.', {
        code: 'NCA_EMPTY_OPTION_VALUE',
        details: { option: '--core-path' }
      });
    }
    corePath = options['core-path'];
  }

  return {
    help: options.help === true,
    version: options.version === true,
    format,
    pretty: options.pretty === true,
    color: options.color !== false,
    quiet: options.quiet === true,
    corePath
  };
}

/**
 * Best-effort scan used before a full parse so usage errors can still be
 * reported in the format the caller requested.
 *
 * @param {Array<string>} argv
 * @returns {'json' | 'text'}
 */
function detectRequestedFormat(argv) {
  if (!Array.isArray(argv)) return 'text';
  let format = 'text';
  for (let i = 0; i < argv.length; i += 1) {
    const arg = String(argv[i]);
    if (arg === '--') break;
    if (arg === '--format=json' || arg === '-f=json') {
      format = 'json';
    } else if (arg === '--format=text' || arg === '-f=text') {
      format = 'text';
    } else if (arg === '--format' || arg === '-f') {
      const next = argv[i + 1];
      if (next === 'json' || next === 'text') {
        format = next;
        i += 1;
      }
    }
  }
  return format;
}

module.exports = {
  GLOBAL_OPTION_SPECS,
  VALID_FORMATS,
  normalizeGlobalOptions,
  detectRequestedFormat
};
