#!/usr/bin/env node
'use strict';

const { runCli } = require('../src/cli/run');
const { createIO } = require('../src/cli/io');

const result = runCli(process.argv.slice(2), {
  io: createIO(),
  env: process.env,
  cwd: process.cwd()
});

process.exitCode = result && Number.isInteger(result.exitCode) ? result.exitCode : 1;
