'use strict';

const path = require('node:path');

const { summarizeDiagnostics } = require('../format/diagnosticsText');
const { toDisplayPath, toPosixPath, compareText, comparePaths } = require('./paths');

const VISIBILITY_CODES = Object.freeze([
  'NDA_WS_PRIVATE_ACCESS',
  'NDA_WS_UNRESOLVED_IMPORT_MEMBER'
]);

function toArray(value) {
  if (!value) return [];
  if (value instanceof Map) return Array.from(value.values());
  if (Array.isArray(value)) return value.slice();
  if (typeof value === 'object') return Object.values(value);
  return [];
}

function toSetValues(value) {
  if (!value) return [];
  if (value instanceof Set || Array.isArray(value)) return Array.from(value);
  if (typeof value[Symbol.iterator] === 'function') return Array.from(value);
  return [];
}

function buildExports(record) {
  const entries = toArray(record.exports);
  return entries
    .filter((entry) => entry && typeof entry.name === 'string')
    .map((entry) => ({
      name: entry.name,
      kind: entry.kind || null,
      visibility: entry.visibility || 'public'
    }))
    .sort((a, b) => compareText(a.name, b.name) || compareText(a.kind || '', b.kind || ''));
}

function buildManifest(analyzer, root, manifestDiagnostics) {
  const manifest = analyzer.manifest && typeof analyzer.manifest === 'object' ? analyzer.manifest : null;
  const manifestFile = manifest ? path.join(root, 'Nirqoba.toml') : null;
  const dependencyPaths = manifest && Array.isArray(manifest.dependencyPaths)
    ? manifest.dependencyPaths.map((dep) => ({
        name: dep && dep.name !== undefined ? dep.name : null,
        path: dep && dep.path !== undefined ? dep.path : null,
        resolvedPath: dep && dep.resolvedPath
          ? toDisplayPath(dep.resolvedPath, root)
          : null
      }))
    : [];

  return {
    found: Boolean(manifest),
    path: manifestFile ? toDisplayPath(manifestFile, root) : null,
    valid: manifest ? Boolean(manifest.valid) : null,
    package: manifest && manifest.package ? manifest.package : null,
    bin: manifest && manifest.bin ? manifest.bin : null,
    dependencies: manifest && manifest.dependencies ? manifest.dependencies : null,
    dependencyPaths,
    diagnostics: manifestDiagnostics
  };
}

function buildDiagnosticsLookup(analyzer, adapter) {
  const byNorm = new Map();
  if (typeof analyzer.getAllDiagnostics === 'function') {
    const all = analyzer.getAllDiagnostics() || {};
    const files = all && typeof all.files === 'object' && all.files !== null ? all.files : {};
    for (const [filePath, diagnostics] of Object.entries(files)) {
      byNorm.set(adapter.normalizePath(filePath), Array.isArray(diagnostics) ? diagnostics : []);
    }
    return {
      byNorm,
      manifestDiagnostics: Array.isArray(all.manifestDiagnostics) ? all.manifestDiagnostics.slice() : []
    };
  }
  return {
    byNorm,
    manifestDiagnostics: Array.isArray(analyzer.manifestDiagnostics) ? analyzer.manifestDiagnostics.slice() : []
  };
}

/**
 * Builds a deterministic, JSON-serializable workspace report from the shared
 * core workspace analyzer. All language diagnostics, module resolution, and
 * cross-file visibility findings come from the analyzer; this module only
 * shapes them with stable ordering and portable display paths.
 *
 * @param {object} analyzer Shared core workspace analyzer after indexWorkspace().
 * @param {object} adapter Shared core adapter.
 * @param {{ root: string, displayRoot?: string }} options
 * @returns {object}
 */
