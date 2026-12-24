'use strict';

const { TOOL_NAME, TOOL_DISPLAY_NAME, TOOL_VERSION, getToolInfo } = require('./version');
const { EXIT_CODES, EXIT_CODE_DESCRIPTIONS, exitCodeForKind } = require('./cli/exitCodes');
const { NcaError, UsageError, IoError, CoreError, normalizeError } = require('./cli/errors');
const { createCoreAdapter, validateCoreSurface } = require('./core/adapter');
const { resolveCorePath, CORE_ENV_VAR } = require('./core/resolve');
const { parseRuleOverrides } = require('./core/rulesConfig');
const {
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
} = require('./core/rulesMetadata');
const { buildUnifiedDiff } = require('./fix/diff');
const {
  normalizeCodeFilters,
  filterDiagnosticsByCode,
  collectApplicableFixes,
  buildFixPlan,
  applyFixPlan
} = require('./fix/plan');
const { buildSuccessEnvelope, buildErrorEnvelope, OUTPUT_SCHEMA_VERSION } = require('./format/envelope');
const { runCli } = require('./cli/run');

module.exports = {
  TOOL_NAME,
  TOOL_DISPLAY_NAME,
  TOOL_VERSION,
  getToolInfo,
  EXIT_CODES,
  EXIT_CODE_DESCRIPTIONS,
  exitCodeForKind,
  NcaError,
  UsageError,
  IoError,
  CoreError,
  normalizeError,
  createCoreAdapter,
  validateCoreSurface,
  resolveCorePath,
  CORE_ENV_VAR,
  parseRuleOverrides,
  FILTER_SEVERITIES,
  normalizeRuleMetadata,
  listRuleMetadata,
  getRuleMetadata,
  listRuleCategories,
  normalizeSeverityFilter,
  normalizeCategoryFilter,
  validateCategoryFilter,
  filterRuleMetadata,
  createUnknownRuleError,
  buildUnifiedDiff,
  normalizeCodeFilters,
  filterDiagnosticsByCode,
  collectApplicableFixes,
  buildFixPlan,
  applyFixPlan,
  OUTPUT_SCHEMA_VERSION,
  buildSuccessEnvelope,
  buildErrorEnvelope,
  runCli
};
