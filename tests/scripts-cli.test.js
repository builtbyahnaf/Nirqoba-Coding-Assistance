'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { PackagingError } = require('../src/packaging/errors');
const {
  UsageError,
  parseScriptArgs,
  resolveCorePathOption,
  normalizeScriptError,
  runScript
} = require('../scripts/lib/scriptCli');

function captureStream() {
  let text = '';
  return {
    write(chunk) {
      text += String(chunk);
    },
    read() {
      return text;
    }
  };
}

function runWith(argv, execute, options = {}) {
  const stdout = captureStream();
  const stderr = captureStream();
  const status = runScript({
    scriptName: 'demo-script',
    usage: 'Usage: demo-script [options]\n',
    specs: {
      'name': { key: 'name', type: 'string' },
      'force': { key: 'force', type: 'boolean' },
      'json': { key: 'json', type: 'boolean' }
    },
    execute,
    argv,
    env: options.env || {},
    cwd: options.cwd || 'C:\\demo',
    stdout,
    stderr
  });
  return { status, stdout: stdout.read(), stderr: stderr.read() };
}

test('parseScriptArgs handles string and boolean flags deterministically', () => {
  const specs = {
    'core-path': { key: 'corePath', type: 'string' },
    'out': { key: 'out', type: 'string' },
    'force': { key: 'force', type: 'boolean' },
    'json': { key: 'json', type: 'boolean' }
  };
  assert.deepEqual(
    parseScriptArgs(['--core-path', 'core.js', '--out=dist/out', '--force', '--json=false'], specs),
    { corePath: 'core.js', out: 'dist/out', force: true, json: false }
  );
  assert.deepEqual(parseScriptArgs([], specs), {});
  assert.deepEqual(parseScriptArgs(['--help'], specs), { help: true });
  assert.throws(() => parseScriptArgs('not-array', specs), (error) => error instanceof TypeError);
  assert.throws(() => parseScriptArgs(['--core-path'], specs), (error) => error instanceof UsageError);
  assert.throws(() => parseScriptArgs(['--out', '--json'], specs), (error) => error instanceof UsageError);
  assert.throws(() => parseScriptArgs(['--out='], specs), (error) => error instanceof UsageError);
  assert.throws(() => parseScriptArgs(['--force=maybe'], specs), (error) => error instanceof UsageError);
  assert.throws(() => parseScriptArgs(['--help=true'], specs), (error) => error instanceof UsageError);
  assert.throws(() => parseScriptArgs(['--unknown'], specs), (error) => error instanceof UsageError);
  assert.throws(() => parseScriptArgs(['positional'], specs), (error) => error instanceof UsageError);
});

test('resolveCorePathOption prioritizes the explicit option over the environment', () => {
  assert.deepEqual(
    resolveCorePathOption({ corePath: '  explicit.js  ' }, { NCA_NDA_CORE_PATH: 'env.js' }),
    { path: 'explicit.js', source: 'option' }
  );
  assert.deepEqual(
    resolveCorePathOption({}, { NCA_NDA_CORE_PATH: '  env.js  ' }),
    { path: 'env.js', source: 'env' }
  );
  assert.throws(
    () => resolveCorePathOption({}, { NCA_NDA_CORE_PATH: '   ' }),
    (error) => error instanceof UsageError && /NCA_NDA_CORE_PATH/.test(error.message)
  );
});

test('normalizeScriptError preserves structured packaging and usage errors', () => {
  const packaging = new PackagingError('failed', { code: 'NCA_PACKAGE_X', details: { path: 'x' } });
  assert.deepEqual(normalizeScriptError(packaging), {
    code: 'NCA_PACKAGE_X',
    message: 'failed',
    details: { path: 'x' }
  });
  assert.deepEqual(normalizeScriptError(new UsageError('bad')), {
    code: 'NCA_SCRIPT_USAGE',
    message: 'bad',
    details: null
  });
  assert.deepEqual(normalizeScriptError('plain'), {
    code: 'NCA_SCRIPT_ERROR',
    message: 'plain',
    details: null
  });
});

test('runScript handles help, success, JSON output, usage errors, and failures', () => {
  const help = runWith(['--help'], () => ({ data: {}, human: 'unused\n' }));
  assert.equal(help.status, 0);
  assert.equal(help.stdout, 'Usage: demo-script [options]\n');
  assert.equal(help.stderr, '');

  const human = runWith(['--name', 'demo'], (flags, context) => ({
    data: { name: flags.name },
    human: `hello ${flags.name} from ${context.cwd}\n`
  }));
  assert.equal(human.status, 0);
  assert.equal(human.stdout, 'hello demo from C:\\demo\n');
  assert.equal(human.stderr, '');

  const json = runWith(['--name=demo', '--json'], (flags) => ({ data: { name: flags.name } }));
  assert.equal(json.status, 0);
  assert.deepEqual(JSON.parse(json.stdout), {
    ok: true,
    script: 'demo-script',
    data: { name: 'demo' }
  });
  assert.equal(json.stderr, '');

  const jsonUsage = runWith(['--unknown', '--json'], () => ({ data: {} }));
  assert.equal(jsonUsage.status, 2);
  assert.equal(jsonUsage.stderr, '');
  const parsedUsage = JSON.parse(jsonUsage.stdout);
  assert.equal(parsedUsage.ok, false);
  assert.equal(parsedUsage.script, 'demo-script');
  assert.equal(parsedUsage.error.code, 'NCA_SCRIPT_USAGE');
  assert.match(parsedUsage.error.message, /Unknown option: --unknown/);

  const humanUsage = runWith(['--unknown'], () => ({ data: {} }));
  assert.equal(humanUsage.status, 2);
  assert.equal(humanUsage.stdout, '');
  assert.match(humanUsage.stderr, /demo-script: Unknown option: --unknown/);
  assert.match(humanUsage.stderr, /demo-script --help/);

  const usageInExecute = runWith([], () => {
    throw new UsageError('needs a thing');
  });
  assert.equal(usageInExecute.status, 2);
  assert.match(usageInExecute.stderr, /needs a thing/);

  const failure = runWith([], () => {
    throw new PackagingError('broken', { code: 'NCA_PACKAGE_FAIL', details: { reason: 'test' } });
  });
  assert.equal(failure.status, 1);
  assert.equal(failure.stdout, '');
  assert.equal(failure.stderr, 'demo-script: broken\n');

  const jsonFailure = runWith(['--json'], () => {
    throw new PackagingError('broken', { code: 'NCA_PACKAGE_FAIL', details: { reason: 'test' } });
  });
  assert.equal(jsonFailure.status, 1);
  assert.equal(jsonFailure.stderr, '');
  assert.deepEqual(JSON.parse(jsonFailure.stdout), {
    ok: false,
    script: 'demo-script',
    error: {
      code: 'NCA_PACKAGE_FAIL',
      message: 'broken',
      details: { reason: 'test' }
    }
  });

  const jsonUsageInExecute = runWith(['--json'], () => {
    throw new UsageError('needs a thing');
  });
  assert.equal(jsonUsageInExecute.status, 2);
  assert.equal(jsonUsageInExecute.stderr, '');
  assert.equal(JSON.parse(jsonUsageInExecute.stdout).error.code, 'NCA_SCRIPT_USAGE');
});
