'use strict';

/**
 * Offline test double for the Shared Nirqoba Analysis Core. It implements the
 * documented public surface with deterministic marker-based diagnostics so CLI
 * contract tests do not depend on a local NDA checkout.
 */

const fs = require('node:fs');
const path = require('node:path');

const SCHEMA_VERSION = 1;
const LANGUAGE_VERSION = '1.0-mock';
const PACKAGE_VERSION = '0.0.1';

const Severity = Object.freeze({
  ERROR: 'error',
  WARNING: 'warning',
  INFORMATION: 'information',
  HINT: 'hint'
});

const VALID_SEVERITIES = new Set(Object.values(Severity));

const RULE_REGISTRY = Object.freeze({
  NDA_TEST_BAD_VAR: {
    code: 'NDA_TEST_BAD_VAR',
    defaultSeverity: Severity.ERROR,
    category: 'syntax',
    nirqobaVersion: LANGUAGE_VERSION,
    title: 'Bad variable marker',
    description: "The identifier 'bad_var' is rejected by the mock core.",
    rationale: 'Mock rule used to exercise error diagnostics and quick fixes.',
    example: 'let int good_var = 1;',
    suggestion: "Replace 'bad_var' with 'good_var'."
  },
  NDA_TEST_DEPRECATED: {
    code: 'NDA_TEST_DEPRECATED',
    defaultSeverity: Severity.WARNING,
    category: 'convention',
    nirqobaVersion: LANGUAGE_VERSION,
    title: 'Deprecated type marker',
    description: "The type name 'old_type' is deprecated in the mock core.",
    rationale: 'Mock rule used to exercise warning diagnostics and quick fixes.',
    suggestion: "Replace 'old_type' with 'new_type'."
  },
  NDA_TEST_NULL: {
    code: 'NDA_TEST_NULL',
    defaultSeverity: Severity.ERROR,
    category: 'memory',
    nirqobaVersion: LANGUAGE_VERSION,
    title: 'Missing @Nullable marker',
    description: 'A null-initialized pointer declaration needs @Nullable.',
    rationale: 'Mock rule used to exercise insertion quick fixes.',
    example: '@Nullable var ptr void raw = nullptr;',
    suggestion: "Add '@Nullable' before the declaration."
  },
  NDA_TEST_UNFIXABLE: {
    code: 'NDA_TEST_UNFIXABLE',
    defaultSeverity: Severity.INFORMATION,
    category: 'convention',
    nirqobaVersion: LANGUAGE_VERSION,
    title: 'Unfixable informational marker',
    description: 'An informational diagnostic without an automatic fix.',
    rationale: 'Mock rule used to verify diagnostics without fixes are reported.',
    suggestion: 'Review manually.'
  },
  NDA_WS_MISSING_MODULE: {
    code: 'NDA_WS_MISSING_MODULE',
    defaultSeverity: Severity.ERROR,
    category: 'workspace',
    nirqobaVersion: LANGUAGE_VERSION,
    title: 'Imported module not found',
    description: 'Imported module was not found in the mock workspace.',
    rationale: 'Mock workspace rule for missing imports.',
    suggestion: 'Check the import target.'
  },
  NDA_WS_CYCLIC_IMPORT: {
    code: 'NDA_WS_CYCLIC_IMPORT',
    defaultSeverity: Severity.ERROR,
    category: 'workspace',
    nirqobaVersion: LANGUAGE_VERSION,
    title: 'Cyclic module import',
    description: 'Modules form a circular import chain in the mock workspace.',
    rationale: 'Mock workspace rule for cycles.',
    suggestion: 'Break the cycle.'
  },
  NDA_WS_DUPLICATE_MODULE: {
    code: 'NDA_WS_DUPLICATE_MODULE',
    defaultSeverity: Severity.ERROR,
    category: 'workspace',
    nirqobaVersion: LANGUAGE_VERSION,
    title: 'Duplicate module identity',
    description: 'Two files share the same module identity.',
    rationale: 'Mock workspace rule for duplicate modules.',
    suggestion: 'Rename one module.'
  },
  NDA_WS_PRIVATE_ACCESS: {
    code: 'NDA_WS_PRIVATE_ACCESS',
    defaultSeverity: Severity.ERROR,
    category: 'workspace',
    nirqobaVersion: LANGUAGE_VERSION,
    title: 'Private module member access',
    description: 'Attempted to access a private module member.',
    rationale: 'Mock workspace rule for visibility.',
    suggestion: 'Make the member public.'
  },
  NDA_WS_UNRESOLVED_IMPORT_MEMBER: {
    code: 'NDA_WS_UNRESOLVED_IMPORT_MEMBER',
    defaultSeverity: Severity.ERROR,
    category: 'workspace',
    nirqobaVersion: LANGUAGE_VERSION,
    title: 'Member not exported by imported module',
    description: 'Qualified member is not exported by the imported module.',
    rationale: 'Mock workspace rule for unknown members.',
    suggestion: 'Check the member spelling.'
  },
  NDA_WS_INVALID_MANIFEST: {
    code: 'NDA_WS_INVALID_MANIFEST',
    defaultSeverity: Severity.ERROR,
    category: 'workspace',
    nirqobaVersion: LANGUAGE_VERSION,
    title: 'Invalid Nirqoba.toml manifest',
    description: 'The manifest contains a syntax error.',
    rationale: 'Mock manifest rule.',
    suggestion: 'Fix the manifest syntax.'
  },
  NDA_WS_MISSING_ENTRY_POINT: {
    code: 'NDA_WS_MISSING_ENTRY_POINT',
    defaultSeverity: Severity.ERROR,
    category: 'workspace',
    nirqobaVersion: LANGUAGE_VERSION,
    title: 'Missing entry point',
    description: 'The configured [bin].path does not exist.',
    rationale: 'Mock manifest rule.',
    suggestion: 'Create the entry point.'
  }
});

