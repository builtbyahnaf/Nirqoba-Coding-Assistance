'use strict';

const { ANSI, SEVERITY_STYLES, colorize } = require('./diagnosticsText');

function plural(count, singular, pluralForm) {
  return count === 1 ? singular : (pluralForm || `${singular}s`);
}

/**
 * Colorizes unified diff lines while keeping the exact diff text when color is
 * disabled.
 *
 * @param {string} diff
 * @param {boolean} color
 * @returns {string}
 */
function colorizeDiff(diff, color) {
  if (typeof diff !== 'string' || diff.length === 0) return '';
  const rawLines = diff.split('\n');
  if (rawLines.length > 0 && rawLines[rawLines.length - 1] === '') rawLines.pop();

  const lines = rawLines.map((line) => {
    if (!color) return line;
    if (line.startsWith('+++') || line.startsWith('---')) return colorize(line, ANSI.bold, true);
    if (line.startsWith('@@')) return colorize(line, ANSI.cyan, true);
    if (line.startsWith('+')) return colorize(line, ANSI.green, true);
    if (line.startsWith('-')) return colorize(line, ANSI.red, true);
    if (line.startsWith('\\')) return colorize(line, ANSI.gray, true);
    return line;
  });

  return `${lines.join('\n')}\n`;
}

/**
 * Formats the fix command payload as readable preview or apply output. Quiet
 * mode prints only the unified diff, if any.
 *
 * @param {object} data
 * @param {{ color?: boolean, quiet?: boolean }} [global]
 * @returns {string}
 */
function formatFixText(data, global = {}) {
  const color = Boolean(global.color);
  const quiet = Boolean(global.quiet);
  const fixes = Array.isArray(data.fixes) ? data.fixes : [];
  const plan = data.plan || {
    available: false,
    title: null,
    kind: null,
    fixCount: 0,
    edits: []
  };
  const hasDiff = typeof data.diff === 'string' && data.diff.length > 0;

  if (quiet) {
    return hasDiff ? colorizeDiff(data.diff, color) : '';
  }

  const lines = [];
  const modeLabel = data.mode === 'apply' ? 'apply' : 'preview';
  lines.push(`File: ${data.file.displayPath}`);
  lines.push(`Mode: ${modeLabel}${data.dryRun ? ' (dry run)' : ''}`);
  lines.push(`Diagnostics: ${data.selectedDiagnosticCount} selected, ${data.fixableDiagnosticCount} fixable`);

  if (fixes.length > 0) {
    lines.push('Fixes:');
    for (const fix of fixes) {
      const severity = colorize(
        String(fix.severity || ''),
        SEVERITY_STYLES[fix.severity] || '',
        color && Boolean(SEVERITY_STYLES[fix.severity])
      );
      const editLabel = `${fix.editCount} ${plural(fix.editCount, 'edit')}`;
      const parts = [];
      parts.push(`${fix.diagnosticCode} (${severity})`);
      if (fix.title) parts.push(fix.title);
      parts.push(`[${fix.kind}, ${editLabel}]`);
      lines.push(`  ${parts.join(' ')}`);
    }
  }

  if (plan.available) {
    lines.push(
      `Plan: ${plan.title} (${plan.kind}, ${plan.fixCount} ${plural(plan.fixCount, 'fix', 'fixes')}, ${plan.edits.length} ${plural(plan.edits.length, 'edit')})`
    );
  }

  if (hasDiff) {
    lines.push('');
    lines.push(colorizeDiff(data.diff, color).replace(/\n$/, ''));
  }

  if (data.mode === 'apply') {
    if (data.applied) {
      lines.push('');
      lines.push(
        `Applied ${plan.fixCount} safe ${plural(plan.fixCount, 'fix', 'fixes')} to ${data.file.displayPath}.`
      );
    } else {
      if (!hasDiff && !plan.available) {
        lines.push('No safe fixes available.');
      }
      lines.push('No changes written.');
    }
  } else if (data.changed) {
    lines.push('');
    lines.push('Preview only. Run with --apply to write changes.');
  } else if (plan.available) {
    lines.push('No changes to preview.');
  } else {
    lines.push('No safe fixes available.');
  }

  return `${lines.join('\n')}\n`;
}

module.exports = {
  colorizeDiff,
  formatFixText
};
