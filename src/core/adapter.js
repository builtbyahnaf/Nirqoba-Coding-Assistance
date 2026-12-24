'use strict';

const { CoreError } = require('../cli/errors');
const { resolveCorePath } = require('./resolve');

const SUPPORTED_SCHEMA_VERSION = 1;

const REQUIRED_FUNCTIONS = Object.freeze([
  'analyzeFile',
  'diagnoseSource',
  'analyzeSemantics',
  'analyzeMemory',
  'analyzeFfi',
  'getRuleMetadata',
  'getFixesForDiagnostic',
  'getFixAllAction',
  'applyEdits',
  'validateEdits',
  'formatHoverForDiagnostic',
  'getHoversAtPosition',
  'parseNirqobaToml',
  'findProjectRoot',
  'discoverNirqobaFiles',
  'normalizePath',
  'computeModuleIdentity',
  'createWorkspaceAnalyzer',
  'analyzeWorkspace'
]);

const REQUIRED_OBJECTS = Object.freeze(['Severity', 'RULE_REGISTRY']);

/**
 * Validates that a loaded module exposes the shared analysis core surface NCA
 * depends on. Never inspects a specific object instance: any compatible core
 * implementation (including the packaged standalone core) is accepted.
 *
 * @param {unknown} core
 * @returns {{ valid: boolean, missing: Array<string> }}
 */
function validateCoreSurface(core) {
  const missing = [];
  if (!core || (typeof core !== 'object' && typeof core !== 'function')) {
    return { valid: false, missing: ['module export object'] };
  }
  for (const name of REQUIRED_FUNCTIONS) {
    if (typeof core[name] !== 'function') missing.push(`function ${name}`);
  }
  for (const name of REQUIRED_OBJECTS) {
    if (!core[name] || typeof core[name] !== 'object') missing.push(`object ${name}`);
  }
  if (typeof core.SCHEMA_VERSION !== 'number') missing.push('number SCHEMA_VERSION');
  if (typeof core.LANGUAGE_VERSION !== 'string') missing.push('string LANGUAGE_VERSION');
  if (typeof core.PACKAGE_VERSION !== 'string') missing.push('string PACKAGE_VERSION');
  return { valid: missing.length === 0, missing };
}

/**
 * Loads the shared analysis core module and validates its public surface.
 *
 * @param {{
 *   corePath?: string | null,
 *   explicitPath?: string | null,
 *   env?: Record<string, string | undefined>,
 *   cwd?: string
 * }} [options]
 */
function loadCoreModule(options = {}) {
  const explicit = options.explicitPath !== undefined ? options.explicitPath : options.corePath;
  const resolution = resolveCorePath({
    explicitPath: explicit || null,
    env: options.env,
    cwd: options.cwd
  });

  let core;
  try {
    core = require(resolution.entryPath);
  } catch (error) {
    throw new CoreError(`Failed to load shared analysis core at ${resolution.entryPath}: ${error.message}`, {
      code: 'NCA_CORE_LOAD_FAILED',
      details: {
        entryPath: resolution.entryPath,
        source: resolution.source,
        cause: error && typeof error.message === 'string' ? error.message : String(error)
      },
      cause: error
    });
  }

  const surface = validateCoreSurface(core);
  if (!surface.valid) {
    throw new CoreError(`Shared analysis core at ${resolution.entryPath} does not expose the required API.`, {
      code: 'NCA_CORE_INVALID_SURFACE',
      details: {
        entryPath: resolution.entryPath,
        source: resolution.source,
        missing: surface.missing
      }
    });
  }

  if (core.SCHEMA_VERSION !== SUPPORTED_SCHEMA_VERSION) {
    throw new CoreError(
      `Shared analysis core schemaVersion ${core.SCHEMA_VERSION} is not supported; NCA requires schemaVersion ${SUPPORTED_SCHEMA_VERSION}.`,
      {
        code: 'NCA_CORE_UNSUPPORTED_SCHEMA',
        details: {
          entryPath: resolution.entryPath,
          expectedSchemaVersion: SUPPORTED_SCHEMA_VERSION,
          actualSchemaVersion: core.SCHEMA_VERSION
        }
      }
    );
  }

  return { core, resolution };
}