const STDLIB_MODULES = new Set(['list', 'string', 'result', 'option', 'fs', 'env', 'math', 'time', 'json']);
const IGNORED_DIRS = new Set(['node_modules', '.git', 'target', 'build', 'dist']);

const MARKERS = Object.freeze([
  { needle: 'bad_var', code: 'NDA_TEST_BAD_VAR', fix: 'replace', replacement: 'good_var' },
  { needle: 'old_type', code: 'NDA_TEST_DEPRECATED', fix: 'replace', replacement: 'new_type' },
  { needle: 'ptr void raw = nullptr;', code: 'NDA_TEST_NULL', fix: 'insert', insertText: '@Nullable ' },
  { needle: 'unfixable_marker', code: 'NDA_TEST_UNFIXABLE', fix: null }
]);

function getRuleMetadata(code) {
  return RULE_REGISTRY[code] || null;
}

function offsetToPosition(source, offset) {
  let line = 0;
  let lastNewline = -1;
  for (let i = 0; i < offset && i < source.length; i += 1) {
    if (source.charCodeAt(i) === 10) {
      line += 1;
      lastNewline = i;
    }
  }
  return { line, column: offset - lastNewline - 1, offset };
}

function makeRange(source, start, length) {
  return {
    start: offsetToPosition(source, start),
    end: offsetToPosition(source, start + length)
  };
}

function lineAt(source, line) {
  const lines = source.split(/\r?\n/);
  return line >= 0 && line < lines.length ? lines[line] : null;
}

function resolveSeverity(code, rules) {
  const meta = getRuleMetadata(code);
  const fallback = meta ? meta.defaultSeverity : Severity.ERROR;
  if (!rules || !Object.prototype.hasOwnProperty.call(rules, code)) return fallback;
  const override = rules[code];
  if (override === false || override === 'off' || override === 'none') return null;
  if (typeof override === 'string' && VALID_SEVERITIES.has(override)) return override;
  return fallback;
}

function scanImports(source) {
  const imports = [];
  const patterns = [
    { re: /\bimport\s+"([^"]+)"(?:\s+as\s+([A-Za-z_]\w*))?\s*;/g, isPath: true },
    { re: /\bimport\s+([A-Za-z_]\w*)\s*;/g, isPath: false }
  ];
  for (const { re, isPath } of patterns) {
    let match;
    while ((match = re.exec(source)) !== null) {
      imports.push({
        target: match[1],
        isPath,
        alias: isPath && match[2] ? match[2] : null,
        range: makeRange(source, match.index, match[0].length),
        order: match.index
      });
    }
  }
  imports.sort((a, b) => a.order - b.order);
  return imports.map(({ order, ...rest }) => rest);
}

function scanDeclarations(source) {
  const declarations = [];
  const fnRe = /\b(public|private)?\s*(?:[A-Za-z_][\w.<>[\]?]*\s+)?function\s+([A-Za-z_]\w*)/g;
  let match;
  while ((match = fnRe.exec(source)) !== null) {
    const name = match[2];
    const nameStart = match.index + match[0].lastIndexOf(name);
    declarations.push({
      id: `function:${name}@${nameStart}`,
      name,
      kind: 'function',
      visibility: match[1] || null,
      declarationRange: makeRange(source, match.index, match[0].length),
      nameStart
    });
  }
  const typeRe = /\b(public|private)?\s*(struct|class|enum|interface|type)\s+([A-Za-z_]\w*)/g;
  while ((match = typeRe.exec(source)) !== null) {
    const kind = match[2];
    const name = match[3];
    const nameStart = match.index + match[0].lastIndexOf(name);
    declarations.push({
      id: `${kind}:${name}@${nameStart}`,
      name,
      kind,
      visibility: match[1] || null,
      declarationRange: makeRange(source, match.index, match[0].length),
      nameStart
    });
  }
  declarations.sort((a, b) => a.declarationRange.start.offset - b.declarationRange.start.offset || a.name.localeCompare(b.name));
  return declarations;
}

