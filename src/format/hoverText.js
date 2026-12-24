'use strict';

/**
 * Formats the hover command payload as human-readable text. Markdown blocks
 * are emitted exactly as returned by the shared analysis core.
 *
 * @param {{
 *   file: { displayPath?: string },
 *   position: { line: number, column: number },
 *   hovers: Array<{ markdown?: string }>
 * }} data
 * @param {{ quiet?: boolean }} [global]
 * @returns {string}
 */
function formatHoverText(data, global = {}) {
  const quiet = Boolean(global.quiet);
  const hovers = Array.isArray(data.hovers) ? data.hovers : [];
  const blocks = hovers
    .map((hover) => (hover && typeof hover.markdown === 'string' ? hover.markdown : ''))
    .filter((markdown) => markdown.length > 0);
  const lines = [];

  if (!quiet) {
    lines.push(`${data.file.displayPath}:${data.position.line}:${data.position.column}`);
  }

  if (blocks.length > 0) {
    if (!quiet) lines.push('');
    lines.push(blocks.join('\n\n'));
  } else if (!quiet) {
    lines.push(`No hover information at line ${data.position.line}, column ${data.position.column}.`);
  }

  return lines.length > 0 ? `${lines.join('\n')}\n` : '';
}

module.exports = {
  formatHoverText
};
