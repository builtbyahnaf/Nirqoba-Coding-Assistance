#!/usr/bin/env node
'use strict';

const { writePackageTarball } = require('../src/packaging/archive');
const { createStandaloneCorePackage } = require('../src/packaging/extractCore');
const { runScript, resolveCorePathOption } = require('./lib/scriptCli');

const SCRIPT_NAME = 'pack-core';
const USAGE = [
  'Usage: node scripts/pack-core.js --core-path <path> [options]',
  '',
  'Extract the shared analysis core into a standalone package for packaging.',
  '',
  'Options:',
  '  --core-path <path>  Path to the shared analysis core entry or package root',
  '                      (defaults to NCA_NDA_CORE_PATH when omitted)',
  '  --out <dir>         Output package directory (default: dist/analysis-core)',
  '  --tarball <path>    Also write a deterministic package tarball',
  '  --force             Replace an existing output directory',
  '  --json              Print structured JSON output',
  '  --help, -h          Show this help',
  ''
].join('\n');

const SPECS = {
  'core-path': { key: 'corePath', type: 'string' },
  'out': { key: 'out', type: 'string' },
  'tarball': { key: 'tarball', type: 'string' },
  'force': { key: 'force', type: 'boolean' },
  'json': { key: 'json', type: 'boolean' }
};

function execute(flags, context) {
  const core = resolveCorePathOption(flags, context.env);
  const outDir = typeof flags.out === 'string' ? flags.out : 'dist/analysis-core';
  const result = createStandaloneCorePackage({
    corePath: core.path,
    outDir,
    cwd: context.cwd,
    overwrite: flags.force === true
  });

  let tarball = null;
  if (typeof flags.tarball === 'string') {
    const written = writePackageTarball(result.outDir, flags.tarball, { cwd: context.cwd });
    tarball = {
      path: written.tarballPath,
      bytes: written.bytes,
      sha256: written.sha256,
      fileCount: written.fileCount
    };
  }

  const data = {
    outDir: result.outDir,
    packageName: result.packageName,
    version: result.version,
    sourcePackage: result.sourcePackage,
    entry: result.mainRelative,
    coreEntry: result.entryRelative,
    shimmed: result.shimmed,
    licenseFile: result.licenseFile,
    requiresSourcePackageJson: result.requiresSourcePackageJson,
    fileCount: result.fileCount,
    manifestPath: result.manifestPath,
    packageJsonPath: result.packageJsonPath,
    corePathSource: core.source,
    tarball
  };
  const lines = [
    `Packed shared core ${result.packageName} ${result.version}`,
    `Source package: ${result.sourcePackage || '(unknown)'}`,
    `Core source: ${core.source}`,
    `Output: ${result.outDir}`,
    `Entry: ${result.mainRelative}`,
    `Files: ${result.fileCount}`,
    `Manifest: ${result.manifestPath}`
  ];
  if (tarball) {
    lines.push(`Tarball: ${tarball.path} (${tarball.bytes} bytes, sha256 ${tarball.sha256})`);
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
