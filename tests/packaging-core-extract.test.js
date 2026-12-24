'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  CORE_MANIFEST_FILE,
  STANDALONE_CORE_NAME,
  resolveCoreEntry,
  findCorePackageRoot,
  createStandaloneCorePackage
} = require('../src/packaging/extractCore');
const { PackagingError } = require('../src/packaging/errors');
const { hashContent } = require('../src/packaging/util');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-extract-core-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function writeFile(root, relativePath, content) {
  const target = path.join(root, ...relativePath.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
  return target;
}

function makeFakeCorePackage(root, options = {}) {
  const pkg = {
    name: 'fake-nda',
    version: '1.2.3',
    license: options.includeLicense === false ? undefined : 'MIT',
    engines: options.includeEngines === false ? undefined : { node: '>=20.0.0' },
    main: './src/extension.js',
    extraField: 'must-not-copy'
  };
  if (options.includeLicense === false) delete pkg.license;
  if (options.includeEngines === false) delete pkg.engines;
  writeFile(root, 'package.json', `${JSON.stringify(pkg, null, 2)}\n`);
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
  writeFile(root, 'tests/extension.test.js', "require('vscode');\n");
  if (options.includeLicense !== false) {
    writeFile(root, 'LICENSE', 'MIT License\n');
  }
  return root;
}

test('createStandaloneCorePackage extracts only the pure core closure deterministically', (t) => {
  const dir = tempDir(t);
  const sourceRoot = makeFakeCorePackage(path.join(dir, 'source'));
  const firstOut = path.join(dir, 'dist', 'core-a');
  const secondOut = path.join(dir, 'dist', 'core-b');

  const first = createStandaloneCorePackage({ corePath: sourceRoot, outDir: firstOut });
  assert.equal(first.outDir, firstOut);
  assert.equal(first.packageName, STANDALONE_CORE_NAME);
  assert.equal(first.version, '1.2.3');
  assert.equal(first.sourcePackage, 'fake-nda');
  assert.equal(first.requiresSourcePackageJson, true);
  assert.equal(first.entryRelative, 'src/index.js');
  assert.equal(first.mainRelative, 'src/index.js');
  assert.equal(first.shimmed, false);
  assert.equal(first.licenseFile, 'LICENSE');

  const manifest = JSON.parse(fs.readFileSync(first.manifestPath, 'utf8'));
  assert.deepEqual(manifest, first.manifest);
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.name, STANDALONE_CORE_NAME);
  assert.equal(manifest.version, '1.2.3');
  assert.equal(manifest.entry, 'src/index.js');
  assert.equal(manifest.coreEntry, 'src/index.js');
  assert.equal(manifest.sourcePackage, 'fake-nda');
  assert.equal(manifest.requiresSourcePackageJson, true);

  const paths = manifest.files.map((file) => file.path);
  assert.deepEqual(paths, [
    'LICENSE',
    'package.json',
    'src/core/analysisCore.js',
    'src/data.json',
    'src/index.js',
    'src/lib/util.js',
    'src/workspace/index.js'
  ]);
  assert.equal(paths.includes('src/extension.js'), false);
  assert.equal(paths.includes('tests/extension.test.js'), false);
  assert.equal(paths.includes(CORE_MANIFEST_FILE), false);
  assert.equal(first.fileCount, paths.length);
  for (const file of manifest.files) {
    const target = path.join(firstOut, ...file.path.split('/'));
    const content = fs.readFileSync(target);
    assert.equal(content.length, file.bytes);
    assert.equal(hashContent(content), file.sha256);
  }

  const generatedPackage = JSON.parse(fs.readFileSync(path.join(firstOut, 'package.json'), 'utf8'));
  assert.deepEqual(generatedPackage, {
    name: STANDALONE_CORE_NAME,
    version: '1.2.3',
    description: 'Standalone extraction of the Shared Nirqoba Analysis Core for Nirqoba Coding Assistance (NCA).',
    license: 'MIT',
    main: 'src/index.js',
    engines: { node: '>=20.0.0' }
  });

  const loaded = require(path.join(firstOut, 'src', 'index.js'));
  assert.equal(loaded.core.version, '1.2.3');
  assert.equal(loaded.workspace.data.mode, 'standalone');

  const second = createStandaloneCorePackage({ corePath: sourceRoot, outDir: secondOut });
  assert.equal(
    fs.readFileSync(second.manifestPath, 'utf8'),
    fs.readFileSync(first.manifestPath, 'utf8')
  );
  assert.equal(fs.existsSync(path.join(firstOut, 'index.js')), false);
});

test('createStandaloneCorePackage adds a root shim for non-canonical entry paths', (t) => {
  const dir = tempDir(t);
  const sourceRoot = makeFakeCorePackage(path.join(dir, 'source'));
  const outDir = path.join(dir, 'out');
  const result = createStandaloneCorePackage({
    corePath: path.join(sourceRoot, 'src', 'core', 'analysisCore.js'),
    outDir
  });
  assert.equal(result.entryRelative, 'src/core/analysisCore.js');
  assert.equal(result.mainRelative, 'index.js');
  assert.equal(result.shimmed, true);
  assert.equal(result.manifest.entry, 'index.js');
  assert.equal(result.manifest.coreEntry, 'src/core/analysisCore.js');
  const shim = fs.readFileSync(path.join(outDir, 'index.js'), 'utf8');
  assert.equal(shim, "'use strict';\n\nmodule.exports = require(\"./src/core/analysisCore.js\");\n");
  const loaded = require(path.join(outDir, 'index.js'));
  assert.equal(loaded.version, '1.2.3');
});

