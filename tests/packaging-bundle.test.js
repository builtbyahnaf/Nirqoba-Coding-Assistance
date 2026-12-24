'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  BUNDLE_MANIFEST_FILE,
  BUNDLED_CORE_DIR,
  RUNTIME_ENTRY,
  createStandaloneBundle
} = require('../src/packaging/bundle');
const { CORE_MANIFEST_FILE, STANDALONE_CORE_NAME } = require('../src/packaging/extractCore');
const { PackagingError } = require('../src/packaging/errors');
const { hashContent } = require('../src/packaging/util');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-bundle-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function writeFile(root, relativePath, content) {
  const target = path.join(root, ...relativePath.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
  return target;
}

function makeFakeCorePackage(root) {
  writeFile(root, 'package.json', `${JSON.stringify({
    name: 'fake-nda',
    version: '1.2.3',
    license: 'MIT',
    engines: { node: '>=20.0.0' },
    main: './src/extension.js'
  }, null, 2)}\n`);
  writeFile(root, 'src/index.js', [
    "'use strict';",
    "const core = require('./core/analysisCore');",
    "const workspace = require('./workspace');",
    'module.exports = { core, workspace };',
    ''
  ].join('\n'));
  writeFile(root, 'src/core/analysisCore.js', [
    "'use strict';",
    "const pkg = require('../../package.json');",
    "const util = require('../lib/util');",
    'module.exports = { version: pkg.version, util };',
    ''
  ].join('\n'));
  writeFile(root, 'src/lib/util.js', "'use strict';\nmodule.exports = { value: 1 };\n");
  writeFile(root, 'src/workspace/index.js', [
    "'use strict';",
    "const util = require('../lib/util');",
    "const data = require('../data.json');",
    'module.exports = { util, data };',
    ''
  ].join('\n'));
  writeFile(root, 'src/data.json', '{"mode":"standalone"}\n');
  writeFile(root, 'src/extension.js', "require('vscode');\nmodule.exports = {};\n");
  writeFile(root, 'LICENSE', 'MIT License\n');
  return root;
}

function makeFakeCliPackage(root, packageOverrides = {}) {
  const pkg = {
    name: 'demo-cli',
    version: '0.9.0',
    description: 'Demo CLI.',
    license: 'MIT',
    main: 'src/index.js',
    bin: { demo: 'bin/cli.js' },
    exports: { '.': './src/index.js', './package.json': './package.json' },
    files: ['bin', 'src', 'vendor', 'README.md', 'LICENSE'],
    engines: { node: '>=20.0.0' },
    keywords: ['demo', 'cli'],
    scripts: { test: 'node --test' },
    devDependencies: { pretend: '1.0.0' },
    ...packageOverrides
  };
  writeFile(root, 'package.json', `${JSON.stringify(pkg, null, 2)}\n`);
  writeFile(root, RUNTIME_ENTRY, [
    '#!/usr/bin/env node',
    "'use strict';",
    "console.log(require('../src/index').name);",
    ''
  ].join('\n'));
  writeFile(root, 'src/index.js', [
    "'use strict';",
    "const greeting = require('./lib/greeting');",
    "module.exports = { name: 'demo-cli', greet: greeting.greet };",
    ''
  ].join('\n'));
  writeFile(root, 'src/lib/greeting.js', "'use strict';\nmodule.exports = { greet: () => 'hello' };\n");
  writeFile(root, 'README.md', '# Demo CLI\n');
  writeFile(root, 'LICENSE', 'MIT License\n');
  writeFile(root, 'tests/extension.test.js', "require('vscode');\n");
  writeFile(root, 'NOTES.txt', 'not listed in package files\n');
  return root;
}

test('createStandaloneBundle builds a deterministic layout with a vendored core and metadata', (t) => {
  const dir = tempDir(t);
  const cliRoot = makeFakeCliPackage(path.join(dir, 'cli'));
  const coreRoot = makeFakeCorePackage(path.join(dir, 'core'));
  const firstOut = path.join(dir, 'dist', 'bundle-a');
  const secondOut = path.join(dir, 'dist', 'bundle-b');

  const first = createStandaloneBundle({
    corePath: coreRoot,
    outDir: firstOut,
    packageRoot: cliRoot
  });
  assert.equal(first.outDir, firstOut);
  assert.equal(first.packageName, 'demo-cli');
  assert.equal(first.version, '0.9.0');
  assert.equal(first.entryPath, path.join(firstOut, 'bin', 'nca.js'));
  assert.equal(first.coreDir, path.join(firstOut, ...BUNDLED_CORE_DIR.split('/')));
  assert.equal(first.coreEntryPath, path.join(first.coreDir, 'src', 'index.js'));
  assert.equal(first.coreManifestPath, path.join(first.coreDir, CORE_MANIFEST_FILE));
  assert.equal(first.core.packageName, STANDALONE_CORE_NAME);
  assert.equal(first.core.version, '1.2.3');
  assert.equal(first.core.sourcePackage, 'fake-nda');
  assert.equal(first.core.shimmed, false);

  for (const relativePath of [
    RUNTIME_ENTRY,
    'package.json',
    BUNDLE_MANIFEST_FILE,
    'README.md',
    'LICENSE',
    'src/index.js',
    'src/lib/greeting.js',
    `${BUNDLED_CORE_DIR}/package.json`,
    `${BUNDLED_CORE_DIR}/${CORE_MANIFEST_FILE}`,
    `${BUNDLED_CORE_DIR}/src/index.js`,
    `${BUNDLED_CORE_DIR}/LICENSE`
  ]) {
    assert.equal(fs.existsSync(path.join(firstOut, ...relativePath.split('/'))), true, relativePath);
  }
  for (const excluded of [
    'tests/extension.test.js',
    'NOTES.txt',
    `${BUNDLED_CORE_DIR}/src/extension.js`
  ]) {
    assert.equal(fs.existsSync(path.join(firstOut, ...excluded.split('/'))), false, excluded);
  }

  const generatedPackage = JSON.parse(fs.readFileSync(first.packageJsonPath, 'utf8'));
  assert.deepEqual(generatedPackage, {
    name: 'demo-cli',
    version: '0.9.0',
    description: 'Demo CLI.',
    license: 'MIT',
    main: 'src/index.js',
    bin: { demo: 'bin/cli.js' },
    exports: { '.': './src/index.js', './package.json': './package.json' },
    files: ['bin', 'src', 'README.md', 'LICENSE', 'vendor'],
    engines: { node: '>=20.0.0' },
    keywords: ['demo', 'cli']
  });
  assert.equal('scripts' in generatedPackage, false);
  assert.equal('devDependencies' in generatedPackage, false);
  assert.equal('dependencies' in generatedPackage, false);

  const manifest = JSON.parse(fs.readFileSync(first.manifestPath, 'utf8'));
  assert.deepEqual(manifest, first.manifest);
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.name, 'demo-cli');
  assert.equal(manifest.version, '0.9.0');
  assert.equal(manifest.entry, RUNTIME_ENTRY);
  assert.deepEqual(manifest.core, {
    name: STANDALONE_CORE_NAME,
    version: '1.2.3',
    path: BUNDLED_CORE_DIR,
    entry: `${BUNDLED_CORE_DIR}/src/index.js`,
    coreEntry: `${BUNDLED_CORE_DIR}/src/index.js`,
    sourcePackage: 'fake-nda',
    requiresSourcePackageJson: true,
    licenseFile: `${BUNDLED_CORE_DIR}/LICENSE`,
    manifest: `${BUNDLED_CORE_DIR}/${CORE_MANIFEST_FILE}`
  });
  assert.deepEqual(manifest.files.map((file) => file.path), [
    'LICENSE',
    'README.md',
    'bin/nca.js',
    'package.json',
    'src/index.js',
    'src/lib/greeting.js',
    `${BUNDLED_CORE_DIR}/LICENSE`,
    `${BUNDLED_CORE_DIR}/${CORE_MANIFEST_FILE}`,
    `${BUNDLED_CORE_DIR}/package.json`,
    `${BUNDLED_CORE_DIR}/src/core/analysisCore.js`,
    `${BUNDLED_CORE_DIR}/src/data.json`,
    `${BUNDLED_CORE_DIR}/src/index.js`,
    `${BUNDLED_CORE_DIR}/src/lib/util.js`,
    `${BUNDLED_CORE_DIR}/src/workspace/index.js`
  ]);
  assert.equal(manifest.files.some((file) => file.path === BUNDLE_MANIFEST_FILE), false);
  assert.equal(first.fileCount, manifest.files.length);
  for (const file of manifest.files) {
    const content = fs.readFileSync(path.join(firstOut, ...file.path.split('/')));
    assert.equal(content.length, file.bytes, file.path);
    assert.equal(hashContent(content), file.sha256, file.path);
  }

  const bundledRuntime = require(path.join(firstOut, 'src', 'index.js'));
  assert.equal(bundledRuntime.greet(), 'hello');
  const bundledCore = require(first.coreEntryPath);
  assert.equal(bundledCore.core.version, '1.2.3');
  assert.equal(bundledCore.workspace.data.mode, 'standalone');
  const coreManifest = JSON.parse(fs.readFileSync(first.coreManifestPath, 'utf8'));
  assert.equal(coreManifest.name, STANDALONE_CORE_NAME);
  assert.equal(coreManifest.files.every((file) => file.path !== CORE_MANIFEST_FILE), true);

  const second = createStandaloneBundle({
    corePath: coreRoot,
    outDir: secondOut,
    packageRoot: cliRoot
  });
  assert.equal(fs.readFileSync(second.manifestPath, 'utf8'), fs.readFileSync(first.manifestPath, 'utf8'));
  assert.equal(fs.readFileSync(second.packageJsonPath, 'utf8'), fs.readFileSync(first.packageJsonPath, 'utf8'));
  assert.equal(fs.readFileSync(second.coreManifestPath, 'utf8'), fs.readFileSync(first.coreManifestPath, 'utf8'));
});