function buildDiagnostics(source, rules) {
  const diagnostics = [];
  for (const marker of MARKERS) {
    let fromIndex = 0;
    while (true) {
      const index = source.indexOf(marker.needle, fromIndex);
      if (index === -1) break;
      fromIndex = index + marker.needle.length;
      const severity = resolveSeverity(marker.code, rules);
      if (!severity) continue;
      const meta = getRuleMetadata(marker.code);
      const range = makeRange(source, index, marker.needle.length);
      diagnostics.push({
        code: marker.code,
        severity,
        message: `Mock diagnostic for '${marker.needle}'.`,
        explanation: meta ? meta.rationale : null,
        suggestion: meta ? meta.suggestion : null,
        range,
        sourceContext: lineAt(source, range.start.line)
      });
    }
  }
  diagnostics.sort((a, b) => {
    const delta = a.range.start.offset - b.range.start.offset;
    return delta !== 0 ? delta : a.code.localeCompare(b.code);
  });
  return diagnostics;
}

function analyzeFile(source, options = {}) {
  if (typeof source !== 'string') {
    throw new TypeError('analyzeFile(source, options): source must be a string');
  }
  const opts = options || {};
  const imports = scanImports(source);
  const declarations = scanDeclarations(source);
  const diagnostics = buildDiagnostics(source, opts.rules || {});
  const moduleMatch = /\bmodule\s+([A-Za-z_]\w*)\s*;/.exec(source);
  const lineCount = source.length === 0 ? 0 : source.split(/\r?\n/).length;

  return {
    schemaVersion: SCHEMA_VERSION,
    languageVersion: LANGUAGE_VERSION,
    packageVersion: PACKAGE_VERSION,
    source: {
      path: typeof opts.filePath === 'string' ? opts.filePath : null,
      lineCount,
      byteLength: Buffer.byteLength(source, 'utf8')
    },
    syntax: {
      isEmpty: source.trim().length === 0,
      moduleName: moduleMatch ? moduleMatch[1] : null,
      imports,
      declarationCount: declarations.length,
      nodeCount: declarations.length + imports.length,
      unsupportedCount: 0
    },
    semantics: {
      symbolCount: declarations.length,
      scopeCount: 1,
      referenceCount: 0,
      unresolvedCount: 0,
      declarations: declarations.map(({ nameStart, ...rest }) => rest)
    },
    memory: { ownershipSymbolCount: 0, findingCount: 0 },
    ffi: { externCount: 0, reprCStructCount: 0, opaqueHandleCount: 0, findingCount: 0 },
    diagnostics,
    limitations: [],
    statistics: {
      tokenCount: source.length,
      nodeCount: declarations.length + imports.length,
      symbolCount: declarations.length,
      scopeCount: 1,
      memoryFindingCount: 0,
      ffiFindingCount: 0,
      diagnosticCount: diagnostics.length
    }
  };
}

function diagnoseSource(source, config = {}) {
  const analysis = analyzeFile(source, { rules: config && config.rules });
  return {
    diagnostics: analysis.diagnostics,
    ast: { isEmpty: analysis.syntax.isEmpty, moduleDecl: analysis.syntax.moduleName ? { name: analysis.syntax.moduleName } : null, imports: analysis.syntax.imports, declarations: analysis.semantics.declarations },
    semantic: analysis.semantics,
    memory: analysis.memory,
    ffi: analysis.ffi,
    stats: analysis.statistics
  };
}

function analyzeSemantics(source) {
  return analyzeFile(source).semantics;
}

function analyzeMemory(source) {
  return analyzeFile(source).memory;
}

function analyzeFfi(source) {
  return analyzeFile(source).ffi;
}

function validateEdits(edits, sourceLength) {
  if (!Array.isArray(edits) || edits.length === 0) {
    return { valid: false, reason: 'No edits provided.', sortedEdits: [] };
  }
  if (!Number.isInteger(sourceLength) || sourceLength < 0) {
    return { valid: false, reason: 'Invalid source length.', sortedEdits: [] };
  }
  for (const edit of edits) {
    if (!edit || !edit.range || !edit.range.start || !edit.range.end || typeof edit.newText !== 'string') {
      return { valid: false, reason: 'Malformed edit object.', sortedEdits: [] };
    }
    const start = edit.range.start.offset;
    const end = edit.range.end.offset;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end > sourceLength) {
      return { valid: false, reason: `Out-of-bounds edit range [${start}, ${end}].`, sortedEdits: [] };
    }
  }
  const sorted = edits.slice().sort((a, b) => a.range.start.offset - b.range.start.offset || a.range.end.offset - b.range.end.offset);
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    const prevEnd = prev.range.end.offset;
    const currStart = curr.range.start.offset;
    const sameEmptySpot = prev.range.start.offset === prevEnd && currStart === curr.range.end.offset && prevEnd === currStart;
    if (currStart < prevEnd || sameEmptySpot) {
      return { valid: false, reason: `Overlapping edits at offset ${currStart}.`, sortedEdits: [] };
    }
  }
  return { valid: true, sortedEdits: sorted };
}

