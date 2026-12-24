'use strict';

const { UsageError, CoreError } = require('../cli/errors');
const { createUnknownRuleError } = require('../core/rulesMetadata');
const { compareText } = require('../workspace/paths');

/**
 * Normalizes repeatable `--code` filters, validating them against the rule
 * codes exposed by the shared core.
 *
 * @param {Array<string> | undefined | null} entries
 * @param {Iterable<string> | null} [knownCodes]
 * @returns {Array<string>}
 */
function normalizeCodeFilters(entries, knownCodes = null) {
  if (entries === undefined || entries === null) return [];
  if (!Array.isArray(entries)) {
    throw new TypeError('normalizeCodeFilters(entries): entries must be an array');
  }
  let known = null;
  if (knownCodes !== undefined && knownCodes !== null) {
    known = knownCodes instanceof Set ? knownCodes : new Set(Array.from(knownCodes));
  }
  const selected = new Set();
  for (const entry of entries) {
    if (typeof entry !== 'string' || entry.trim().length === 0) {
      throw new UsageError("Option '--code' requires a non-empty rule code.", {
        code: 'NCA_EMPTY_OPTION_VALUE',
        details: { option: '--code', value: entry }
      });
    }
    const code = entry.trim();
    if (known && !known.has(code)) {
      throw createUnknownRuleError(code);
    }
    selected.add(code);
  }
  return Array.from(selected).sort(compareText);
}

/**
 * Restricts diagnostics to the requested code filters. Returns a copy when no
 * filters are present.
 *
 * @param {Array<object>} diagnostics
 * @param {Array<string>} codeFilters
 * @returns {Array<object>}
 */
function filterDiagnosticsByCode(diagnostics, codeFilters) {
  const list = Array.isArray(diagnostics) ? diagnostics : [];
  if (!Array.isArray(codeFilters) || codeFilters.length === 0) {
    return list.slice();
  }
  const allowed = new Set(codeFilters);
  return list.filter((diagnostic) => diagnostic && allowed.has(diagnostic.code));
}

/**
 * Collects the first safe fix for each diagnostic that exposes one.
 *
 * @param {object} adapter
 * @param {Array<object>} diagnostics
 * @param {string} source
 * @returns {Array<{ diagnostic: object, fix: object, metadata: object }>}
 */
function collectApplicableFixes(adapter, diagnostics, source) {
  const entries = [];
  for (const diagnostic of diagnostics || []) {
    if (!diagnostic) continue;
    const fixes = adapter.getFixesForDiagnostic(diagnostic, source);
    const safeFixes = fixes.filter((fix) => (
      fix
      && fix.safe === true
      && Array.isArray(fix.edits)
      && fix.edits.length > 0
    ));
    if (safeFixes.length === 0) continue;
    const fix = safeFixes[0];
    entries.push({
      diagnostic,
      fix,
      metadata: {
        diagnosticCode: typeof fix.diagnosticCode === 'string' && fix.diagnosticCode
          ? fix.diagnosticCode
          : (typeof diagnostic.code === 'string' ? diagnostic.code : null),
        severity: typeof diagnostic.severity === 'string' ? diagnostic.severity : null,
        message: typeof diagnostic.message === 'string' ? diagnostic.message : '',
        title: typeof fix.title === 'string' ? fix.title : '',
        kind: typeof fix.kind === 'string' && fix.kind ? fix.kind : 'quickfix',
        isPreferred: Boolean(fix.isPreferred),
        safe: true,
        editCount: fix.edits.length
      }
    });
  }
  return entries;
}

/**
 * Copies a validated edit range into a plain fixed-field object.
 *
 * @param {object} edit
 * @returns {object}
 */
function isValidPosition(position) {
  return Boolean(position)
    && typeof position === 'object'
    && Number.isInteger(position.line) && position.line >= 0
    && Number.isInteger(position.column) && position.column >= 0
    && Number.isInteger(position.offset) && position.offset >= 0;
}

function cloneValidatedEdit(edit) {
  if (
    !edit
    || typeof edit !== 'object'
    || !edit.range
    || typeof edit.range !== 'object'
    || !isValidPosition(edit.range.start)
    || !isValidPosition(edit.range.end)
    || typeof edit.newText !== 'string'
  ) {
    throw new CoreError('Shared analysis core validateEdits returned a malformed edit.', {
      code: 'NCA_CORE_INVALID_RESULT',
      details: { expected: 'edit objects with integer range positions and newText' }
    });
  }
  return {
    range: {
      start: {
        line: edit.range.start.line,
        column: edit.range.start.column,
        offset: edit.range.start.offset
      },
      end: {
        line: edit.range.end.line,
        column: edit.range.end.column,
        offset: edit.range.end.offset
      }
    },
    newText: edit.newText
  };
}