test('createStandaloneBundle supports shimmed core entries and minimal CLI metadata defaults', (t) => {
  const dir = tempDir(t);
  const cliRoot = path.join(dir, 'minimal-cli');
  writeFile(cliRoot, 'package.json', `${JSON.stringify({
    name: 'minimal-cli',
    version: '1.0.0',
    files: ['bin']
  }, null, 2)}\n`);
  writeFile(cliRoot, RUNTIME_ENTRY, '#!/usr/bin/env node\n');

  const coreRoot = path.join(dir, 'custom-core');
  writeFile(coreRoot, 'package.json', '{"name":"custom-core","version":"2.0.0"}\n');
  writeFile(coreRoot, 'lib/engine.js', [
    "'use strict';",
    "const data = require('./data.json');",
    'module.exports = { data };',
    ''
  ].join('\n'));
  writeFile(coreRoot, 'lib/data.json', '{"mode":"shimmed"}\n');

  const outDir = path.join(dir, 'bundle');
  const result = createStandaloneBundle({
    corePath: path.join(coreRoot, 'lib', 'engine.js'),
    outDir,
    packageRoot: cliRoot
  });
  assert.equal(result.core.shimmed, true);
  assert.equal(result.core.entryRelative, 'lib/engine.js');
  assert.equal(result.core.mainRelative, 'index.js');
  assert.equal(result.coreEntryPath, path.join(result.coreDir, 'index.js'));
  assert.equal(result.manifest.core.entry, `${BUNDLED_CORE_DIR}/index.js`);
  assert.equal(result.manifest.core.coreEntry, `${BUNDLED_CORE_DIR}/lib/engine.js`);
  assert.equal(result.manifest.core.licenseFile, null);
  assert.equal(require(path.join(result.coreDir, 'index.js')).data.mode, 'shimmed');

  const generatedPackage = JSON.parse(fs.readFileSync(result.packageJsonPath, 'utf8'));
  assert.deepEqual(generatedPackage, {
    name: 'minimal-cli',
    version: '1.0.0',
    license: 'UNLICENSED',
    main: 'src/index.js',
    bin: { nca: 'bin/nca.js' },
    files: ['bin', 'vendor']
  });
  assert.equal(fs.existsSync(path.join(result.coreDir, 'index.js')), true);
});

