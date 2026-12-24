'use strict';

const { CoreError } = require('../cli/errors');
const { buildWorkspaceReport } = require('./report');

/**
 * Runs workspace analysis through the shared core adapter and returns a
 * deterministic report. The analyzer instance is disposed after the report is
 * built so CLI invocations do not retain workspace state.
 *
 * @param {object} adapter Shared core adapter.
 * @param {string} root Absolute workspace root directory.
 * @param {{
 *   displayRoot?: string,
 *   target?: string | null,
 *   rules?: Record<string, unknown>
 * }} [options]
 * @returns {object}
 */
function runWorkspaceAnalysis(adapter, root, options = {}) {
  const analyzer = adapter.createWorkspaceAnalyzer({
    projectRoot: root,
    target: options.target || null,
    rules: options.rules || {}
  });

  if (!analyzer || typeof analyzer !== 'object' || typeof analyzer.indexWorkspace !== 'function') {
    throw new CoreError('Shared analysis core createWorkspaceAnalyzer returned an invalid analyzer.', {
      code: 'NCA_CORE_INVALID_RESULT',
      details: { expected: 'object with indexWorkspace function' }
    });
  }

  try {
    analyzer.indexWorkspace(root);
  } catch (error) {
    if (error instanceof CoreError) throw error;
    throw new CoreError(`Shared analysis core workspace analysis failed: ${error.message}`, {
      code: 'NCA_CORE_ANALYSIS_FAILED',
      details: { cause: error && typeof error.message === 'string' ? error.message : String(error) },
      cause: error
    });
  }

  try {
    return buildWorkspaceReport(analyzer, adapter, {
      root,
      displayRoot: options.displayRoot
    });
  } finally {
    if (typeof analyzer.dispose === 'function') {
      try {
        analyzer.dispose();
      } catch {
        // Disposal failures must not mask a completed report.
      }
    }
  }
}

module.exports = {
  runWorkspaceAnalysis
};