/**
 * Thin normalization wrapper around the shared analysis core. All language
 * analysis is delegated; this adapter only validates results and shapes data
 * for CLI output.
 */
class CoreAdapter {
  constructor(core, meta = {}) {
    this.core = core;
    this.entryPath = meta.entryPath || null;
    this.source = meta.source || null;
  }

  /**
   * @returns {{ schemaVersion: number, languageVersion: string, packageVersion: string }}
   */
  metadata() {
    return {
      schemaVersion: this.core.SCHEMA_VERSION,
      languageVersion: this.core.LANGUAGE_VERSION,
      packageVersion: this.core.PACKAGE_VERSION
    };
  }

  /**
   * @returns {object}
   */
  capabilities() {
    const core = this.core;
    return {
      singleFileAnalysis: typeof core.analyzeFile === 'function',
      workspaceAnalysis: typeof core.createWorkspaceAnalyzer === 'function' && typeof core.analyzeWorkspace === 'function',
      ruleRegistry: Boolean(core.RULE_REGISTRY) && typeof core.getRuleMetadata === 'function',
      quickFixes: typeof core.getFixesForDiagnostic === 'function' && typeof core.getFixAllAction === 'function',
      editApplication: typeof core.applyEdits === 'function' && typeof core.validateEdits === 'function',
      hoverExplanations: typeof core.formatHoverForDiagnostic === 'function' && typeof core.getHoversAtPosition === 'function',
      manifestParsing: typeof core.parseNirqobaToml === 'function'
    };
  }

  /**
   * @param {string} source
   * @param {object} [options]
   * @returns {object}
   */
  analyzeFile(source, options = {}) {
    let result;
    try {
      result = this.core.analyzeFile(source, options || {});
    } catch (error) {
      if (error instanceof CoreError) throw error;
      throw new CoreError(`Shared analysis core analyzeFile failed: ${error.message}`, {
        code: 'NCA_CORE_ANALYSIS_FAILED',
        details: { cause: error && typeof error.message === 'string' ? error.message : String(error) },
        cause: error
      });
    }
    if (!result || typeof result !== 'object' || !Array.isArray(result.diagnostics)) {
      throw new CoreError('Shared analysis core analyzeFile returned an invalid result shape.', {
        code: 'NCA_CORE_INVALID_RESULT',
        details: { expected: 'object with diagnostics array' }
      });
    }
    return result;
  }

  /**
   * @param {string} code
   * @returns {object | null}
   */
  getRuleMetadata(code) {
    const meta = this.core.getRuleMetadata(code);
    return meta && typeof meta === 'object' ? meta : null;
  }

  /**
   * @returns {Array<object>}
   */
  listRules() {
    const registry = this.core.RULE_REGISTRY || {};
    return Object.keys(registry)
      .sort((a, b) => a.localeCompare(b))
      .map((code) => registry[code])
      .filter((entry) => entry && typeof entry === 'object');
  }

  /**
   * @param {string} methodName
   * @param {string} errorCode
   * @param {() => unknown} call
   * @returns {unknown}
   */
  callFixCore(methodName, errorCode, call) {
    try {
      return call();
    } catch (error) {
      if (error instanceof CoreError) throw error;
      throw new CoreError(`Shared analysis core ${methodName} failed: ${error.message}`, {
        code: errorCode,
        details: { cause: error && typeof error.message === 'string' ? error.message : String(error) },
        cause: error
      });
    }
  }

