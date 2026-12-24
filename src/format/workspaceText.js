'use strict';

const {
  formatDiagnosticCounts,
  formatDiagnostics
} = require('./diagnosticsText');

/**
 * Formats a workspace report as concise human-readable text. Diagnostics are
 * grouped by file and preceded by workspace, manifest, and dependency context.
 *
 * @param {object} data Workspace command payload.
 * @param {{ color?: boolean, quiet?: boolean }} [global]
 * @returns {string}
 */
function formatWorkspaceText(data, global = {}) {
  const quiet = Boolean(global.quiet);
  const color = Boolean(global.color);
  const lines = [];

  if (!quiet) {
    lines.push(`Workspace: ${data.displayRoot || data.root}`);
    if (data.manifest && data.manifest.found) {
      const status = data.manifest.valid ? 'valid' : 'invalid';
      lines.push(`Manifest: ${data.manifest.path} (${status})`);
    } else {
      lines.push('Manifest: none');
    }
  }

  const sections = [];
  if (data.manifest && Array.isArray(data.manifest.diagnostics) && data.manifest.diagnostics.length > 0) {
    sections.push(formatDiagnostics(data.manifest.diagnostics, {
      filePath: data.manifest.path || 'Nirqoba.toml',
      color,
      showContext: false
    }));
  }
  for (const file of data.files || []) {
    if (!Array.isArray(file.diagnostics) || file.diagnostics.length === 0) continue;
    sections.push(formatDiagnostics(file.diagnostics, {
      filePath: file.path,
      color,
      showContext: true
    }));
  }

  if (sections.length > 0) {
    if (!quiet) lines.push('');
    lines.push(sections.join('\n\n'));
  } else if (!quiet) {
    lines.push('');
    lines.push('No diagnostics.');
  }

  if (!quiet) {
    const summary = data.summary || { diagnostics: {} };
    lines.push('');
    lines.push(`Files: ${summary.fileCount || 0}, Modules: ${summary.moduleCount || 0}`);
    const edges = data.graph && Array.isArray(data.graph.edges) ? data.graph.edges : [];
    if (edges.length > 0) {
      lines.push('Dependencies:');
      for (const edge of edges) {
        lines.push(`  ${edge.from} -> ${edge.to}`);
      }
    } else {
      lines.push('Dependencies: none');
    }
    lines.push(`Summary: ${formatDiagnosticCounts(summary.diagnostics || {})}`);
  }

  return `${lines.join('\n')}\n`;
}

module.exports = {
  formatWorkspaceText
};