function applyEdits(source, edits) {
  if (typeof source !== 'string') return { applied: false, text: '', reason: 'Source must be a string.' };
  const validation = validateEdits(edits, source.length);
  if (!validation.valid) return { applied: false, text: source, reason: validation.reason };
  let result = source;
  for (let i = validation.sortedEdits.length - 1; i >= 0; i -= 1) {
    const edit = validation.sortedEdits[i];
    result = result.slice(0, edit.range.start.offset) + edit.newText + result.slice(edit.range.end.offset);
  }
  return { applied: true, text: result };
}

function getFixesForDiagnostic(diagnostic, source) {
  if (!diagnostic || typeof source !== 'string' || !diagnostic.range) return [];
  const marker = MARKERS.find((entry) => entry.code === diagnostic.code);
  if (!marker || !marker.fix) return [];
  const start = diagnostic.range.start.offset;
  const end = diagnostic.range.end.offset;
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end > source.length) return [];
  const slice = source.slice(start, end);

  if (marker.fix === 'replace') {
    if (slice !== marker.needle) return [];
    return [{
      title: `Replace '${slice}' with '${marker.replacement}'`,
      kind: 'quickfix',
      diagnosticCode: diagnostic.code,
      isPreferred: true,
      safe: true,
      edits: [{ range: diagnostic.range, newText: marker.replacement }]
    }];
  }

  if (marker.fix === 'insert') {
    if (slice !== marker.needle) return [];
    const insertPos = diagnostic.range.start;
    return [{
      title: `Insert '${marker.insertText.trim()}'`,
      kind: 'quickfix',
      diagnosticCode: diagnostic.code,
      isPreferred: true,
      safe: true,
      edits: [{ range: { start: insertPos, end: insertPos }, newText: marker.insertText }]
    }];
  }

  return [];
}

function getFixAllAction(diagnostics, source) {
  if (!Array.isArray(diagnostics) || typeof source !== 'string') return null;
  const allEdits = [];
  let fixCount = 0;
  for (const diag of diagnostics) {
    const fixes = getFixesForDiagnostic(diag, source);
    if (fixes.length > 0 && fixes[0].safe) {
      allEdits.push(...fixes[0].edits);
      fixCount += 1;
    }
  }
  if (fixCount < 2) return null;
  const validation = validateEdits(allEdits, source.length);
  if (!validation.valid) return null;
  return {
    title: `Fix all safe mock issues (${fixCount})`,
    kind: 'source.fixAll',
    diagnosticCode: null,
    isPreferred: false,
    safe: true,
    edits: validation.sortedEdits
  };
}

function formatHoverForDiagnostic(diagnostic) {
  if (!diagnostic || typeof diagnostic.code !== 'string') return null;
  const meta = getRuleMetadata(diagnostic.code);
  if (!meta) return null;
  const suggestion = diagnostic.suggestion || meta.suggestion;
  const lines = [
    `**${meta.code}** (${meta.defaultSeverity}) - *${meta.title}*`,
    '',
    meta.description,
    '',
    `**Why:** ${meta.rationale}`
  ];
  if (suggestion) lines.push('', `**Suggested fix:** ${suggestion}`);
  lines.push('', `*Nirqoba ${meta.nirqobaVersion}*`);
  return { code: meta.code, range: diagnostic.range, markdown: lines.join('\n') };
}

function getHoversAtPosition(diagnostics, position) {
  if (!Array.isArray(diagnostics) || !position) return [];
  const hovers = [];
  for (const diag of diagnostics) {
    const range = diag.range;
    if (!range) continue;
    const afterStart = position.line > range.start.line || (position.line === range.start.line && position.column >= range.start.column);
    const beforeEnd = position.line < range.end.line || (position.line === range.end.line && position.column <= range.end.column);
    if (afterStart && beforeEnd) {
      const hover = formatHoverForDiagnostic(diag);
      if (hover) hovers.push(hover);
    }
  }
  return hovers;
}

function findProjectRoot(startPath) {
  if (typeof startPath !== 'string' || !startPath.trim()) {
    return { projectRoot: null, manifestPath: null };
  }
  let curr = path.resolve(startPath);
  try {
    if (fs.existsSync(curr) && fs.statSync(curr).isFile()) curr = path.dirname(curr);
  } catch {
    curr = path.dirname(curr);
  }
  while (true) {
    const candidate = path.join(curr, 'Nirqoba.toml');
    if (fs.existsSync(candidate)) return { projectRoot: curr, manifestPath: candidate };
    const parent = path.dirname(curr);
    if (parent === curr) break;
    curr = parent;
  }
  return { projectRoot: null, manifestPath: null };
}

function discoverNirqobaFiles(rootDir) {
  if (typeof rootDir !== 'string' || !fs.existsSync(rootDir)) return [];
  const results = [];
  function walk(dir) {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) walk(path.join(dir, entry.name));
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.nrqba')) {
        results.push(path.resolve(dir, entry.name));
      }
    }
  }
  walk(path.resolve(rootDir));
  results.sort((a, b) => a.localeCompare(b));
  return results;
}