function buildWorkspaceReport(analyzer, adapter, options = {}) {
  const root = path.resolve(options.root || analyzer.projectRoot || process.cwd());
  const displayRoot = options.displayRoot || toPosixPath(root);
  const diagnosticsLookup = buildDiagnosticsLookup(analyzer, adapter);

  const records = toArray(analyzer.fileRecords)
    .filter((record) => record && typeof record.filePath === 'string')
    .map((record) => {
      const normalized = adapter.normalizePath(record.filePath);
      return {
        record,
        normPath: normalized,
        displayPath: toDisplayPath(record.filePath, root),
        moduleName: record.moduleName || path.basename(record.filePath, path.extname(record.filePath))
      };
    })
    .sort((a, b) => comparePaths(a.displayPath, b.displayPath));

  const displayByNorm = new Map();
  for (const entry of records) {
    displayByNorm.set(entry.normPath, entry.displayPath);
  }

  const resolveDisplay = (normPath) => displayByNorm.get(normPath) || toDisplayPath(normPath, root);

  const fileReports = records.map((entry) => {
    const record = entry.record;
    const imports = (Array.isArray(record.resolvedImports) ? record.resolvedImports : [])
      .map((imp) => ({
        target: imp && imp.target !== undefined ? imp.target : null,
        localAlias: imp && imp.localAlias !== undefined ? imp.localAlias : null,
        status: imp && imp.status ? imp.status : 'missing',
        targetPath: imp && imp.status === 'resolved' && imp.targetPath
          ? resolveDisplay(imp.targetPath)
          : null,
        range: imp && imp.range ? imp.range : null
      }));

    const dependencies = toSetValues(
      analyzer.dependencyGraph && typeof analyzer.dependencyGraph.get === 'function'
        ? analyzer.dependencyGraph.get(entry.normPath)
        : null
    ).map(resolveDisplay).sort(comparePaths);

    const dependents = toSetValues(
      analyzer.dependentsMap && typeof analyzer.dependentsMap.get === 'function'
        ? analyzer.dependentsMap.get(entry.normPath)
        : null
    ).map(resolveDisplay).sort(comparePaths);

    let diagnostics = diagnosticsLookup.byNorm.get(entry.normPath);
    if (!diagnostics && typeof analyzer.getFileDiagnostics === 'function') {
      diagnostics = analyzer.getFileDiagnostics(record.filePath);
    }
    if (!Array.isArray(diagnostics)) diagnostics = [];

    return {
      path: entry.displayPath,
      moduleName: entry.moduleName,
      exports: buildExports(record),
      imports,
      dependencies,
      dependents,
      diagnostics
    };
  });

  const nodes = records.map((entry) => ({
    path: entry.displayPath,
    moduleName: entry.moduleName
  }));

  const edgeKeys = new Set();
  const edges = [];
  for (const entry of records) {
    const targets = toSetValues(
      analyzer.dependencyGraph && typeof analyzer.dependencyGraph.get === 'function'
        ? analyzer.dependencyGraph.get(entry.normPath)
        : null
    );
    for (const targetNorm of targets) {
      const to = resolveDisplay(targetNorm);
      const key = `${entry.displayPath}\u0000${to}`;
      if (edgeKeys.has(key)) continue;
      edgeKeys.add(key);
      edges.push({ from: entry.displayPath, to });
    }
  }
  edges.sort((a, b) => comparePaths(a.from, b.from) || comparePaths(a.to, b.to));

  const visibilityDiagnostics = [];
  for (const fileReport of fileReports) {
    for (const diagnostic of fileReport.diagnostics) {
      if (!diagnostic || !VISIBILITY_CODES.includes(diagnostic.code)) continue;
      visibilityDiagnostics.push({
        path: fileReport.path,
        code: diagnostic.code,
        severity: diagnostic.severity || 'error',
        message: diagnostic.message || '',
        range: diagnostic.range || null
      });
    }
  }
  visibilityDiagnostics.sort((a, b) => {
    const byPath = comparePaths(a.path, b.path);
    if (byPath !== 0) return byPath;
    const aOffset = a.range && a.range.start && Number.isInteger(a.range.start.offset) ? a.range.start.offset : -1;
    const bOffset = b.range && b.range.start && Number.isInteger(b.range.start.offset) ? b.range.start.offset : -1;
    if (aOffset !== bOffset) return aOffset - bOffset;
    return compareText(a.code, b.code);
  });

  const manifest = buildManifest(analyzer, root, diagnosticsLookup.manifestDiagnostics);

  const combinedDiagnostics = [...diagnosticsLookup.manifestDiagnostics];
  for (const fileReport of fileReports) {
    combinedDiagnostics.push(...fileReport.diagnostics);
  }
  const diagnosticCounts = summarizeDiagnostics(combinedDiagnostics);
  const moduleCount = analyzer.filesByModuleName && typeof analyzer.filesByModuleName.size === 'number'
    ? analyzer.filesByModuleName.size
    : new Set(records.map((entry) => entry.moduleName)).size;

  return {
    root,
    displayRoot,
    manifest,
    summary: {
      fileCount: fileReports.length,
      moduleCount,
      manifestDiagnosticCount: diagnosticsLookup.manifestDiagnostics.length,
      filesWithDiagnostics: fileReports.filter((file) => file.diagnostics.length > 0).length,
      diagnostics: diagnosticCounts
    },
    files: fileReports,
    graph: {
      nodes,
      edges
    },
    visibility: {
      modules: fileReports.map((file) => ({
        path: file.path,
        moduleName: file.moduleName,
        exports: file.exports
      })),
      diagnostics: visibilityDiagnostics
    }
  };
}

module.exports = {
  VISIBILITY_CODES,
  buildWorkspaceReport
};