test('createStandaloneBundle validates CLI package metadata and runtime dependencies', (t) => {
  const dir = tempDir(t);
  const coreRoot = makeFakeCorePackage(path.join(dir, 'core'));

  assert.throws(
    () => createStandaloneBundle({ corePath: coreRoot, outDir: '' }),
    (error) => error instanceof TypeError
  );
  assert.throws(
    () => createStandaloneBundle({ corePath: coreRoot, outDir: path.join(dir, 'out'), packageRoot: '' }),
    (error) => error instanceof TypeError
  );
  assert.throws(
    () => createStandaloneBundle({ corePath: '', outDir: path.join(dir, 'out'), packageRoot: dir }),
    (error) => error instanceof TypeError
  );

  assert.throws(
    () => createStandaloneBundle({ corePath: coreRoot, outDir: path.join(dir, 'out'), packageRoot: path.join(dir, 'missing') }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_SOURCE_INVALID'
      && error.details.reason === 'missing-package-root'
  );

  const noPackageManifest = path.join(dir, 'no-package-json');
  fs.mkdirSync(noPackageManifest);
  assert.throws(
    () => createStandaloneBundle({ corePath: coreRoot, outDir: path.join(dir, 'out'), packageRoot: noPackageManifest }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_SOURCE_INVALID'
      && error.details.reason === 'missing-package-json'
  );

  const badJson = path.join(dir, 'bad-json');
  writeFile(badJson, 'package.json', '{not json\n');
  assert.throws(
    () => createStandaloneBundle({ corePath: coreRoot, outDir: path.join(dir, 'out'), packageRoot: badJson }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_SOURCE_INVALID'
      && error.details.reason === 'invalid-package-json'
  );

  const noName = path.join(dir, 'no-name');
  writeFile(noName, 'package.json', '{"version":"1.0.0","files":["bin"]}\n');
  assert.throws(
    () => createStandaloneBundle({ corePath: coreRoot, outDir: path.join(dir, 'out'), packageRoot: noName }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_SOURCE_INVALID'
      && error.details.reason === 'missing-name'
  );

  const noVersion = path.join(dir, 'no-version');
  writeFile(noVersion, 'package.json', '{"name":"x","files":["bin"]}\n');
  assert.throws(
    () => createStandaloneBundle({ corePath: coreRoot, outDir: path.join(dir, 'out'), packageRoot: noVersion }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_SOURCE_INVALID'
      && error.details.reason === 'missing-version'
  );

  const noFiles = path.join(dir, 'no-files');
  writeFile(noFiles, 'package.json', '{"name":"x","version":"1.0.0"}\n');
  assert.throws(
    () => createStandaloneBundle({ corePath: coreRoot, outDir: path.join(dir, 'out'), packageRoot: noFiles }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_SOURCE_INVALID'
      && error.details.reason === 'missing-files'
  );

  const badFilesEntry = path.join(dir, 'bad-files-entry');
  writeFile(badFilesEntry, 'package.json', '{"name":"x","version":"1.0.0","files":["../escape"]}\n');
  assert.throws(
    () => createStandaloneBundle({ corePath: coreRoot, outDir: path.join(dir, 'out'), packageRoot: badFilesEntry }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_SOURCE_INVALID'
      && error.details.reason === 'invalid-files-entry'
  );

  const emptyRuntime = path.join(dir, 'empty-runtime');
  writeFile(emptyRuntime, 'package.json', '{"name":"x","version":"1.0.0","files":["vendor","package.json"]}\n');
  assert.throws(
    () => createStandaloneBundle({ corePath: coreRoot, outDir: path.join(dir, 'out'), packageRoot: emptyRuntime }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_SOURCE_INVALID'
      && error.details.reason === 'empty-runtime-files'
  );

  const withDependencies = path.join(dir, 'with-deps');
  writeFile(withDependencies, 'package.json', `${JSON.stringify({
    name: 'dep-cli',
    version: '1.0.0',
    files: ['bin'],
    dependencies: { 'left-pad': '1.0.0' },
    optionalDependencies: { 'left-pad': '1.0.0', extra: '2.0.0' }
  })}\n`);
  writeFile(withDependencies, RUNTIME_ENTRY, '#!/usr/bin/env node\n');
  assert.throws(
    () => createStandaloneBundle({ corePath: coreRoot, outDir: path.join(dir, 'out'), packageRoot: withDependencies }),
    (error) => {
      if (!(error instanceof PackagingError)
        || error.code !== 'NCA_PACKAGE_SOURCE_INVALID'
        || error.details.reason !== 'runtime-dependencies-unsupported') {
        return false;
      }
      assert.deepEqual(error.details.dependencies, ['extra', 'left-pad']);
      return true;
    }
  );

  const missingListedFile = path.join(dir, 'missing-listed');
  writeFile(missingListedFile, 'package.json', `${JSON.stringify({
    name: 'missing-file',
    version: '1.0.0',
    files: ['bin', 'README.md']
  })}\n`);
  writeFile(missingListedFile, RUNTIME_ENTRY, '#!/usr/bin/env node\n');
  assert.throws(
    () => createStandaloneBundle({ corePath: coreRoot, outDir: path.join(dir, 'out'), packageRoot: missingListedFile }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_SOURCE_INVALID'
      && error.details.reason === 'missing-package-file'
      && error.details.path === 'README.md'
  );

  const missingCliEntry = path.join(dir, 'missing-cli-entry');
  writeFile(missingCliEntry, 'package.json', '{"name":"x","version":"1.0.0","files":["README.md"]}\n');
  writeFile(missingCliEntry, 'README.md', '# x\n');
  writeFile(missingCliEntry, RUNTIME_ENTRY, '#!/usr/bin/env node\n');
  assert.throws(
    () => createStandaloneBundle({ corePath: coreRoot, outDir: path.join(dir, 'out'), packageRoot: missingCliEntry }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_SOURCE_INVALID'
      && error.details.reason === 'missing-cli-entry'
  );

  const duplicateRuntime = path.join(dir, 'duplicate-runtime');
  writeFile(duplicateRuntime, 'package.json', `${JSON.stringify({
    name: 'dup',
    version: '1.0.0',
    files: ['bin', 'bin/nca.js']
  })}\n`);
  writeFile(duplicateRuntime, RUNTIME_ENTRY, '#!/usr/bin/env node\n');
  assert.throws(
    () => createStandaloneBundle({ corePath: coreRoot, outDir: path.join(dir, 'out'), packageRoot: duplicateRuntime }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_SOURCE_INVALID'
      && error.details.reason === 'duplicate-package-file'
  );

  const cliRoot = makeFakeCliPackage(path.join(dir, 'cli'));
  assert.throws(
    () => createStandaloneBundle({
      corePath: path.join(dir, 'missing-core.js'),
      outDir: path.join(dir, 'out'),
      packageRoot: cliRoot
    }),
    (error) => error instanceof PackagingError && error.code === 'NCA_PACKAGE_CORE_NOT_FOUND'
  );
});

test('createStandaloneBundle enforces output containment and overwrite safety', (t) => {
  const dir = tempDir(t);
  const cliRoot = makeFakeCliPackage(path.join(dir, 'cli'));
  const coreRoot = makeFakeCorePackage(path.join(dir, 'core'));

  assert.throws(
    () => createStandaloneBundle({
      corePath: coreRoot,
      outDir: path.join(cliRoot, 'src', 'build'),
      packageRoot: cliRoot
    }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_OUTPUT_INVALID'
      && error.details.reason === 'output-inside-runtime'
  );
  assert.equal(fs.existsSync(path.join(cliRoot, 'src', 'build')), false);

  assert.throws(
    () => createStandaloneBundle({
      corePath: coreRoot,
      outDir: path.join(coreRoot, 'dist'),
      packageRoot: cliRoot
    }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_OUTPUT_INVALID'
      && error.details.reason === 'output-inside-core-source'
  );
  assert.equal(fs.existsSync(path.join(coreRoot, 'dist')), false);

  assert.throws(
    () => createStandaloneBundle({
      corePath: coreRoot,
      outDir: dir,
      packageRoot: cliRoot
    }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_OUTPUT_INVALID'
      && error.details.reason === 'output-contains-core-source'
  );
  assert.equal(fs.existsSync(coreRoot), true);
  assert.equal(fs.existsSync(cliRoot), true);

  assert.throws(
    () => createStandaloneBundle({
      corePath: coreRoot,
      outDir: cliRoot,
      packageRoot: cliRoot
    }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_OUTPUT_INVALID'
      && error.details.reason === 'output-contains-source'
  );

  const outDir = path.join(dir, 'bundle');
  fs.mkdirSync(outDir);
  fs.writeFileSync(path.join(outDir, 'sentinel.txt'), 'keep\n');
  assert.throws(
    () => createStandaloneBundle({ corePath: coreRoot, outDir, packageRoot: cliRoot }),
    (error) => error instanceof PackagingError && error.code === 'NCA_PACKAGE_OUTPUT_EXISTS'
  );
  assert.equal(fs.readFileSync(path.join(outDir, 'sentinel.txt'), 'utf8'), 'keep\n');

  const replaced = createStandaloneBundle({
    corePath: coreRoot,
    outDir,
    packageRoot: cliRoot,
    overwrite: true
  });
  assert.equal(replaced.outDir, outDir);
  assert.equal(fs.existsSync(path.join(outDir, 'sentinel.txt')), false);
  assert.equal(fs.existsSync(replaced.manifestPath), true);
});
