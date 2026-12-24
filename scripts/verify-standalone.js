#!/usr/bin/env node
'use strict';

const path = require('node:path');

const { runStandaloneDoctor, verifyStandaloneBundle } = require('../src/packaging/verify');
const { runScript } = require('./lib/scriptCli');

const SCRIPT_NAME = 'verify-standalone';
const USAGE = [
  'Usage: node scripts/verify-standalone.js [options]',
  '',
  'Verify the layout, manifest, and content hashes of a standalone NCA bundle.',
  '',
  'Options:',
  '  --dir <dir>   Standalone bundle directory to verify',
  '                (default: dist/nirqoba-coding-assistance)',
  '  --doctor      Also run the bundled CLI doctor with core environment overrides removed',
  '  --json        Print structured JSON output',
  '  --help, -h    Show this help',
  ''
].join('\n');

const SPECS = {
  'dir': { key: 'dir', type: 'string' },
  'doctor': { key: 'doctor', type: 'boolean' },
  'json': { key: 'json', type: 'boolean' }
};

function execute(flags, context) {
  const dirInput = typeof flags.dir === 'string' ? flags.dir : 'dist/nirqoba-coding-assistance';
  const summary = verifyStandaloneBundle(path.resolve(context.cwd, dirInput));

  let doctor = null;
  if (flags.doctor === true) {
    doctor = runStandaloneDoctor(summary.bundleDir, { env: context.env, cwd: context.cwd });
  }

  const data = {
    bundleDir: summary.bundleDir,
    manifestPath: summary.manifestPath,
    packageName: summary.packageName,
    version: summary.version,
    entryPath: summary.entryPath,
    fileCount: summary.fileCount,
    filesVerified: summary.filesVerified,
    core: summary.core,
    doctor
  };
  const lines = [
    `Verified standalone bundle ${summary.packageName} ${summary.version}`,
    `Bundle: ${summary.bundleDir}`,
    `Entry: ${summary.entryPath}`,
    `Core: ${summary.core.name} ${summary.core.version} (${summary.core.entry})`,
    `Files verified: ${summary.filesVerified}`,
    `Manifest: ${summary.manifestPath}`
  ];
  if (doctor) {
    lines.push(`Doctor: healthy via ${doctor.source} (${doctor.coreEntryPath})`);
  }
  return { data, human: `${lines.join('\n')}\n` };
}

function run(argv = process.argv.slice(2), context = {}) {
  return runScript({
    scriptName: SCRIPT_NAME,
    usage: USAGE,
    specs: SPECS,
    argv,
    env: context.env || process.env,
    cwd: context.cwd || process.cwd(),
    stdout: context.stdout || process.stdout,
    stderr: context.stderr || process.stderr,
    execute
  });
}

if (require.main === module) {
  process.exitCode = run();
}

module.exports = {
  SCRIPT_NAME,
  USAGE,
  SPECS,
  execute,
  run
};