function normalizePath(filePath) {
  const resolved = path.resolve(filePath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function computeModuleIdentity(filePath, ast) {
  if (ast && ast.moduleDecl && ast.moduleDecl.name) return ast.moduleDecl.name;
  return path.basename(filePath, path.extname(filePath));
}

function stripComment(line) {
  let inDouble = false;
  let inSingle = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '#' && !inDouble && !inSingle) return line.slice(0, i);
  }
  return line;
}

function parseTomlValue(raw, lineIndex, diagnostics) {
  const trimmed = raw.trim();
  if (!trimmed) {
    diagnostics.push({ code: 'NDA_WS_INVALID_MANIFEST', severity: 'error', message: 'Expected value after = in Nirqoba.toml.', range: makeRange('', 0, 0) });
    return null;
  }
  if ((trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)) {
    return trimmed.slice(1, -1);
  }
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (/^-?\d+$/.test(trimmed)) return Number(trimmed);
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    const inner = trimmed.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(',').map((item) => parseTomlValue(item, lineIndex, diagnostics));
  }
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    const inner = trimmed.slice(1, -1).trim();
    const table = {};
    if (!inner) return table;
    for (const pair of inner.split(',')) {
      const eq = pair.indexOf('=');
      if (eq === -1) {
        diagnostics.push({ code: 'NDA_WS_INVALID_MANIFEST', severity: 'error', message: 'Expected key = value inside inline table in Nirqoba.toml.', range: { start: { line: lineIndex, column: 0, offset: 0 }, end: { line: lineIndex, column: trimmed.length, offset: 0 } } });
        continue;
      }
      table[pair.slice(0, eq).trim()] = parseTomlValue(pair.slice(eq + 1), lineIndex, diagnostics);
    }
    return table;
  }
  diagnostics.push({ code: 'NDA_WS_INVALID_MANIFEST', severity: 'error', message: `Invalid value '${trimmed}' in Nirqoba.toml.`, range: { start: { line: lineIndex, column: 0, offset: 0 }, end: { line: lineIndex, column: trimmed.length, offset: 0 } } });
  return trimmed;
}

function parseNirqobaToml(content, projectRoot = null) {
  if (typeof content !== 'string') throw new TypeError('parseNirqobaToml(content): content must be a string');
  const lines = content.split(/\r?\n/);
  const raw = {};
  const diagnostics = [];
  let current = null;
  for (let i = 0; i < lines.length; i += 1) {
    const cleaned = stripComment(lines[i]).trim();
    if (!cleaned) continue;
    if (cleaned.startsWith('[')) {
      if (!cleaned.endsWith(']') || cleaned.length < 3) {
        diagnostics.push({ code: 'NDA_WS_INVALID_MANIFEST', severity: 'error', message: 'Malformed section header in Nirqoba.toml.', range: { start: { line: i, column: 0, offset: 0 }, end: { line: i, column: cleaned.length, offset: 0 } } });
        continue;
      }
      const section = cleaned.slice(1, -1).trim();
      if (!raw[section]) raw[section] = {};
      current = raw[section];
      continue;
    }
    const eq = cleaned.indexOf('=');
    if (eq === -1) {
      diagnostics.push({ code: 'NDA_WS_INVALID_MANIFEST', severity: 'error', message: 'Expected key = value assignment in Nirqoba.toml.', range: { start: { line: i, column: 0, offset: 0 }, end: { line: i, column: cleaned.length, offset: 0 } } });
      continue;
    }
    const key = cleaned.slice(0, eq).trim();
    const value = parseTomlValue(cleaned.slice(eq + 1), i, diagnostics);
    if (current) current[key] = value;
    else raw[key] = value;
  }
  const pkgSection = raw.package && typeof raw.package === 'object' ? raw.package : null;
  const binSection = raw.bin && typeof raw.bin === 'object' ? raw.bin : null;
  const depsSection = raw.dependencies && typeof raw.dependencies === 'object' ? raw.dependencies : {};
  const buildSection = raw.build && typeof raw.build === 'object' ? raw.build : null;
  const dependencyPaths = [];
  for (const [name, value] of Object.entries(depsSection)) {
    const depPath = typeof value === 'string' ? value : (value && typeof value.path === 'string' ? value.path : null);
    if (depPath) {
      dependencyPaths.push({
        name,
        path: depPath,
        resolvedPath: projectRoot ? path.resolve(projectRoot, depPath) : null
      });
    }
  }
  if (projectRoot && binSection && typeof binSection.path === 'string') {
    if (!fs.existsSync(path.resolve(projectRoot, binSection.path))) {
      diagnostics.push({
        code: 'NDA_WS_MISSING_ENTRY_POINT',
        severity: 'error',
        message: `Configured [bin].path '${binSection.path}' does not exist (NRQ5012).`,
        range: { start: { line: 0, column: 0, offset: 0 }, end: { line: 0, column: 0, offset: 0 } }
      });
    }
  }
  return {
    valid: diagnostics.length === 0,
    package: pkgSection,
    bin: binSection,
    dependencies: depsSection,
    build: buildSection,
    raw,
    dependencyPaths,
    diagnostics
  };
}

