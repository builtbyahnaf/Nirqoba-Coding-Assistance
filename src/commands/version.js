'use strict';

const { TOOL_DISPLAY_NAME, TOOL_NAME, TOOL_VERSION, getToolInfo } = require('../version');
const { buildSuccessEnvelope } = require('../format/envelope');
const { writeJson } = require('../format/json');

const name = 'version';
const summary = 'Print NCA version and runtime information.';
const usage = 'nca version [options]';
const description = 'Prints tool and runtime metadata in text or versioned JSON form. Does not require the shared analysis core.';
const options = [];
const examples = ['nca version', 'nca version --format json --pretty'];

function buildVersionData() {
  return {
    tool: getToolInfo(),
    runtime: {
      node: process.version,
      platform: process.platform,
      arch: process.arch
    }
  };
}

function formatVersionText() {
  return `${TOOL_DISPLAY_NAME} ${TOOL_VERSION}\n`;
}

/**
 * Executes the version command.
 *
 * @param {{ global: object, io: object }} context
 * @returns {{ exitCode: number }}
 */
function execute(context) {
  const { global, io } = context;
  if (global.format === 'json') {
    const envelope = buildSuccessEnvelope({
      command: name,
      data: buildVersionData(),
      core: null
    });
    writeJson(io, envelope, { pretty: global.pretty });
  } else {
    io.writeOut(formatVersionText());
  }
  return { exitCode: 0 };
}

module.exports = {
  name,
  summary,
  usage,
  description,
  arguments: [],
  options,
  examples,
  execute,
  buildVersionData,
  formatVersionText,
  TOOL_NAME
};
