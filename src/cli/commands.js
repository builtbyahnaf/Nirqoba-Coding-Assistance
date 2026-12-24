'use strict';

const { EXIT_CODES, EXIT_CODE_DESCRIPTIONS } = require('./exitCodes');

const analyze = require('../commands/analyze');
const workspace = require('../commands/workspace');
const rules = require('../commands/rules');
const fix = require('../commands/fix');
const version = require('../commands/version');
const doctor = require('../commands/doctor');

const COMMANDS = Object.freeze([analyze, workspace, rules, fix, doctor, version]);

const COMMAND_MAP = new Map(COMMANDS.map((command) => [command.name, command]));

/**
 * @returns {Array<{ name: string, summary: string }>}
 */
function listCommands() {
  return COMMANDS.map((command) => ({ name: command.name, summary: command.summary }));
}

/**
 * @param {string} name
 * @returns {object | null}
 */
function getCommand(name) {
  if (typeof name !== 'string') return null;
  return COMMAND_MAP.get(name) || null;
}

/**
 * @returns {Array<{ name: string, code: number, description: string }>}
 */
function listExitCodes() {
  return Object.keys(EXIT_CODES).map((name) => ({
    name,
    code: EXIT_CODES[name],
    description: EXIT_CODE_DESCRIPTIONS[EXIT_CODES[name]]
  }));
}

module.exports = {
  COMMANDS,
  COMMAND_MAP,
  listCommands,
  getCommand,
  listExitCodes
};