test('createStandaloneCorePackage falls back to default metadata without license or engines', (t) => {
  const dir = tempDir(t);
  const sourceRoot = makeFakeCorePackage(path.join(dir, 'source'), {
    includeLicense: false,
    includeEngines: false
  });
  const outDir = path.join(dir, 'out');
  const result = createStandaloneCorePackage({ corePath: sourceRoot, outDir, packageName: '@nirqoba/custom-core' });
  assert.equal(result.packageName, '@nirqoba/custom-core');
  assert.equal(result.licenseFile, null);
  assert.equal(result.manifest.name, '@nirqoba/custom-core');
  const generatedPackage = JSON.parse(fs.readFileSync(path.join(outDir, 'package.json'), 'utf8'));
  assert.equal(generatedPackage.license, 'UNLICENSED');
  assert.equal(generatedPackage.engines.node, '>=20.0.0');
  assert.equal(result.manifest.files.some((file) => file.path === 'LICENSE'), false);
});

test('createStandaloneCorePackage wraps resolution and source metadata failures', (t) => {
  const dir = tempDir(t);
  assert.throws(
    () => createStandaloneCorePackage({ corePath: path.join(dir, 'missing.js'), outDir: path.join(dir, 'out') }),
    (error) => error instanceof PackagingError && error.code === 'NCA_PACKAGE_CORE_NOT_FOUND'
  );
  assert.throws(
    () => resolveCoreEntry(''),
    (error) => error instanceof TypeError
  );
  assert.throws(
    () => createStandaloneCorePackage({ corePath: '', outDir: path.join(dir, 'out') }),
    (error) => error instanceof TypeError
  );
  assert.throws(
    () => createStandaloneCorePackage({ corePath: path.join(dir, 'x'), outDir: '' }),
    (error) => error instanceof TypeError
  );

  const noPackageDir = path.join(dir, 'no-package');
  fs.mkdirSync(noPackageDir, { recursive: true });
  const standalone = writeFile(noPackageDir, 'index.js', 'module.exports = {};\n');
  assert.throws(
    () => createStandaloneCorePackage({ corePath: standalone, outDir: path.join(dir, 'out-nopkg') }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_SOURCE_INVALID'
      && error.details.reason === 'missing-package-json'
  );

  const sourceRoot = makeFakeCorePackage(path.join(dir, 'source'));
  const packageJsonPath = path.join(sourceRoot, 'package.json');
  assert.throws(
    () => createStandaloneCorePackage({ corePath: packageJsonPath, outDir: path.join(dir, 'out-pack') }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_SOURCE_INVALID'
      && error.details.reason === 'entry-is-manifest'
  );

  const missingVersionRoot = path.join(dir, 'missing-version');
  writeFile(missingVersionRoot, 'package.json', '{"name":"broken"}\n');
  writeFile(missingVersionRoot, 'index.js', 'module.exports = {};\n');
  assert.throws(
    () => createStandaloneCorePackage({ corePath: missingVersionRoot, outDir: path.join(dir, 'out-version') }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_SOURCE_INVALID'
      && error.details.reason === 'missing-version'
  );

  const badJsonRoot = path.join(dir, 'bad-json');
  writeFile(badJsonRoot, 'package.json', '{not json\n');
  writeFile(badJsonRoot, 'index.js', 'module.exports = {};\n');
  assert.throws(
    () => createStandaloneCorePackage({ corePath: badJsonRoot, outDir: path.join(dir, 'out-json') }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_SOURCE_INVALID'
      && error.details.reason === 'invalid-package-json'
  );
});

test('createStandaloneCorePackage enforces output safety and overwrite behavior', (t) => {
  const dir = tempDir(t);
  const sourceRoot = makeFakeCorePackage(path.join(dir, 'source'));

  assert.throws(
    () => createStandaloneCorePackage({ corePath: sourceRoot, outDir: path.join(sourceRoot, 'dist') }),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_OUTPUT_INVALID'
      && error.details.reason === 'output-inside-source'
  );
  assert.equal(fs.existsSync(path.join(sourceRoot, 'dist')), false);

  const outDir = path.join(dir, 'out');
  fs.mkdirSync(outDir);
  fs.writeFileSync(path.join(outDir, 'stale.txt'), 'old\n');
  assert.throws(
    () => createStandaloneCorePackage({ corePath: sourceRoot, outDir }),
    (error) => error instanceof PackagingError && error.code === 'NCA_PACKAGE_OUTPUT_EXISTS'
  );
  assert.equal(fs.existsSync(path.join(outDir, 'stale.txt')), true);

  const replaced = createStandaloneCorePackage({ corePath: sourceRoot, outDir, overwrite: true });
  assert.equal(replaced.outDir, outDir);
  assert.equal(fs.existsSync(path.join(outDir, 'stale.txt')), false);
  assert.equal(fs.existsSync(path.join(outDir, CORE_MANIFEST_FILE)), true);
  assert.deepEqual(
    findCorePackageRoot(path.join(sourceRoot, 'src', 'index.js')).rootDir,
    sourceRoot
  );
});