/**
 * Plans safe fixes for the supplied diagnostics. Uses the shared core's Fix-All
 * action when two or more safe fixes are eligible, otherwise combines the first
 * safe fix per diagnostic. The aggregate edits are always validated by the
 * shared core before they can be applied.
 *
 * @param {object} adapter
 * @param {string} source
 * @param {Array<object>} diagnostics
 * @returns {{
 *   fixes: Array<object>,
 *   fixableDiagnosticCount: number,
 *   plan: { available: boolean, title: string | null, kind: string | null, fixCount: number, edits: Array<object> },
 *   sortedEdits: Array<object>
 * }}
 */
function buildFixPlan(adapter, source, diagnostics) {
  const entries = collectApplicableFixes(adapter, diagnostics, source);
  const fixes = entries.map((entry) => entry.metadata);
  const fixableDiagnosticCount = entries.length;

  if (fixableDiagnosticCount === 0) {
    return {
      fixes,
      fixableDiagnosticCount,
      plan: {
        available: false,
        title: null,
        kind: null,
        fixCount: 0,
        edits: []
      },
      sortedEdits: []
    };
  }

  let candidate = null;
  if (fixableDiagnosticCount >= 2) {
    const targeted = entries.map((entry) => entry.diagnostic);
    const action = adapter.getFixAllAction(targeted, source);
    if (action && action.safe === true && Array.isArray(action.edits) && action.edits.length > 0) {
      candidate = {
        title: typeof action.title === 'string' && action.title
          ? action.title
          : `Fix all safe Nirqoba issues (${fixableDiagnosticCount})`,
        kind: typeof action.kind === 'string' && action.kind
          ? action.kind
          : 'source.fixAll',
        edits: action.edits
      };
    }
  }

  if (!candidate) {
    const combinedEdits = [];
    for (const entry of entries) {
      combinedEdits.push(...entry.fix.edits);
    }
    if (fixableDiagnosticCount === 1) {
      candidate = {
        title: typeof entries[0].fix.title === 'string' && entries[0].fix.title
          ? entries[0].fix.title
          : 'Apply safe fix',
        kind: typeof entries[0].fix.kind === 'string' && entries[0].fix.kind
          ? entries[0].fix.kind
          : 'quickfix',
        edits: combinedEdits
      };
    } else {
      candidate = {
        title: `Apply ${fixableDiagnosticCount} safe fixes`,
        kind: 'source.fixAll',
        edits: combinedEdits
      };
    }
  }

  const validation = adapter.validateEdits(candidate.edits, source.length);
  if (validation.valid !== true) {
    const reason = typeof validation.reason === 'string' && validation.reason
      ? validation.reason
      : 'Edit validation failed.';
    throw new CoreError(`Shared analysis core rejected generated fix edits: ${reason}`, {
      code: 'NCA_CORE_INVALID_RESULT',
      details: { reason }
    });
  }
  if (!Array.isArray(validation.sortedEdits)) {
    throw new CoreError('Shared analysis core validateEdits returned an invalid result shape.', {
      code: 'NCA_CORE_INVALID_RESULT',
      details: { expected: 'sortedEdits array' }
    });
  }
  const sortedEdits = validation.sortedEdits.map(cloneValidatedEdit);

  return {
    fixes,
    fixableDiagnosticCount,
    plan: {
      available: true,
      title: candidate.title,
      kind: candidate.kind,
      fixCount: fixableDiagnosticCount,
      edits: sortedEdits.map(cloneValidatedEdit)
    },
    sortedEdits
  };
}

/**
 * Applies validated edits through the shared core and reports whether the text
 * actually changed.
 *
 * @param {object} adapter
 * @param {string} source
 * @param {Array<object>} edits
 * @returns {{ text: string, changed: boolean }}
 */
function applyFixPlan(adapter, source, edits) {
  if (!Array.isArray(edits) || edits.length === 0) {
    return { text: source, changed: false };
  }
  const result = adapter.applyEdits(source, edits);
  if (result.applied !== true) {
    const reason = typeof result.reason === 'string' && result.reason
      ? result.reason
      : 'Core did not apply the edits.';
    throw new CoreError(`Shared analysis core failed to apply fix edits: ${reason}`, {
      code: 'NCA_CORE_INVALID_RESULT',
      details: { reason }
    });
  }
  return {
    text: result.text,
    changed: result.text !== source
  };
}

module.exports = {
  normalizeCodeFilters,
  filterDiagnosticsByCode,
  collectApplicableFixes,
  buildFixPlan,
  applyFixPlan
};