function fileStem(filePath) {
  return path.basename(filePath, path.extname(filePath));
}

function buildExports(declarations) {
  const exportsMap = new Map();
  for (const decl of declarations) {
    exportsMap.set(decl.name, {
      id: decl.id,
      name: decl.name,
      kind: decl.kind,
      visibility: decl.visibility || 'public',
      range: decl.declarationRange
    });
  }
  return exportsMap;
}

function resolveImportTarget(importerPath, imp, fileRecords, filesByModuleName, searchDirs) {
  const importerDir = path.dirname(importerPath);
  const localAlias = imp.alias || (imp.isPath ? fileStem(imp.target) : imp.target);
  if (imp.isPath) {
    const rawTarget = imp.target.endsWith('.nrqba') ? imp.target : `${imp.target}.nrqba`;
    const candidate = normalizePath(path.resolve(importerDir, rawTarget));
    if (fileRecords.has(candidate)) return { status: 'resolved', targetPath: candidate, localAlias };
    for (const dir of searchDirs) {
      const dep = normalizePath(path.resolve(dir, rawTarget));
      if (fileRecords.has(dep)) return { status: 'resolved', targetPath: dep, localAlias };
    }
    return { status: 'missing', localAlias };
  }
  const localCand = normalizePath(path.resolve(importerDir, `${imp.target}.nrqba`));
  if (fileRecords.has(localCand)) return { status: 'resolved', targetPath: localCand, localAlias };
  for (const dir of searchDirs) {
    const dep = normalizePath(path.resolve(dir, `${imp.target}.nrqba`));
    if (fileRecords.has(dep)) return { status: 'resolved', targetPath: dep, localAlias };
  }
  if (filesByModuleName.has(imp.target)) return { status: 'resolved', targetPath: filesByModuleName.get(imp.target), localAlias };
  if (STDLIB_MODULES.has(imp.target)) return { status: 'stdlib', localAlias };
  return { status: 'missing', localAlias };
}

class WorkspaceAnalyzer {
  constructor(options = {}) {
    this.projectRoot = options.projectRoot ? path.resolve(options.projectRoot) : null;
    this.target = options.target || null;
    this.rules = options.rules || {};
    this.manifest = null;
    this.manifestDiagnostics = [];
    this.searchDirs = [];
    this.fileRecords = new Map();
    this.filesByModuleName = new Map();
    this.dependencyGraph = new Map();
    this.dependentsMap = new Map();
    this.workspaceDiagnosticsByFile = new Map();
  }

  loadManifest() {
    if (!this.projectRoot) {
      this.manifest = null;
      this.manifestDiagnostics = [];
      this.searchDirs = [];
      return;
    }
    const manifestPath = path.join(this.projectRoot, 'Nirqoba.toml');
    if (!fs.existsSync(manifestPath)) {
      this.manifest = null;
      this.manifestDiagnostics = [];
      this.searchDirs = [this.projectRoot, path.join(this.projectRoot, 'src')];
      return;
    }
    const content = fs.readFileSync(manifestPath, 'utf8');
    this.manifest = parseNirqobaToml(content, this.projectRoot);
    this.manifestDiagnostics = this.manifest.diagnostics.slice();
    this.searchDirs = [
      this.projectRoot,
      path.join(this.projectRoot, 'src'),
      ...this.manifest.dependencyPaths.map((dep) => dep.resolvedPath).filter(Boolean)
    ];
  }

  analyzeSingleRecord(filePath, source, version = null) {
    const norm = normalizePath(filePath);
    const analysis = analyzeFile(source, { filePath, target: this.target, rules: this.rules });
    const moduleName = computeModuleIdentity(filePath, { moduleDecl: analysis.syntax.moduleName ? { name: analysis.syntax.moduleName } : null });
    const record = {
      filePath,
      normPath: norm,
      version,
      source,
      analysis,
      moduleName,
      exports: buildExports(analysis.semantics.declarations),
      resolvedImports: []
    };
    this.fileRecords.set(norm, record);
    return record;
  }

