'use strict';

const { ANSI, SEVERITY_STYLES, colorize } = require('./diagnosticsText');

/**
 * Builds the human-readable filter suffix shown after the rules list summary.
 *
 * @param {{ category?: string | null, severity?: string | null }} [filters]
 * @returns {string}
 */
function formatFiltersSuffix(filters = {}) {
  const parts = [];
  if (filters && filters.category) parts.push(`category: ${filters.category}`);
  if (filters && filters.severity) parts.push(`severity: ${filters.severity}`);
  return parts.length > 0 ? ` (${parts.join(', ')})` : '';
}

/**
 * Pads text to a fixed column width before optional color wrapping so ANSI
 * escape codes never affect alignment.
 *
 * @param {string} value
 * @param {number} width
 * @param {string} [style]
 * @param {boolean} [color]
 * @returns {string}
 */
function padValue(value, width, style = '', color = false) {
  const raw = String(value);
  const padding = ' '.repeat(Math.max(0, width - raw.length));
  return `${colorize(raw, style, color)}${padding}`;
}

/**
 * Formats the `rules list` payload as aligned human-readable rows.
 *
 * @param {object} data
 * @param {{ color?: boolean, quiet?: boolean }} [global]
 * @returns {string}
 */
function formatRulesListText(data, global = {}) {
  const color = Boolean(global.color);
  const quiet = Boolean(global.quiet);
  const rules = Array.isArray(data.rules) ? data.rules : [];
  const lines = [];

  if (!quiet) {
    lines.push(
      `Rules: ${data.totalRules} total, ${data.count} shown${formatFiltersSuffix(data.filters)}`
    );
  }

  if (rules.length === 0) {
    if (!quiet) lines.push('No rules matched.');
    return lines.length > 0 ? `${lines.join('\n')}\n` : '';
  }

  const rows = rules.map((rule) => ({
    code: rule.code,
    severity: rule.defaultSeverity || '-',
    category: rule.category || '-',
    title: rule.title || ''
  }));
  const codeWidth = rows.reduce((max, row) => Math.max(max, row.code.length), 0);
  const severityWidth = rows.reduce((max, row) => Math.max(max, row.severity.length), 0);
  const categoryWidth = rows.reduce((max, row) => Math.max(max, row.category.length), 0);

  for (const row of rows) {
    const code = padValue(row.code, codeWidth, ANSI.bold, color);
    const severity = padValue(
      row.severity,
      severityWidth,
      SEVERITY_STYLES[row.severity] || '',
      color
    );
    const category = padValue(row.category, categoryWidth);
    const line = `  ${code}  ${severity}  ${category}  ${row.title}`.trimEnd();
    lines.push(line);
  }

  return `${lines.join('\n')}\n`;
}

/**
 * Formats the `rules show` payload as labeled metadata fields. Missing
 * optional fields are omitted; a multi-line example is indented as a block.
 *
 * @param {object} data
 * @param {{ color?: boolean, quiet?: boolean }} [global]
 * @returns {string}
 */
function formatRuleShowText(data, global = {}) {
  const color = Boolean(global.color);
  const quiet = Boolean(global.quiet);
  const rule = data && data.rule ? data.rule : null;
  if (!rule) return '';

  const lines = [];
  if (!quiet) {
    lines.push(colorize(rule.code, ANSI.bold, color));
  }

  const fields = [
    ['Default severity', rule.defaultSeverity, SEVERITY_STYLES[rule.defaultSeverity] || ''],
    ['Category', rule.category],
    ['Nirqoba version', rule.nirqobaVersion],
    ['Title', rule.title],
    ['Description', rule.description],
    ['Rationale', rule.rationale],
    ['Suggestion', rule.suggestion]
  ];

  for (const [label, value, style] of fields) {
    if (typeof value !== 'string' || value.length === 0) continue;
    lines.push(`${label}: ${colorize(value, style, color && Boolean(style))}`);
  }

  if (typeof rule.example === 'string' && rule.example.length > 0) {
    lines.push('Example:');
    for (const exampleLine of rule.example.split(/\r?\n/)) {
      lines.push(exampleLine.length > 0 ? `  ${exampleLine}` : '');
    }
  }

  return lines.length > 0 ? `${lines.join('\n')}\n` : '';
}

module.exports = {
  formatFiltersSuffix,
  formatRulesListText,
  formatRuleShowText
};
