'use strict';

class UsageError extends Error {
  constructor(message, details = null) {
    super(message);
    this.name = 'UsageError';
    this.code = 'NCA_SCRIPT_USAGE';
    this.details = details;
  }
}

function toCamelCase(name) {
  return name.replace(/-([a-z0-9])/g, (_, character) => character.toUpperCase());
}

/**
 * Parses deterministic long-form flags for packaging scripts. String flags
 * accept either --flag value or --flag=value; boolean flags accept no value
 * or true/false. Positional arguments are rejected.
 *
 * @param {Array<string>} argv
 * @param {Record<string, { key?: string, type: 'boolean' | 'string' }>} specs
 * @returns {Record<string, unknown>}
 */
function parseScriptArgs(argv, specs) {
  if (!Array.isArray(argv)) {
    throw new TypeError('parseScriptArgs(argv, specs): argv must be an array');
  }
  const definitions = specs && typeof specs === 'object' ? specs : {};
  const flags = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (typeof token !== 'string' || token.length === 0) {
      throw new UsageError(`Invalid argument at position ${index}.`);
    }
    if (!token.startsWith('--')) {
      throw new UsageError(`Unexpected argument: ${token}`);
    }
    let name = token.slice(2);
    let inlineValue = null;
    const equalsIndex = name.indexOf('=');
    if (equalsIndex >= 0) {
      inlineValue = name.slice(equalsIndex + 1);
      name = name.slice(0, equalsIndex);
    }
    if (name === 'help') {
      if (inlineValue !== null) {
        throw new UsageError('Option --help does not take a value.');
      }
      flags.help = true;
      continue;
    }
    const spec = definitions[name];
    if (!spec || typeof spec !== 'object' || (spec.type !== 'boolean' && spec.type !== 'string')) {
      throw new UsageError(`Unknown option: --${name}`);
    }
    const key = typeof spec.key === 'string' && spec.key.length > 0 ? spec.key : toCamelCase(name);
    if (spec.type === 'boolean') {
      if (inlineValue !== null) {
        if (inlineValue === 'true') flags[key] = true;
        else if (inlineValue === 'false') flags[key] = false;
        else throw new UsageError(`Option --${name} expects true or false.`);
      } else {
        flags[key] = true;
      }
    } else {
      let value = inlineValue;
      if (value === null) {
        const next = argv[index + 1];
        if (next === undefined || (typeof next === 'string' && next.startsWith('--'))) {
          throw new UsageError(`Option --${name} requires a value.`);
        }
        value = next;
        index += 1;
      }
      if (typeof value !== 'string' || value.length === 0) {
        throw new UsageError(`Option --${name} requires a non-empty value.`);
      }
      flags[key] = value;
    }
  }
  return flags;
}

/**
 * Resolves the shared core path for packaging scripts from --core-path or
 * NCA_NDA_CORE_PATH with option precedence. No machine-specific paths are
 * embedded in scripts.
 *
 * @param {{ corePath?: string }} flags
 * @param {Record<string, string | undefined>} env
 * @returns {{ path: string, source: 'option' | 'env' }}
 */
function resolveCorePathOption(flags, env) {
  if (flags && typeof flags.corePath === 'string' && flags.corePath.trim().length > 0) {
    return { path: flags.corePath.trim(), source: 'option' };
  }
  const envValue = env && typeof env.NCA_NDA_CORE_PATH === 'string' ? env.NCA_NDA_CORE_PATH.trim() : '';
  if (envValue.length > 0) {
    return { path: envValue, source: 'env' };
  }
  throw new UsageError('A shared core path is required. Pass --core-path <path> or set NCA_NDA_CORE_PATH.');
}

function normalizeScriptError(error) {
  if (error && typeof error === 'object') {
    return {
      code: typeof error.code === 'string' && error.code.length > 0 ? error.code : 'NCA_SCRIPT_ERROR',
      message: typeof error.message === 'string' && error.message.length > 0 ? error.message : String(error),
      details: error.details === undefined ? null : error.details
    };
  }
  return {
    code: 'NCA_SCRIPT_ERROR',
    message: String(error),
    details: null
  };
}

function argvRequestsJson(argv) {
  return argv.some((token) => token === '--json' || token === '--json=true');
}

/**
 * Runs a packaging script with consistent flag parsing, help output, JSON
 * output, and exit codes: 0 success, 1 packaging failure, 2 usage error.
 *
 * @param {{
 *   scriptName: string,
 *   usage: string,
 *   specs: Record<string, { key?: string, type: 'boolean' | 'string' }>,
 *   execute: (flags: Record<string, unknown>, context: { env: object, cwd: string, scriptName: string }) => { data: unknown, human?: string },
 *   argv?: Array<string>,
 *   env?: Record<string, string | undefined>,
 *   cwd?: string,
 *   stdout?: { write: (text: string) => unknown },
 *   stderr?: { write: (text: string) => unknown }
 * }} options
 * @returns {number}
 */
function runScript(options) {
  const {
    scriptName,
    usage,
    specs,
    execute,
    argv = process.argv.slice(2),
    env = process.env,
    cwd = process.cwd(),
    stdout = process.stdout,
    stderr = process.stderr
  } = options;

  if (argv.includes('--help') || argv.includes('-h')) {
    stdout.write(usage.endsWith('\n') ? usage : `${usage}\n`);
    return 0;
  }

  let flags;
  try {
    flags = parseScriptArgs(argv, specs);
  } catch (error) {
    if (error instanceof UsageError) {
      const normalized = normalizeScriptError(error);
      if (argvRequestsJson(argv)) {
        stdout.write(`${JSON.stringify({ ok: false, script: scriptName, error: normalized }, null, 2)}\n`);
      } else {
        stderr.write(`${scriptName}: ${error.message}\nTry '${scriptName} --help' for usage.\n`);
      }
      return 2;
    }
    throw error;
  }

  try {
    const result = execute(flags, { env, cwd, scriptName });
    const data = result && typeof result === 'object' && Object.prototype.hasOwnProperty.call(result, 'data')
      ? result.data
      : result;
    const human = result && typeof result === 'object' && typeof result.human === 'string' ? result.human : '';
    if (flags.json === true) {
      stdout.write(`${JSON.stringify({ ok: true, script: scriptName, data }, null, 2)}\n`);
    } else if (human.length > 0) {
      stdout.write(human.endsWith('\n') ? human : `${human}\n`);
    }
    return 0;
  } catch (error) {
    const normalized = normalizeScriptError(error);
    const isUsage = error instanceof UsageError;
    if (flags.json === true) {
      stdout.write(`${JSON.stringify({ ok: false, script: scriptName, error: normalized }, null, 2)}\n`);
    } else if (isUsage) {
      stderr.write(`${scriptName}: ${error.message}\nTry '${scriptName} --help' for usage.\n`);
    } else {
      stderr.write(`${scriptName}: ${normalized.message}\n`);
    }
    return isUsage ? 2 : 1;
  }
}

module.exports = {
  UsageError,
  parseScriptArgs,
  resolveCorePathOption,
  normalizeScriptError,
  runScript
};