  recomputeWorkspaceGraphAndDiagnostics() {
    this.filesByModuleName.clear();
    const duplicateDiagnostics = new Map();
    for (const [norm, rec] of this.fileRecords.entries()) {
      if (this.filesByModuleName.has(rec.moduleName)) {
        if (!duplicateDiagnostics.has(norm)) duplicateDiagnostics.set(norm, []);
        duplicateDiagnostics.get(norm).push({
          code: 'NDA_WS_DUPLICATE_MODULE',
          severity: 'error',
          message: `Duplicate module identity '${rec.moduleName}' in workspace (NRQ3031).`,
          range: { start: { line: 0, column: 0, offset: 0 }, end: { line: 0, column: 0, offset: 0 } }
        });
      } else {
        this.filesByModuleName.set(rec.moduleName, norm);
      }
    }

    this.dependencyGraph.clear();
    this.dependentsMap.clear();
    for (const [norm, rec] of this.fileRecords.entries()) {
      const deps = new Set();
      rec.resolvedImports = [];
      rec.missingImportDiagnostics = [];
      for (const imp of rec.analysis.syntax.imports || []) {
        const resolved = resolveImportTarget(rec.filePath, imp, this.fileRecords, this.filesByModuleName, this.searchDirs);
        rec.resolvedImports.push({ ...resolved, range: imp.range, target: imp.target });
        if (resolved.status === 'resolved' && resolved.targetPath) {
          deps.add(resolved.targetPath);
          if (!this.dependentsMap.has(resolved.targetPath)) this.dependentsMap.set(resolved.targetPath, new Set());
          this.dependentsMap.get(resolved.targetPath).add(norm);
        } else if (resolved.status === 'missing') {
          rec.missingImportDiagnostics.push({
            code: 'NDA_WS_MISSING_MODULE',
            severity: 'error',
            message: `Imported module '${imp.target}' not found in project or stdlib (NRQ3028).`,
            range: imp.range
          });
        }
      }
      this.dependencyGraph.set(norm, deps);
    }

    const cycleDiags = this.detectCycles();
    for (const [norm, rec] of this.fileRecords.entries()) {
      const crossDiags = this.resolveCrossFileRefs(rec);
      const combined = [
        ...(duplicateDiagnostics.get(norm) || []),
        ...(rec.missingImportDiagnostics || []),
        ...(cycleDiags.get(norm) || []),
        ...crossDiags
      ].map((diag) => {
        const severity = resolveSeverity(diag.code, this.rules);
        if (!severity) return null;
        const meta = getRuleMetadata(diag.code);
        return {
          code: diag.code,
          severity,
          message: diag.message,
          explanation: meta ? meta.rationale : null,
          suggestion: meta ? meta.suggestion : null,
          range: diag.range,
          sourceContext: lineAt(rec.source, diag.range.start.line)
        };
      }).filter(Boolean);
      this.workspaceDiagnosticsByFile.set(norm, combined);
    }
  }

  detectCycles() {
    const byFile = new Map();
    const state = new Map();
    const stack = [];
    const dfs = (node) => {
      state.set(node, 1);
      stack.push(node);
      const neighbors = this.dependencyGraph.get(node) || new Set();
      for (const next of neighbors) {
        const nextState = state.get(next) || 0;
        if (nextState === 1) {
          const start = stack.indexOf(next);
          const names = stack.slice(start).map((p) => (this.fileRecords.get(p) ? this.fileRecords.get(p).moduleName : fileStem(p)));
          names.push(names[0]);
          const rec = this.fileRecords.get(node);
          const imp = rec && rec.resolvedImports.find((r) => r.targetPath === next);
          if (!byFile.has(node)) byFile.set(node, []);
          byFile.get(node).push({
            code: 'NDA_WS_CYCLIC_IMPORT',
            severity: 'error',
            message: `Cyclic module import detected: ${names.join(' -> ')} (NRQ3029).`,
            range: imp ? imp.range : { start: { line: 0, column: 0, offset: 0 }, end: { line: 0, column: 0, offset: 0 } }
          });
        } else if (nextState === 0) {
          dfs(next);
        }
      }
      stack.pop();
      state.set(node, 2);
    };
    for (const node of this.dependencyGraph.keys()) {
      if ((state.get(node) || 0) === 0) dfs(node);
    }
    return byFile;
  }

  resolveCrossFileRefs(rec) {
    const diagnostics = [];
    const importsByAlias = new Map();
    for (const imp of rec.resolvedImports || []) {
      if (imp.status === 'resolved' && imp.targetPath) importsByAlias.set(imp.localAlias, imp.targetPath);
    }
    if (importsByAlias.size === 0) return diagnostics;
    const re = /\b([A-Za-z_]\w*)(\.|::)([A-Za-z_]\w*)/g;
    let match;
    while ((match = re.exec(rec.source)) !== null) {
      if (match.index > 0 && (rec.source[match.index - 1] === '.' || rec.source[match.index - 1] === ':')) continue;
      const alias = match[1];
      const member = match[3];
      const targetPath = importsByAlias.get(alias);
      if (!targetPath) continue;
      const targetRecord = this.fileRecords.get(targetPath);
      if (!targetRecord || !targetRecord.exports) continue;
      const memberStart = match.index + match[0].length - member.length;
      const range = makeRange(rec.source, memberStart, member.length);
      const exported = targetRecord.exports.get(member);
      if (!exported) {
        diagnostics.push({
          code: 'NDA_WS_UNRESOLVED_IMPORT_MEMBER',
          severity: 'error',
          message: `'${member}' is not exported by module '${targetRecord.moduleName}' (NRQ3011).`,
          range
        });
      } else if (exported.visibility === 'private') {
        diagnostics.push({
          code: 'NDA_WS_PRIVATE_ACCESS',
          severity: 'error',
          message: `Cannot access private member '${targetRecord.moduleName}.${member}' from another module (NRQ3030).`,
          range
        });
      }
    }
    return diagnostics;
  }

