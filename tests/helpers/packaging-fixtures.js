'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function tempDir(t, prefix = 'nca-packaging-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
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

function cleanEnv(extra = {}) {
  const env = {};
  for (const key of Object.keys(process.env)) {
    const upper = key.toUpperCase();
    if (upper === 'NCA_NDA_CORE_PATH' || upper === 'NODE_PATH') continue;
    env[key] = process.env[key];
  }
  for (const key of Object.keys(extra)) {
    env[key] = extra[key];
  }
  return env;
}

function runScriptFile(relativeScriptPath, args = [], options = {}) {
  const scriptPath = path.join(REPO_ROOT, ...relativeScriptPath.split('/'));
  const result = spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: options.cwd || REPO_ROOT,
    env: options.env || cleanEnv(),
    encoding: 'utf8',
    windowsHide: true
  });
  return {
    status: result.status,
    signal: result.signal,
    stdout: typeof result.stdout === 'string' ? result.stdout : '',
    stderr: typeof result.stderr === 'string' ? result.stderr : '',
    error: result.error
  };
}

module.exports = {
  REPO_ROOT,
  tempDir,
  writeFile,
  makeFakeCorePackage,
  cleanEnv,
  runScriptFile
};
