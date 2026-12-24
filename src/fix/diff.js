'use strict';

const DEFAULT_CONTEXT = 3;
const NO_NEWLINE_MARKER = '\\ No newline at end of file';

/**
 * Splits text into line records that keep their terminator for comparison and
 * a newline-free display string for unified diff output.
 *
 * @param {string} text
 * @returns {Array<{ raw: string, display: string }>}
 */
function splitTextLines(text) {
  if (typeof text !== 'string') {
    throw new TypeError('splitTextLines(text): text must be a string');
  }
  if (text.length === 0) return [];
  const lines = [];
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '\n') {
      const raw = text.slice(start, i + 1);
      lines.push({ raw, display: raw.replace(/\r?\n$/, '') });
      start = i + 1;
    }
  }
  if (start < text.length) {
    const raw = text.slice(start);
    lines.push({ raw, display: raw });
  }
  return lines;
}

/**
 * Computes a shortest edit script over two arrays of line records using the
 * Myers O((N+M)D) algorithm.
 *
 * @param {Array<object>} oldLines
 * @param {Array<object>} newLines
 * @returns {Array<{ type: 'equal' | 'delete' | 'insert', line: object }>}
 */
function computeLineOps(oldLines, newLines) {
  const n = oldLines.length;
  const m = newLines.length;
  if (n === 0) return newLines.map((line) => ({ type: 'insert', line }));
  if (m === 0) return oldLines.map((line) => ({ type: 'delete', line }));

  const max = n + m;
  const v = new Map();
  v.set(1, 0);
  const trace = [];

  for (let d = 0; d <= max; d += 1) {
    trace.push(new Map(v));
    for (let k = -d; k <= d; k += 2) {
      const kMinus = v.has(k - 1) ? v.get(k - 1) : -Infinity;
      const kPlus = v.has(k + 1) ? v.get(k + 1) : -Infinity;
      let x;
      if (k === -d || (k !== d && kMinus < kPlus)) {
        x = kPlus === -Infinity ? 0 : kPlus;
      } else {
        x = kMinus === -Infinity ? 0 : kMinus + 1;
      }
      let y = x - k;
      while (x < n && y < m && oldLines[x].raw === newLines[y].raw) {
        x += 1;
        y += 1;
      }
      v.set(k, x);
      if (x >= n && y >= m) {
        return backtrack(trace, oldLines, newLines, d);
      }
    }
  }
  return [];
}

/**
 * Reconstructs the edit script from Myers trace snapshots.
 *
 * @param {Array<Map<number, number>>} trace
 * @param {Array<object>} oldLines
 * @param {Array<object>} newLines
 * @param {number} finalD
 * @returns {Array<{ type: 'equal' | 'delete' | 'insert', line: object }>}
 */
function backtrack(trace, oldLines, newLines, finalD) {
  const ops = [];
  let x = oldLines.length;
  let y = newLines.length;

  for (let d = finalD; d >= 0; d -= 1) {
    const v = trace[d];
    const k = x - y;
    const kMinus = v.has(k - 1) ? v.get(k - 1) : -Infinity;
    const kPlus = v.has(k + 1) ? v.get(k + 1) : -Infinity;
    let prevK;
    if (k === -d || (k !== d && kMinus < kPlus)) {
      prevK = k + 1;
    } else {
      prevK = k - 1;
    }
    const prevX = v.has(prevK) ? v.get(prevK) : 0;
    const prevY = prevX - prevK;

    while (x > prevX && y > prevY) {
      ops.push({ type: 'equal', line: oldLines[x - 1] });
      x -= 1;
      y -= 1;
    }
    if (d > 0) {
      if (x === prevX) {
        ops.push({ type: 'insert', line: newLines[y - 1] });
        y -= 1;
      } else {
        ops.push({ type: 'delete', line: oldLines[x - 1] });
        x -= 1;
      }
    }
  }

  ops.reverse();
  return ops;
}

function formatRange(start, count) {
  return count === 1 ? String(start) : `${start},${count}`;
}

/**
 * Builds a deterministic unified diff between two texts with three lines of
 * context by default. Returns an empty string when the texts are identical.
 *
 * @param {string} oldText
 * @param {string} newText
 * @param {{ label?: string, context?: number }} [options]
 * @returns {string}
 */
function buildUnifiedDiff(oldText, newText, options = {}) {
  if (typeof oldText !== 'string' || typeof newText !== 'string') {
    throw new TypeError('buildUnifiedDiff(oldText, newText): both texts must be strings');
  }
  if (oldText === newText) return '';

  const context = Number.isInteger(options.context) && options.context >= 0
    ? options.context
    : DEFAULT_CONTEXT;
  const oldLines = splitTextLines(oldText);
  const newLines = splitTextLines(newText);
  const ops = computeLineOps(oldLines, newLines);

  const changeIndices = [];
  for (let i = 0; i < ops.length; i += 1) {
    if (ops[i].type !== 'equal') changeIndices.push(i);
  }
  if (changeIndices.length === 0) return '';

  const groups = [];
  let firstChange = changeIndices[0];
  let lastChange = changeIndices[0];
  for (let i = 1; i < changeIndices.length; i += 1) {
    const nextChange = changeIndices[i];
    let equalBetween = 0;
    for (let j = lastChange + 1; j < nextChange; j += 1) {
      if (ops[j].type === 'equal') equalBetween += 1;
    }
    if (equalBetween <= context * 2) {
      lastChange = nextChange;
    } else {
      groups.push({ first: firstChange, last: lastChange });
      firstChange = nextChange;
      lastChange = nextChange;
    }
  }
  groups.push({ first: firstChange, last: lastChange });

  const hunks = groups.map(({ first, last }) => ({
    start: Math.max(0, first - context),
    end: Math.min(ops.length, last + context + 1)
  }));

  const oldBefore = new Array(ops.length + 1).fill(0);
  const newBefore = new Array(ops.length + 1).fill(0);
  for (let i = 0; i < ops.length; i += 1) {
    const op = ops[i];
    oldBefore[i + 1] = oldBefore[i] + (op.type === 'equal' || op.type === 'delete' ? 1 : 0);
    newBefore[i + 1] = newBefore[i] + (op.type === 'equal' || op.type === 'insert' ? 1 : 0);
  }

  const label = (typeof options.label === 'string' && options.label.length > 0
    ? options.label
    : 'source').replace(/\\/g, '/');
  const lines = [`--- a/${label}`, `+++ b/${label}`];

  for (const hunk of hunks) {
    const slice = ops.slice(hunk.start, hunk.end);
    const oldCount = slice.filter((op) => op.type === 'equal' || op.type === 'delete').length;
    const newCount = slice.filter((op) => op.type === 'equal' || op.type === 'insert').length;
    const oldStart = oldCount === 0 ? oldBefore[hunk.start] : oldBefore[hunk.start] + 1;
    const newStart = newCount === 0 ? newBefore[hunk.start] : newBefore[hunk.start] + 1;
    lines.push(`@@ -${formatRange(oldStart, oldCount)} +${formatRange(newStart, newCount)} @@`);

    for (const op of slice) {
      const prefix = op.type === 'equal' ? ' ' : (op.type === 'delete' ? '-' : '+');
      lines.push(prefix + op.line.display);
      if (!op.line.raw.endsWith('\n')) {
        lines.push(NO_NEWLINE_MARKER);
      }
    }
  }

  return `${lines.join('\n')}\n`;
}

module.exports = {
  DEFAULT_CONTEXT,
  NO_NEWLINE_MARKER,
  splitTextLines,
  computeLineOps,
  buildUnifiedDiff
};