  indexWorkspace(rootDir = this.projectRoot) {
    if (rootDir) this.projectRoot = path.resolve(rootDir);
    this.fileRecords.clear();
    this.workspaceDiagnosticsByFile.clear();
    this.loadManifest();
    if (this.projectRoot) {
      for (const filePath of discoverNirqobaFiles(this.projectRoot)) {
        this.analyzeSingleRecord(filePath, fs.readFileSync(filePath, 'utf8'), null);
      }
      this.recomputeWorkspaceGraphAndDiagnostics();
    }
    return this.getSummary();
  }

  updateFile(filePath, source, version = null) {
    const norm = normalizePath(filePath);
    const existing = this.fileRecords.get(norm);
    if (existing && version !== null && existing.version === version && existing.source === source) {
      return { updated: false, affectedFiles: [] };
    }
    const affected = new Set([norm]);
    const oldDependents = this.dependentsMap.get(norm);
    if (oldDependents) for (const dep of oldDependents) affected.add(dep);
    this.analyzeSingleRecord(filePath, source, version);
    this.recomputeWorkspaceGraphAndDiagnostics();
    return { updated: true, affectedFiles: Array.from(affected) };
  }

  removeFile(filePath) {
    const norm = normalizePath(filePath);
    const affected = new Set();
    const oldDependents = this.dependentsMap.get(norm);
    if (oldDependents) for (const dep of oldDependents) affected.add(dep);
    this.fileRecords.delete(norm);
    this.workspaceDiagnosticsByFile.delete(norm);
    if (affected.size > 0) this.recomputeWorkspaceGraphAndDiagnostics();
    return Array.from(affected);
  }

  getFileDiagnostics(filePath) {
    const norm = normalizePath(filePath);
    const rec = this.fileRecords.get(norm);
    if (!rec) return [];
    const ws = this.workspaceDiagnosticsByFile.get(norm) || [];
    const all = [...rec.analysis.diagnostics, ...ws];
    const seen = new Set();
    const unique = [];
    for (const diag of all) {
      const key = `${diag.code}:${diag.range.start.offset}:${diag.range.end.offset}:${diag.message}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(diag);
      }
    }
    unique.sort((a, b) => a.range.start.offset - b.range.start.offset || a.range.end.offset - b.range.end.offset || a.code.localeCompare(b.code));
    return unique;
  }

  getAllDiagnostics() {
    const files = {};
    for (const [norm, rec] of this.fileRecords.entries()) {
      files[rec.filePath] = this.getFileDiagnostics(norm);
    }
    return { manifestDiagnostics: this.manifestDiagnostics.slice(), files };
  }

  getSummary() {
    return {
      projectRoot: this.projectRoot,
      hasManifest: Boolean(this.manifest),
      fileCount: this.fileRecords.size,
      moduleCount: this.filesByModuleName.size,
      manifestDiagnosticCount: this.manifestDiagnostics.length
    };
  }

  dispose() {
    this.fileRecords.clear();
    this.filesByModuleName.clear();
    this.dependencyGraph.clear();
    this.dependentsMap.clear();
    this.workspaceDiagnosticsByFile.clear();
  }
}

function createWorkspaceAnalyzer(options = {}) {
  return new WorkspaceAnalyzer(options);
}

function analyzeWorkspace(rootDir, options = {}) {
  const { projectRoot } = findProjectRoot(rootDir);
  const effectiveRoot = projectRoot || path.resolve(rootDir);
  const analyzer = new WorkspaceAnalyzer({ ...options, projectRoot: effectiveRoot });
  const summary = analyzer.indexWorkspace(effectiveRoot);
  const all = analyzer.getAllDiagnostics();
  return {
    ...summary,
    manifest: analyzer.manifest,
    manifestDiagnostics: all.manifestDiagnostics,
    files: all.files
  };
}

module.exports = {
  SCHEMA_VERSION,
  LANGUAGE_VERSION,
  PACKAGE_VERSION,
  Severity,
  RULE_REGISTRY,
  STDLIB_MODULES,
  IGNORED_DIRS,
  getRuleMetadata,
  analyzeFile,
  diagnoseSource,
  analyzeSemantics,
  analyzeMemory,
  analyzeFfi,
  validateEdits,
  applyEdits,
  getFixesForDiagnostic,
  getFixAllAction,
  formatHoverForDiagnostic,
  getHoversAtPosition,
  parseNirqobaToml,
  findProjectRoot,
  discoverNirqobaFiles,
  normalizePath,
  computeModuleIdentity,
  WorkspaceAnalyzer,
  createWorkspaceAnalyzer,
  analyzeWorkspace
};
