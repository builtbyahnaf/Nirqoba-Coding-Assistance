'use strict';

const { tokenizeArgv } = require('./tokenize');
const { UsageError } = require('./errors');

function formatCatalog(values) {
  return values.join(', ');
}

function buildSpecMaps(specs, commandName) {
  const longMap = new Map();
  const shortMap = new Map();

  for (const spec of specs) {
    if (!spec || typeof spec.name !== 'string' || !spec.name) {
      throw new TypeError('parseArgs: every option spec needs a non-empty name');
    }
    const normalized = {
      name: spec.name,
      type: spec.type || 'boolean',
      short: spec.short || null,
      negatable: Boolean(spec.negatable),
      choices: Array.isArray(spec.choices) ? spec.choices.slice() : null,
      valueName: spec.valueName || null
    };

    if (!['boolean', 'string', 'multi'].includes(normalized.type)) {
      throw new TypeError(`parseArgs: unsupported option type '${normalized.type}'`);
    }

    longMap.set(normalized.name, normalized);
    if (normalized.short) {
      if (shortMap.has(normalized.short)) {
        throw new TypeError(`parseArgs: duplicate short option '-${normalized.short}'`);
      }
      shortMap.set(normalized.short, normalized);
    }
  }

  return { longMap, shortMap, commandName: commandName || 'nca' };
}

function validateValue(spec, value, displayOption) {
  if (typeof value !== 'string') {
    throw new UsageError(`Option ${displayOption} requires a value.`, {
      code: 'NCA_MISSING_OPTION_VALUE',
      details: { option: displayOption }
    });
  }
  if (value.length === 0) {
    throw new UsageError(`Option ${displayOption} requires a non-empty value.`, {
      code: 'NCA_EMPTY_OPTION_VALUE',
      details: { option: displayOption }
    });
  }
  if (spec.choices && !spec.choices.includes(value)) {
    throw new UsageError(
      `Invalid value '${value}' for ${displayOption}. Expected one of: ${formatCatalog(spec.choices)}.`,
      {
        code: 'NCA_INVALID_OPTION_VALUE',
        details: { option: displayOption, value, choices: spec.choices.slice() }
      }
    );
  }
  return value;
}

function setOption(options, spec, value) {
  if (spec.type === 'multi') {
    if (!Array.isArray(options[spec.name])) {
      options[spec.name] = [];
    }
    options[spec.name].push(value);
    return;
  }
  options[spec.name] = value;
}

/**
 * Deterministic argument parser driven by explicit option specifications.
 *
 * @param {Array<string>} argv
 * @param {Array<{
 *   name: string,
 *   type?: 'boolean' | 'string' | 'multi',
 *   short?: string | null,
 *   negatable?: boolean,
 *   choices?: Array<string> | null,
 *   valueName?: string | null
 * }>} specs
 * @param {{ commandName?: string }} [options]
 * @returns {{ options: Record<string, unknown>, positionals: Array<string> }}
 */
function parseArgs(argv, specs, options = {}) {
  const { longMap, shortMap, commandName } = buildSpecMaps(specs || [], options.commandName);
  const tokens = tokenizeArgv(argv);
  const parsedOptions = {};
  const positionals = [];

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];

    if (token.kind === 'separator') {
      continue;
    }

    if (token.kind === 'positional') {
      positionals.push(token.value);
      continue;
    }

    if (token.kind === 'long') {
      let spec = longMap.get(token.name);
      let negated = false;

      if (!spec && token.name.startsWith('no-')) {
        const candidate = longMap.get(token.name.slice(3));
        if (candidate && candidate.type === 'boolean' && candidate.negatable) {
          spec = candidate;
          negated = true;
        }
      }

      if (!spec) {
        throw new UsageError(`Unknown option '--${token.name}' for ${commandName}. Run 'nca help' for usage.`, {
          code: 'NCA_UNKNOWN_OPTION',
          details: { option: `--${token.name}`, command: commandName }
        });
      }

      const displayOption = `--${token.name}`;

      if (spec.type === 'boolean') {
        if (token.inlineValue !== null) {
          throw new UsageError(`Option '${displayOption}' does not accept a value.`, {
            code: 'NCA_UNEXPECTED_OPTION_VALUE',
            details: { option: displayOption, value: token.inlineValue }
          });
        }
        setOption(parsedOptions, spec, !negated);
        continue;
      }

      if (negated) {
        throw new UsageError(`Option '${displayOption}' does not accept a value.`, {
          code: 'NCA_UNEXPECTED_OPTION_VALUE',
          details: { option: displayOption, value: token.inlineValue }
        });
      }

      let value = token.inlineValue;
      if (value === null) {
        const next = tokens[i + 1];
        if (!next || next.kind !== 'positional') {
          throw new UsageError(`Option '${displayOption}' requires a value.`, {
            code: 'NCA_MISSING_OPTION_VALUE',
            details: { option: displayOption }
          });
        }
        value = next.value;
        i += 1;
      }

      setOption(parsedOptions, spec, validateValue(spec, value, displayOption));
      continue;
    }

    // Short option token: either a single option with optional attached value,
    // or a cluster of boolean short flags (for example `-qh`).
    if (token.inlineValue !== null) {
      const spec = shortMap.get(token.name);
      const displayOption = `-${token.name}`;
      if (!spec) {
        throw new UsageError(`Unknown option '${displayOption}' for ${commandName}. Run 'nca help' for usage.`, {
          code: 'NCA_UNKNOWN_OPTION',
          details: { option: displayOption, command: commandName }
        });
      }
      if (spec.type === 'boolean') {
        throw new UsageError(`Option '${displayOption}' does not accept a value.`, {
          code: 'NCA_UNEXPECTED_OPTION_VALUE',
          details: { option: displayOption, value: token.inlineValue }
        });
      }
      setOption(parsedOptions, spec, validateValue(spec, token.inlineValue, displayOption));
      continue;
    }

    const letters = token.name;
    for (let j = 0; j < letters.length; j += 1) {
      const letter = letters[j];
      const spec = shortMap.get(letter);
      const displayOption = `-${letter}`;
      if (!spec) {
        throw new UsageError(`Unknown option '${displayOption}' for ${commandName}. Run 'nca help' for usage.`, {
          code: 'NCA_UNKNOWN_OPTION',
          details: { option: displayOption, command: commandName }
        });
      }
      if (spec.type === 'boolean') {
        setOption(parsedOptions, spec, true);
        continue;
      }
      // Value-taking short option consumes the remainder of the cluster or the next argument.
      const rest = letters.slice(j + 1);
      let value = rest;
      if (!value) {
        const next = tokens[i + 1];
        if (!next || next.kind !== 'positional') {
          throw new UsageError(`Option '${displayOption}' requires a value.`, {
            code: 'NCA_MISSING_OPTION_VALUE',
            details: { option: displayOption }
          });
        }
        value = next.value;
        i += 1;
      }
      setOption(parsedOptions, spec, validateValue(spec, value, displayOption));
      break;
    }
  }

  return { options: parsedOptions, positionals };
}

module.exports = {
  parseArgs
};