  /**
   * @param {object} diagnostic
   * @param {string} source
   * @returns {Array<object>}
   */
  getFixesForDiagnostic(diagnostic, source) {
    const fixes = this.callFixCore(
      'getFixesForDiagnostic',
      'NCA_CORE_FIX_FAILED',
      () => this.core.getFixesForDiagnostic(diagnostic, source)
    );
    if (!Array.isArray(fixes)) {
      throw new CoreError('Shared analysis core getFixesForDiagnostic returned an invalid result shape.', {
        code: 'NCA_CORE_INVALID_RESULT',
        details: { expected: 'array of fixes' }
      });
    }
    return fixes;
  }

  /**
   * @param {Array<object>} diagnostics
   * @param {string} source
   * @returns {object | null}
   */
  getFixAllAction(diagnostics, source) {
    const action = this.callFixCore(
      'getFixAllAction',
      'NCA_CORE_FIX_FAILED',
      () => this.core.getFixAllAction(diagnostics, source)
    );
    if (action === null || action === undefined) return null;
    if (typeof action !== 'object' || Array.isArray(action)) {
      throw new CoreError('Shared analysis core getFixAllAction returned an invalid result shape.', {
        code: 'NCA_CORE_INVALID_RESULT',
        details: { expected: 'fix action object or null' }
      });
    }
    return action;
  }

  /**
   * @param {Array<object>} edits
   * @param {number} sourceLength
   * @returns {object}
   */
  validateEdits(edits, sourceLength) {
    const result = this.callFixCore(
      'validateEdits',
      'NCA_CORE_FIX_FAILED',
      () => this.core.validateEdits(edits, sourceLength)
    );
    if (!result || typeof result !== 'object' || typeof result.valid !== 'boolean') {
      throw new CoreError('Shared analysis core validateEdits returned an invalid result shape.', {
        code: 'NCA_CORE_INVALID_RESULT',
        details: { expected: 'object with boolean valid' }
      });
    }
    return result;
  }

  /**
   * @param {string} source
   * @param {Array<object>} edits
   * @returns {object}
   */
  applyEdits(source, edits) {
    const result = this.callFixCore(
      'applyEdits',
      'NCA_CORE_FIX_FAILED',
      () => this.core.applyEdits(source, edits)
    );
    if (
      !result
      || typeof result !== 'object'
      || typeof result.applied !== 'boolean'
      || typeof result.text !== 'string'
    ) {
      throw new CoreError('Shared analysis core applyEdits returned an invalid result shape.', {
        code: 'NCA_CORE_INVALID_RESULT',
        details: { expected: 'object with applied boolean and text string' }
      });
    }
    return result;
  }

  /**
   * @param {object} diagnostic
   * @returns {object | null}
   */
  formatHoverForDiagnostic(diagnostic) {
    const hover = this.core.formatHoverForDiagnostic(diagnostic);
    return hover && typeof hover === 'object' ? hover : null;
  }

  /**
   * Delegates hover lookup for a zero-based `{ line, column }` position to the
   * shared analysis core and validates the returned array shape.
   *
   * @param {Array<object>} diagnostics
   * @param {{ line: number, column: number }} position
   * @returns {Array<object>}
   */
  getHoversAtPosition(diagnostics, position) {
    let hovers;
    try {
      hovers = this.core.getHoversAtPosition(diagnostics, position);
    } catch (error) {
      if (error instanceof CoreError) throw error;
      throw new CoreError(`Shared analysis core getHoversAtPosition failed: ${error.message}`, {
        code: 'NCA_CORE_HOVER_FAILED',
        details: { cause: error && typeof error.message === 'string' ? error.message : String(error) },
        cause: error
      });
    }
    if (!Array.isArray(hovers)) {
      throw new CoreError('Shared analysis core getHoversAtPosition returned an invalid result shape.', {
        code: 'NCA_CORE_INVALID_RESULT',
        details: { expected: 'array of hover entries' }
      });
    }
    return hovers;
  }

