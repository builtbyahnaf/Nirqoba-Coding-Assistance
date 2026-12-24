'use strict';

const { parseArgs } = require('./args');
const { getCommand, listCommands, listExitCodes } = require('./commands');
const { UsageError, normalizeError } = require('./errors');
const { EXIT_CODES } = require('./exitCodes');
const { GLOBAL_OPTION_SPECS, normalizeGlobalOptions, detectRequestedFormat } = require('./options');
const { renderRootHelp, renderCommandHelp } = require('./help');
const { createIO } = require('./io');
const { buildErrorEnvelope } = require('../format/envelope');
const { writeJson } = require('../format/json');

function buildRootHelpText() {
  return renderRootHelp(listCommands(), {
    globalOptions: GLOBAL_OPTION_SPECS,
    exitCodes: listExitCodes()
  });
}

function commandHelpText(command) {
  return renderCommandHelp(command, GLOBAL_OPTION_SPECS);
}

function formatErrorText(normalized, commandName) {
  const lines = [`Error [${normalized.code}]: ${normalized.message}`];
  const details = normalized.details;
  if (details && typeof details === 'object') {
    if (typeof details.hint === 'string' && details.hint) {
      lines.push(`Hint: ${details.hint}`);
    }
    if (Array.isArray(details.tried) && details.tried.length > 0) {
      const attempted = details.tried.map((entry) => `${entry.source}:${entry.target}`).join(', ');
      lines.push(`Tried: ${attempted}`);
    }
  }
  if (normalized.kind === 'usage') {
    lines.push(commandName ? `Run 'nca help ${commandName}' for usage.` : "Run 'nca help' for usage.");
  }
  return `${lines.join('\n')}\n`;
}

function writeError(io, error, format, pretty, commandName) {
  const normalized = normalizeError(error);
  if (format === 'json') {
    const envelope = buildErrorEnvelope({
      command: commandName,
      error,
      exitCode: normalized.exitCode
    });
    writeJson(io, envelope, { pretty });
  } else {
    io.writeErr(formatErrorText(normalized, commandName));
  }
  return normalized.exitCode;
}

/**
 * Runs the CLI with explicit argv and injectable environment. Every path
 * returns a process exit code; expected failures never throw.
 *
 * @param {Array<string>} argv
 * @param {{
 *   io?: object,
 *   env?: Record<string, string | undefined>,
 *   cwd?: string
 * }} [runtime]
 * @returns {{ exitCode: number }}
 */
function runCli(argv, runtime = {}) {
  const args = Array.isArray(argv) ? argv.slice() : [];
  const io = runtime.io || createIO();
  const env = runtime.env || process.env;
  const cwd = runtime.cwd || process.cwd();

  let commandNameForError = null;
  let requestedFormat = detectRequestedFormat(args);
  let requestedPretty = args.includes('--pretty');

  try {
    if (args.length === 0) {
      throw new UsageError("Missing command. Run 'nca help' for usage.", {
        code: 'NCA_MISSING_COMMAND'
      });
    }

    const first = args[0];

    if (first === '--help' || first === '-h') {
      io.writeOut(buildRootHelpText());
      return { exitCode: EXIT_CODES.OK };
    }

    if (first === '--version' || first === '-V') {
      commandNameForError = 'version';
      const versionCommand = getCommand('version');
      const parsedVersion = parseArgs(args.slice(1), GLOBAL_OPTION_SPECS, { commandName: 'nca version' });
      const global = normalizeGlobalOptions(parsedVersion.options);
      if (parsedVersion.positionals.length > 0) {
        throw new UsageError(`Unexpected extra argument '${parsedVersion.positionals[0]}'.`, {
          code: 'NCA_UNEXPECTED_ARGUMENT',
          details: { command: 'version', argument: parsedVersion.positionals[0] }
        });
      }
      return versionCommand.execute({ options: {}, positionals: [], global, io, env, cwd });
    }

    if (first === 'help') {
      const target = args[1];
      if (!target) {
        io.writeOut(buildRootHelpText());
        return { exitCode: EXIT_CODES.OK };
      }
      const targetCommand = getCommand(target);
      if (!targetCommand) {
        throw new UsageError(`Unknown command '${target}'. Run 'nca help' for available commands.`, {
          code: 'NCA_UNKNOWN_COMMAND',
          details: { command: target, available: listCommands().map((entry) => entry.name) }
        });
      }
      io.writeOut(commandHelpText(targetCommand));
      return { exitCode: EXIT_CODES.OK };
    }

    if (first.startsWith('-')) {
      throw new UsageError(`Expected a command before options, found '${first}'. Run 'nca help' for usage.`, {
        code: 'NCA_MISSING_COMMAND',
        details: { found: first }
      });
    }

    const command = getCommand(first);
    if (!command) {
      throw new UsageError(`Unknown command '${first}'. Run 'nca help' for available commands.`, {
        code: 'NCA_UNKNOWN_COMMAND',
        details: { command: first, available: listCommands().map((entry) => entry.name) }
      });
    }
    commandNameForError = command.name;

    const specs = [...(command.options || []), ...GLOBAL_OPTION_SPECS];
    const parsed = parseArgs(args.slice(1), specs, { commandName: `nca ${command.name}` });
    const global = normalizeGlobalOptions(parsed.options);
    requestedFormat = global.format;
    requestedPretty = global.pretty;

    if (global.help) {
      io.writeOut(commandHelpText(command));
      return { exitCode: EXIT_CODES.OK };
    }

    if (global.version) {
      const versionCommand = getCommand('version');
      return versionCommand.execute({ options: {}, positionals: [], global, io, env, cwd });
    }

    const result = command.execute({
      options: parsed.options,
      positionals: parsed.positionals,
      global,
      io,
      env,
      cwd
    });
    const exitCode = result && Number.isInteger(result.exitCode) ? result.exitCode : EXIT_CODES.OK;
    return { exitCode };
  } catch (error) {
    return {
      exitCode: writeError(io, error, requestedFormat, requestedPretty, commandNameForError)
    };
  }
}

module.exports = {
  runCli,
  buildRootHelpText,
  commandHelpText,
  formatErrorText
};
