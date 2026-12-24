#!/usr/bin/env node
'use strict';

const { writePackageTarball } = require('../src/packaging/archive');
const { createStandaloneBundle } = require('../src/packaging/bundle');
const { runScript, resolveCorePathOption } = require('./lib/scriptCli');

const SCRIPT_NAME = 'package-standalone';
const USAGE = [
  'Usage: node scripts/package-standalone.js --core-path <path> [options]',
  '',
  'Build a standalone NCA bundle with a vendored shared analysis core.',
  '',
  'Options:',
  '  --core-path <path>  Path to the shared analysis core entry or package root',
  '                      (defaults to NCA_NDA_CORE_PATH when omitted)',
  '  --out <dir>         Output bundle directory (default: dist/nirqoba-coding-assistance)',
  '  --tarball <path>    Also write a deterministic release tarball',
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
  const outDir = typeof flags.out === 'string' ? flags.out : 'dist/nirqoba-coding-assistance';
  const result = createStandaloneBundle({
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
    entryPath: result.entryPath,
    coreDir: result.coreDir,
    coreEntryPath: result.coreEntryPath,
    coreManifestPath: result.coreManifestPath,
    manifestPath: result.manifestPath,
    packageJsonPath: result.packageJsonPath,
    fileCount: result.fileCount,
    core: {
      name: result.core.packageName,
      version: result.core.version,
      sourcePackage: result.core.sourcePackage,
      entry: result.manifest.core.entry,
      coreEntry: result.manifest.core.coreEntry,
      shimmed: result.core.shimmed,
      requiresSourcePackageJson: result.core.requiresSourcePackageJson,
      licenseFile: result.manifest.core.licenseFile
    },
    corePathSource: core.source,
    tarball
  };
  const lines = [
    `Packaged standalone NCA ${result.packageName} ${result.version}`,
    `Runtime entry: ${result.entryPath}`,
    `Bundled core: ${result.core.packageName} ${result.core.version} (${result.manifest.core.entry})`,
    `Core source: ${core.source}`,
    `Output: ${result.outDir}`,
    `Files: ${result.fileCount}`,
    `Bundle manifest: ${result.manifestPath}`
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
