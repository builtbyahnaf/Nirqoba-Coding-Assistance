'use strict';

const { CoreError, normalizeError } = require('../cli/errors');
const { EXIT_CODES } = require('../cli/exitCodes');
const { createCoreAdapter } = require('../core/adapter');
const { getToolInfo } = require('../version');
const { buildSuccessEnvelope } = require('../format/envelope');
const { writeJson } = require('../format/json');

const name = 'doctor';
const summary = 'Check runtime, shared-core resolution, and available capabilities.';
const usage = 'nca doctor [options]';
const description = 'Verifies that Node.js meets the minimum version and that the shared analysis core can be resolved, loaded, and validated. Reports a structured health report; exits 4 when unhealthy.';
const options = [];
const examples = ['nca doctor', 'nca doctor --format json --pretty'];

function parseNodeMajor(version) {
  const match = /^v?(\d+)/.exec(String(version || ''));
  return match ? Number(match[1]) : null;
}

/**
 * Executes the doctor command and returns a structured health report.
 *
 * @param {{
 *   global: { format: string, pretty: boolean, color: boolean, quiet: boolean, corePath: string | null },
 *   io: object,
 *   env?: Record<string, string | undefined>,
 *   cwd?: string
 * }} context
 * @returns {{ exitCode: number }}
 */
function execute(context) {
  const { global, io } = context;
  const env = context.env || process.env;
  const cwd = context.cwd || process.cwd();

  const nodeMajor = parseNodeMajor(process.versions.node);
  const nodeOk = nodeMajor !== null && nodeMajor >= 20;
  const checks = [
    {
      name: 'node',
      ok: nodeOk,
      detail: nodeOk ? `Node ${process.version} satisfies >=20.0.0.` : `Node ${process.version} does not satisfy >=20.0.0.`
    }
  ];

  let coreReport;
  let healthy = nodeOk;

  try {
    const adapter = createCoreAdapter({ corePath: global.corePath || null, env, cwd });
    const capabilities = adapter.capabilities();
    const capabilityEntries = Object.keys(capabilities).map((key) => ({ name: key, ok: Boolean(capabilities[key]) }));
    const allCapabilitiesOk = capabilityEntries.every((entry) => entry.ok);
    coreReport = {
      resolved: true,
      entryPath: adapter.entryPath,
      source: adapter.source,
      metadata: adapter.metadata(),
      capabilities,
      error: null
    };
    checks.push({
      name: 'core',
      ok: true,
      detail: `Resolved via ${adapter.source}: schemaVersion ${adapter.metadata().schemaVersion}, languageVersion ${adapter.metadata().languageVersion}.`
    });
    checks.push({
      name: 'capabilities',
      ok: allCapabilitiesOk,
      detail: allCapabilitiesOk ? 'All required capabilities are available.' : 'One or more capabilities are missing.'
    });
    if (!allCapabilitiesOk) healthy = false;
  } catch (error) {
    const normalized = normalizeError(error);
    coreReport = {
      resolved: false,
      entryPath: null,
      source: null,
      metadata: null,
      capabilities: null,
      error: {
        code: normalized.code,
        kind: normalized.kind,
        message: normalized.message,
        details: normalized.details
      }
    };
    checks.push({
      name: 'core',
      ok: false,
      detail: `${normalized.code}: ${normalized.message}`
    });
    healthy = false;
  }

  const exitCode = healthy ? EXIT_CODES.OK : EXIT_CODES.CORE_ERROR;
  const data = {
    healthy,
    tool: getToolInfo(),
    runtime: {
      node: process.version,
      platform: process.platform,
      arch: process.arch
    },
    core: coreReport,
    checks
  };

  if (global.format === 'json') {
    const envelope = buildSuccessEnvelope({
      command: name,
      data,
      core: coreReport.metadata,
      exitCode
    });
    writeJson(io, envelope, { pretty: global.pretty });
  } else {
    const lines = [];
    lines.push(`NCA doctor: ${healthy ? 'healthy' : 'unhealthy'}`);
    lines.push(`tool: ${data.tool.displayName} ${data.tool.version}`);
    for (const check of checks) {
      lines.push(`${check.name}: ${check.ok ? 'ok' : 'FAILED'} - ${check.detail}`);
    }
    if (coreReport.resolved) {
      lines.push(`core entry: ${coreReport.entryPath}`);
      lines.push(`core source: ${coreReport.source}`);
      const capabilityNames = Object.keys(coreReport.capabilities || {});
      lines.push(`capabilities: ${capabilityNames.filter((key) => coreReport.capabilities[key]).join(', ') || 'none'}`);
    } else if (coreReport.error && coreReport.error.details && typeof coreReport.error.details.hint === 'string') {
      lines.push(`hint: ${coreReport.error.details.hint}`);
    }
    io.writeOut(`${lines.join('\n')}\n`);
  }

  return { exitCode };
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
  parseNodeMajor
};
