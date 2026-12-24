'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { builtinModules, isBuiltin } = require('node:module');

const { PackagingError } = require('./errors');
const { compareText, isPathWithin, toPosixPath } = require('./util');

const BUILTIN_SET = new Set(builtinModules);
const SCANNED_EXTENSIONS = new Set(['.js', '.cjs', '.mjs']);

function isIdentifierStart(ch) {
  return /[A-Za-z_$]/.test(ch);
}

function isIdentifierPart(ch) {
  return /[A-Za-z0-9_$]/.test(ch);
}

function skipWhitespace(source, index) {
  let cursor = index;
  while (cursor < source.length && /\s/.test(source[cursor])) cursor += 1;
  return cursor;
}

function skipStringLiteral(source, start, quote) {
  let cursor = start + 1;
  while (cursor < source.length) {
    const ch = source[cursor];
    if (ch === '\\') {
      cursor += 2;
      continue;
    }
    if (quote !== '`' && (ch === '\n' || ch === '\r')) return cursor;
    if (ch === quote) return cursor + 1;
    cursor += 1;
  }
  return cursor;
}

function allowsRegexLiteral(lastToken) {
  if (!lastToken) return true;
  if (lastToken === ')' || lastToken === ']') return false;
  if (/^[A-Za-z0-9_$]+$/.test(lastToken)) {
    return ['return', 'throw', 'case', 'delete', 'typeof', 'void', 'in', 'of', 'yield', 'await', 'else', 'do'].includes(lastToken);
  }
  return true;
}

function skipRegexLiteral(source, start) {
  let cursor = start + 1;
  let inClass = false;
  while (cursor < source.length) {
    const ch = source[cursor];
    if (ch === '\\') {
      cursor += 2;
      continue;
    }
    if (ch === '\n' || ch === '\r') return -1;
    if (ch === '[') inClass = true;
    else if (ch === ']') inClass = false;
    else if (ch === '/' && !inClass) {
      cursor += 1;
      while (cursor < source.length && /[A-Za-z]/.test(source[cursor])) cursor += 1;
      return cursor;
    }
    cursor += 1;
  }
  return -1;
}

function parseRequireCall(source, start) {
  let cursor = skipWhitespace(source, start);
  if (source[cursor] !== '(') return null;
  cursor = skipWhitespace(source, cursor + 1);
  const quote = source[cursor];
  if (quote !== '\'' && quote !== '"') return null;
  cursor += 1;
  let specifier = '';
  let closed = false;
  while (cursor < source.length) {
    const ch = source[cursor];
    if (ch === '\\') {
      if (cursor + 1 >= source.length) return null;
      specifier += source[cursor + 1];
      cursor += 2;
      continue;
    }
    if (ch === quote) {
      cursor += 1;
      closed = true;
      break;
    }
    if (ch === '\n' || ch === '\r') return null;
    specifier += ch;
    cursor += 1;
  }
  if (!closed) return null;
  cursor = skipWhitespace(source, cursor);
  if (source[cursor] !== ')') return null;
  return { specifier, nextIndex: cursor + 1 };
}

/**
 * Extracts literal CommonJS require specifiers from JavaScript source while
 * ignoring comments, string contents, regex literals, and computed requires.
 * Specifiers are returned once each in source order.
 *
 * @param {string} source
 * @returns {Array<string>}
 */
function extractRequireSpecifiers(source) {
  if (typeof source !== 'string') {
    throw new TypeError('extractRequireSpecifiers(source): source must be a string');
  }
  const results = [];
  const seen = new Set();
  let cursor = 0;
  let lastToken = '';
  if (source.startsWith('#!')) {
    while (cursor < source.length && source[cursor] !== '\n') cursor += 1;
  }
  while (cursor < source.length) {
    const ch = source[cursor];
    const next = source[cursor + 1];
    if (ch === '/' && next === '/') {
      cursor += 2;
      while (cursor < source.length && source[cursor] !== '\n') cursor += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      cursor += 2;
      while (cursor < source.length && !(source[cursor] === '*' && source[cursor + 1] === '/')) cursor += 1;
      cursor = Math.min(source.length, cursor + 2);
      continue;
    }
    if (ch === '\'' || ch === '"' || ch === '`') {
      cursor = skipStringLiteral(source, cursor, ch);
      lastToken = ch;
      continue;
    }
    if (ch === '/' && allowsRegexLiteral(lastToken)) {
      const regexEnd = skipRegexLiteral(source, cursor);
      if (regexEnd !== -1) {
        cursor = regexEnd;
        lastToken = ')';
        continue;
      }
    }
    if (isIdentifierStart(ch) && (cursor === 0 || (!isIdentifierPart(source[cursor - 1]) && source[cursor - 1] !== '.'))) {
      let end = cursor;
      while (end < source.length && isIdentifierPart(source[end])) end += 1;
      const word = source.slice(cursor, end);
      if (word === 'require') {
        const parsed = parseRequireCall(source, end);
        if (parsed) {
          if (!seen.has(parsed.specifier)) {
            seen.add(parsed.specifier);
            results.push(parsed.specifier);
          }
          cursor = parsed.nextIndex;
          lastToken = ')';
          continue;
        }
      }
      cursor = end;
      lastToken = word;
      continue;
    }
    if (!/\s/.test(ch)) lastToken = ch;
    cursor += 1;
  }
  return results;
}

/**
 * Classifies a require specifier as builtin, relative, or external.
 *
 * @param {string} specifier
 * @returns {'builtin' | 'relative' | 'external'}
 */
