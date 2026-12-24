'use strict';

const pkg = require('../package.json');

const TOOL_NAME = 'nca';
const TOOL_DISPLAY_NAME = 'NCA (Nirqoba Coding Assistance)';
const TOOL_VERSION = pkg.version;

/**
 * Returns stable tool metadata included in every machine-readable envelope.
 *
 * @returns {{ name: string, displayName: string, version: string }}
 */
function getToolInfo() {
  return {
    name: TOOL_NAME,
    displayName: TOOL_DISPLAY_NAME,
    version: TOOL_VERSION
  };
}

module.exports = {
  TOOL_NAME,
  TOOL_DISPLAY_NAME,
  TOOL_VERSION,
  getToolInfo
};
