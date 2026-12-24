'use strict';

const { UsageError } = require('../cli/errors');
const { SEVERITY_ALIASES } = require('./rulesConfig');
const { compareText } = require('../workspace/paths');

const FILTER_SEVERITIES = Object.freeze(['error', 'warning', 'information', 'hint']);

/**
 * Normalizes one rule metadata entry from the shared core into a predictable
 * fixed-field object. Unknown or missing optional fields become `null`.
 *
 * @param {unknown} entry
 * @returns {object | null}
 */
function normalizeRuleMetadata(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const text = (value) => (typeof value === 'string' ? value : null);
  const code = text(entry.code);
  if (!code) return null;
  return {
    code,
    defaultSeverity: text(entry.defaultSeverity),
    category: text(entry.category),
    nirqobaVersion: text(entry.nirqobaVersion),
    title: text(entry.title),
    description: text(entry.description),
    rationale: text(entry.rationale),
    example: text(entry.example),
    suggestion: text(entry.suggestion)
  };
}

/**
 * Lists normalized rule metadata from the shared core sorted by rule code
 * using locale-independent comparison.
 *
 * @param {{ listRules: () => Array<object> }} adapter
 * @returns {Array<object>}
 */
function listRuleMetadata(adapter) {
  return adapter
    .listRules()
    .map((entry) => normalizeRuleMetadata(entry))
    .filter((entry) => entry !== null)
    .sort((a, b) => compareText(a.code, b.code));
}

/**
 * Returns normalized metadata for a single rule code, or `null` when the
 * shared core does not know the code.
 *
 * @param {{ getRuleMetadata: (code: string) => object | null }} adapter
 * @param {string} code
 * @returns {object | null}
 */
function getRuleMetadata(adapter, code) {
  if (typeof code !== 'string' || !code) return null;
  return normalizeRuleMetadata(adapter.getRuleMetadata(code));
}

/**
 * Returns sorted unique category names from normalized rule metadata.
 *
 * @param {Array<object>} rules
 * @returns {Array<string>}
 */
function listRuleCategories(rules) {
  const categories = new Set();
  for (const rule of rules || []) {
    if (typeof rule.category === 'string' && rule.category.length > 0) {
      categories.add(rule.category.toLowerCase());
    }
  }
  return Array.from(categories).sort(compareText);
}

/**
 * Normalizes a `--severity` filter value. Severity aliases such as `warn` and
 * `info` are accepted; `off` is not a rule metadata severity.
 *
 * @param {unknown} value
 * @returns {string | null}
 */
function normalizeSeverityFilter(value) {
  if (value === undefined || value === null) return null;
  const raw = String(value).trim().toLowerCase();
  const mapped = SEVERITY_ALIASES[raw];
  if (!mapped || mapped === 'off') {
    throw new UsageError(
      `Invalid severity filter '${value}'. Expected one of: ${FILTER_SEVERITIES.join(', ')}.`,
      {
        code: 'NCA_INVALID_OPTION_VALUE',
        details: {
          option: '--severity',
          value: value,
          choices: FILTER_SEVERITIES.slice()
        }
      }
    );
  }
  return mapped;
}

/**
 * Normalizes a `--category` filter value to lowercase.
 *
 * @param {unknown} value
 * @returns {string | null}
 */
function normalizeCategoryFilter(value) {
  if (value === undefined || value === null) return null;
  const normalized = String(value).trim().toLowerCase();
  if (!normalized) {
    throw new UsageError("Option '--category' requires a non-empty value.", {
      code: 'NCA_EMPTY_OPTION_VALUE',
      details: { option: '--category' }
    });
  }
  return normalized;
}

/**
 * Validates a normalized category filter against the categories exposed by the
 * shared core rule registry.
 *
 * @param {string | null} category
 * @param {Array<string>} categories
 */
function validateCategoryFilter(category, categories) {
  if (!category) return;
  if (!Array.isArray(categories) || !categories.includes(category)) {
    throw new UsageError(`Unknown rule category '${category}'.`, {
      code: 'NCA_INVALID_OPTION_VALUE',
      details: {
        option: '--category',
        value: category,
        choices: Array.isArray(categories) ? categories.slice() : []
      }
    });
  }
}

/**
 * Filters normalized rule metadata by category and default severity.
 *
 * @param {Array<object>} rules
 * @param {{ category?: string | null, severity?: string | null }} [filters]
 * @returns {Array<object>}
 */
function filterRuleMetadata(rules, filters = {}) {
  const category = filters.category || null;
  const severity = filters.severity || null;
  return (rules || []).filter((rule) => {
    if (category && String(rule.category || '').toLowerCase() !== category) return false;
    if (severity && rule.defaultSeverity !== severity) return false;
    return true;
  });
}

/**
 * Builds the stable usage error for an unknown rule code across commands.
 *
 * @param {string} code
 * @returns {UsageError}
 */
function createUnknownRuleError(code) {
  return new UsageError(`Unknown rule code '${code}'. Run 'nca rules list' to see available codes.`, {
    code: 'NCA_UNKNOWN_RULE',
    details: { code }
  });
}

module.exports = {
  FILTER_SEVERITIES,
  normalizeRuleMetadata,
  listRuleMetadata,
  getRuleMetadata,
  listRuleCategories,
  normalizeSeverityFilter,
  normalizeCategoryFilter,
  validateCategoryFilter,
  filterRuleMetadata,
  createUnknownRuleError
};