function classifySpecifier(specifier) {
  if (typeof specifier !== 'string' || specifier.length === 0) {
    throw new TypeError('classifySpecifier(specifier): specifier must be a non-empty string');
  }
  if (specifier.startsWith('.')) return 'relative';
  if (specifier.startsWith('node:')) return 'builtin';
  if (typeof isBuiltin === 'function') {
    return isBuiltin(specifier) ? 'builtin' : 'external';
  }
  const root = specifier.split('/')[0];
  return BUILTIN_SET.has(specifier) || BUILTIN_SET.has(root) ? 'builtin' : 'external';
}

function statOrNull(targetPath) {
  try {
    return fs.statSync(targetPath);
  } catch {
    return null;
  }
}

/**
 * Resolves a relative require specifier from a JavaScript file, trying the
 * exact path, JavaScript/JSON extensions, and directory index files.
 *
 * @param {string} fromFile
 * @param {string} specifier
 * @returns {string | null}
 */
function resolveRelativeModule(fromFile, specifier) {
  if (typeof fromFile !== 'string' || fromFile.length === 0) {
    throw new TypeError('resolveRelativeModule(fromFile, specifier): fromFile must be a non-empty string');
  }
  if (typeof specifier !== 'string' || specifier.length === 0) {
    throw new TypeError('resolveRelativeModule(fromFile, specifier): specifier must be a non-empty string');
  }
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [
    base,
    `${base}.js`,
    `${base}.cjs`,
    `${base}.json`,
    path.join(base, 'index.js'),
    path.join(base, 'index.cjs'),
    path.join(base, 'index.json')
  ];
  for (const candidate of candidates) {
    const stats = statOrNull(candidate);
    if (stats && stats.isFile()) return path.resolve(candidate);
  }
  return null;
}

function readModuleSource(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    throw new PackagingError(`Failed to read shared core module at ${filePath}: ${error.message}`, {
      code: 'NCA_PACKAGE_READ_FAILED',
      details: {
        path: filePath,
        osCode: error && typeof error.code === 'string' ? error.code : null
      },
      cause: error
    });
  }
}

/**
 * Collects the full relative dependency closure reachable from a JavaScript
 * entry point. Builtin modules are skipped, relative JavaScript and JSON files
 * are included, and bare external dependencies are rejected so extracted
 * packages stay dependency-free.
 *
 * @param {string} entryPath
 * @param {{ rootDir?: string | null }} [options]
 * @returns {{
 *   entryPath: string,
 *   files: Array<string>,
 *   edges: Array<{ from: string, to: string, specifier: string }>
 * }}
 */
function collectRequireGraph(entryPath, options = {}) {
  if (typeof entryPath !== 'string' || entryPath.trim().length === 0) {
    throw new TypeError('collectRequireGraph(entryPath): entryPath must be a non-empty string');
  }
  const rootDir = typeof options.rootDir === 'string' && options.rootDir.length > 0
    ? path.resolve(options.rootDir)
    : null;
  const resolvedEntry = path.resolve(entryPath);
  const entryStats = statOrNull(resolvedEntry);
  if (!entryStats || !entryStats.isFile()) {
    throw new PackagingError(`Shared core entry point was not found: ${resolvedEntry}`, {
      code: 'NCA_PACKAGE_ENTRY_NOT_FOUND',
      details: { entryPath: resolvedEntry }
    });
  }

  const visited = new Set([resolvedEntry]);
  const queue = [resolvedEntry];
  const edges = [];
  let cursor = 0;
  while (cursor < queue.length) {
    const fromFile = queue[cursor];
    cursor += 1;
    const extension = path.extname(fromFile).toLowerCase();
    if (!SCANNED_EXTENSIONS.has(extension)) continue;
    const source = readModuleSource(fromFile);
    for (const specifier of extractRequireSpecifiers(source)) {
      const kind = classifySpecifier(specifier);
      if (kind === 'builtin') continue;
      if (kind === 'external') {
        throw new PackagingError(
          `Shared core dependency '${specifier}' in ${fromFile} is not supported in a standalone package.`,
          {
            code: 'NCA_PACKAGE_UNSUPPORTED_DEPENDENCY',
            details: {
              file: fromFile,
              specifier
            }
          }
        );
      }
      const resolved = resolveRelativeModule(fromFile, specifier);
      if (!resolved) {
        throw new PackagingError(
          `Required module '${specifier}' imported from ${fromFile} was not found.`,
          {
            code: 'NCA_PACKAGE_DEPENDENCY_NOT_FOUND',
            details: {
              file: fromFile,
              specifier
            }
          }
        );
      }
      if (rootDir && !isPathWithin(rootDir, resolved)) {
        throw new PackagingError(
          `Required module '${specifier}' imported from ${fromFile} resolves outside the core package root.`,
          {
            code: 'NCA_PACKAGE_DEPENDENCY_OUTSIDE_ROOT',
            details: {
              file: fromFile,
              specifier,
              resolved,
              rootDir
            }
          }
        );
      }
      edges.push({ from: fromFile, to: resolved, specifier });
      if (!visited.has(resolved)) {
        visited.add(resolved);
        queue.push(resolved);
      }
    }
  }

  const files = Array.from(visited).sort((left, right) => compareText(toPosixPath(left), toPosixPath(right)));
  edges.sort((left, right) => {
    return compareText(toPosixPath(left.from), toPosixPath(right.from))
      || compareText(toPosixPath(left.to), toPosixPath(right.to))
      || compareText(left.specifier, right.specifier);
  });
  return {
    entryPath: resolvedEntry,
    files,
    edges
  };
}

module.exports = {
  extractRequireSpecifiers,
  classifySpecifier,
  resolveRelativeModule,
  collectRequireGraph
};