  /**
   * @param {string} content
   * @param {string | null} [projectRoot]
   * @returns {object}
   */
  parseNirqobaToml(content, projectRoot = null) {
    let parsed;
    try {
      parsed = this.core.parseNirqobaToml(content, projectRoot);
    } catch (error) {
      if (error instanceof CoreError) throw error;
      throw new CoreError(`Shared analysis core parseNirqobaToml failed: ${error.message}`, {
        code: 'NCA_CORE_MANIFEST_FAILED',
        details: { cause: error && typeof error.message === 'string' ? error.message : String(error) },
        cause: error
      });
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !Array.isArray(parsed.diagnostics)) {
      throw new CoreError('Shared analysis core parseNirqobaToml returned an invalid result shape.', {
        code: 'NCA_CORE_INVALID_RESULT',
        details: { expected: 'object with diagnostics array' }
      });
    }
    return parsed;
  }

  /**
   * @param {string} startPath
   * @returns {{ projectRoot: string | null, manifestPath: string | null }}
   */
  findProjectRoot(startPath) {
    let found;
    try {
      found = this.core.findProjectRoot(startPath);
    } catch (error) {
      if (error instanceof CoreError) throw error;
      throw new CoreError(`Shared analysis core findProjectRoot failed: ${error.message}`, {
        code: 'NCA_CORE_MANIFEST_FAILED',
        details: { cause: error && typeof error.message === 'string' ? error.message : String(error) },
        cause: error
      });
    }
    if (!found || typeof found !== 'object' || Array.isArray(found)) {
      throw new CoreError('Shared analysis core findProjectRoot returned an invalid result shape.', {
        code: 'NCA_CORE_INVALID_RESULT',
        details: { expected: 'object with projectRoot and manifestPath' }
      });
    }
    return found;
  }

  /**
   * @param {string} rootDir
   * @returns {Array<string>}
   */
  discoverNirqobaFiles(rootDir) {
    return this.core.discoverNirqobaFiles(rootDir);
  }

  /**
   * @param {string} filePath
   * @returns {string}
   */
  normalizePath(filePath) {
    return this.core.normalizePath(filePath);
  }

  /**
   * @param {string} filePath
   * @param {object | null} ast
   * @returns {string}
   */
  computeModuleIdentity(filePath, ast) {
    return this.core.computeModuleIdentity(filePath, ast);
  }

  /**
   * @param {object} options
   * @returns {object}
   */
  createWorkspaceAnalyzer(options = {}) {
    return this.core.createWorkspaceAnalyzer(options);
  }

  /**
   * @param {string} rootDir
   * @param {object} [options]
   * @returns {object}
   */
  analyzeWorkspace(rootDir, options = {}) {
    let result;
    try {
      result = this.core.analyzeWorkspace(rootDir, options || {});
    } catch (error) {
      if (error instanceof CoreError) throw error;
      throw new CoreError(`Shared analysis core analyzeWorkspace failed: ${error.message}`, {
        code: 'NCA_CORE_ANALYSIS_FAILED',
        details: { cause: error && typeof error.message === 'string' ? error.message : String(error) },
        cause: error
      });
    }
    if (!result || typeof result !== 'object' || !result.files || typeof result.files !== 'object') {
      throw new CoreError('Shared analysis core analyzeWorkspace returned an invalid result shape.', {
        code: 'NCA_CORE_INVALID_RESULT',
        details: { expected: 'object with files map' }
      });
    }
    return result;
  }
}

/**
 * Resolves, loads, validates, and wraps the shared analysis core.
 *
 * @param {{
 *   corePath?: string | null,
 *   explicitPath?: string | null,
 *   env?: Record<string, string | undefined>,
 *   cwd?: string
 * }} [options]
 * @returns {CoreAdapter}
 */
function createCoreAdapter(options = {}) {
  const { core, resolution } = loadCoreModule(options);
  return new CoreAdapter(core, {
    entryPath: resolution.entryPath,
    source: resolution.source
  });
}

module.exports = {
  SUPPORTED_SCHEMA_VERSION,
  REQUIRED_FUNCTIONS,
  REQUIRED_OBJECTS,
  validateCoreSurface,
  loadCoreModule,
  CoreAdapter,
  createCoreAdapter
};
