'use strict';

const ANSI = Object.freeze({
  reset: '\u001b[0m',
  bold: '\u001b[1m',
  red: '\u001b[31m',
  green: '\u001b[32m',
  yellow: '\u001b[33m',
  cyan: '\u001b[36m',
  gray: '\u001b[90m'
});

const SEVERITY_STYLES = Object.freeze({
  error: ANSI.red,
  warning: ANSI.yellow,
  information: ANSI.cyan,
  hint: ANSI.gray
});

function colorize(text, code, enabled) {
  if (!enabled) return text;
  return `${code}${text}${ANSI.reset}`;
}

function plural(count, singular, pluralForm) {
  return count === 1 ? singular : (pluralForm || `${singular}s`);
}

/**
 * Counts diagnostics by severity.
 *
 * @param {Array<object>} diagnostics
 * @returns {{ total: number, error: number, warning: number, information: number, hint: number }}
 */
function summarizeDiagnostics(diagnostics) {
  const counts = { total: 0, error: 0, warning: 0, information: 0, hint: 0 };
  for (const diag of diagnostics || []) {
    counts.total += 1;
    if (Object.prototype.hasOwnProperty.call(counts, diag.severity) && diag.severity !== 'total') {
      counts[diag.severity] += 1;
    }
  }
  return counts;
}

/**
 * Formats counts as a compact human summary line.
 *
 * @param {{ error: number, warning: number, information: number, hint: number }} counts
 * @returns {string}
 */
function formatDiagnosticCounts(counts) {
  const parts = [];
  for (const severity of ['error', 'warning', 'information', 'hint']) {
    const value = counts[severity] || 0;
    if (value > 0) {
      parts.push(`${value} ${plural(value, severity)}`);
    }
  }
  return parts.length === 0 ? '0 diagnostics' : parts.join(', ');
}

/**
 * Formats a single diagnostic as `file:line:col: severity CODE: message` with
 * an optional source snippet and caret underline.
 *
 * @param {object} diagnostic
 * @param {{ filePath?: string | null, color?: boolean, showContext?: boolean }} [options]
 * @returns {string}
 */
function formatDiagnostic(diagnostic, options = {}) {
  const color = Boolean(options.color);
  const showContext = options.showContext !== false;
  const range = diagnostic.range && diagnostic.range.start && diagnostic.range.end
    ? diagnostic.range
    : { start: { line: 0, column: 0, offset: 0 }, end: { line: 0, column: 0, offset: 0 } };
  const lineNumber = range.start.line + 1;
  const columnNumber = range.start.column + 1;
  const location = options.filePath ? `${options.filePath}:${lineNumber}:${columnNumber}` : `${lineNumber}:${columnNumber}`;
  const severityText = colorize(String(diagnostic.severity || 'error'), SEVERITY_STYLES[diagnostic.severity] || '', color);

  const lines = [`${location}: ${severityText} ${diagnostic.code}: ${diagnostic.message}`];

  if (showContext && typeof diagnostic.sourceContext === 'string' && diagnostic.sourceContext.length > 0) {
    const gutter = String(lineNumber);
    const pad = ' '.repeat(gutter.length);
    lines.push(`  ${gutter} | ${diagnostic.sourceContext}`);
    const span = Math.max(1, range.end.offset - range.start.offset);
    const sameLine = range.start.line === range.end.line;
    const caretLength = sameLine ? Math.max(1, Math.min(span, Math.max(1, diagnostic.sourceContext.length - range.start.column))) : 1;
    lines.push(`  ${pad} | ${' '.repeat(Math.max(0, range.start.column))}${colorize('^'.repeat(caretLength), SEVERITY_STYLES[diagnostic.severity] || '', color)}`);
  }

  if (typeof diagnostic.suggestion === 'string' && diagnostic.suggestion.length > 0) {
    lines.push(`  help: ${diagnostic.suggestion}`);
  }
  if (typeof diagnostic.explanation === 'string' && diagnostic.explanation.length > 0) {
    lines.push(`  note: ${diagnostic.explanation}`);
  }

  return lines.join('\n');
}

/**
 * Formats a list of diagnostics separated by blank lines.
 *
 * @param {Array<object>} diagnostics
 * @param {{ filePath?: string | null, color?: boolean, showContext?: boolean }} [options]
 * @returns {string}
 */
function formatDiagnostics(diagnostics, options = {}) {
  if (!Array.isArray(diagnostics) || diagnostics.length === 0) return '';
  return diagnostics.map((diag) => formatDiagnostic(diag, options)).join('\n\n');
}

module.exports = {
  ANSI,
  SEVERITY_STYLES,
  colorize,
  summarizeDiagnostics,
  formatDiagnosticCounts,
  formatDiagnostic,
  formatDiagnostics
};
