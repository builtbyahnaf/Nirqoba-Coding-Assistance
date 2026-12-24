'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const { PackagingError } = require('./errors');
const { compareText, hashContent, toPosixPath } = require('./util');

const BLOCK_SIZE = 512;
const DEFAULT_FILE_MODE = 0o644;
const EXECUTABLE_MODE = 0o755;

function archiveError(message, details = {}, cause) {
  return new PackagingError(message, {
    code: 'NCA_PACKAGE_ARCHIVE_INVALID',
    details,
    cause
  });
}

function normalizeArchivePath(entryPath) {
  if (typeof entryPath !== 'string' || entryPath.length === 0) {
    throw archiveError('Archive entry path must be a non-empty string.', { path: entryPath, reason: 'invalid-path' });
  }
  const normalized = toPosixPath(entryPath).replace(/^\.\//, '');
  if (
    normalized.length === 0
    || normalized.startsWith('/')
    || /^[A-Za-z]:/.test(normalized)
    || normalized.includes('\0')
    || normalized.split('/').includes('..')
  ) {
    throw archiveError(`Archive entry path is not a safe relative path: ${entryPath}`, {
      path: entryPath,
      reason: 'invalid-path'
    });
  }
  return normalized;
}

function normalizePrefix(prefix) {
  if (prefix === undefined || prefix === null || prefix === '') return '';
  const normalized = normalizeArchivePath(prefix).replace(/\/+$/, '');
  if (normalized.length === 0) {
    throw archiveError(`Archive prefix is not valid: ${prefix}`, { path: prefix, reason: 'invalid-path' });
  }
  return normalized;
}

function defaultMode(entryPath, content) {
  const isShebang = content.length >= 2 && content[0] === 0x23 && content[1] === 0x21;
  if (isShebang) return EXECUTABLE_MODE;
  return DEFAULT_FILE_MODE;
}

function writeBytes(header, offset, bytes) {
  bytes.copy(header, offset);
}

function writeOctal(header, offset, length, value) {
  if (!Number.isInteger(value) || value < 0) {
    throw archiveError(`Invalid numeric archive field value: ${value}`, { reason: 'invalid-number' });
  }
  const digits = length - 1;
  const octal = value.toString(8);
  if (octal.length > digits) {
    throw archiveError(`Archive numeric field overflows ${length} bytes: ${value}`, { reason: 'number-overflow' });
  }
  header.write(octal.padStart(digits, '0'), offset, digits, 'ascii');
  header[offset + digits] = 0;
}

function splitTarPath(normalizedPath) {
  const fullBytes = Buffer.from(normalizedPath, 'utf8');
  if (fullBytes.length <= 100) {
    return { nameBytes: fullBytes, prefixBytes: Buffer.alloc(0) };
  }
  let splitIndex = normalizedPath.lastIndexOf('/');
  while (splitIndex > 0) {
    const prefixPart = normalizedPath.slice(0, splitIndex);
    const namePart = normalizedPath.slice(splitIndex + 1);
    const prefixBytes = Buffer.from(prefixPart, 'utf8');
    const nameBytes = Buffer.from(namePart, 'utf8');
    if (prefixBytes.length <= 155 && nameBytes.length > 0 && nameBytes.length <= 100) {
      return { nameBytes, prefixBytes };
    }
    splitIndex = normalizedPath.lastIndexOf('/', splitIndex - 1);
  }
  throw archiveError(`Archive entry path is too long for a portable ustar header: ${normalizedPath}`, {
    path: normalizedPath,
    reason: 'path-too-long'
  });
}

function createTarHeader(entryPath, content, mode) {
  const { nameBytes, prefixBytes } = splitTarPath(entryPath);
  const header = Buffer.alloc(BLOCK_SIZE, 0);
  writeBytes(header, 0, nameBytes);
  writeOctal(header, 100, 8, mode);
  writeOctal(header, 108, 8, 0);
  writeOctal(header, 116, 8, 0);
  writeOctal(header, 124, 12, content.length);
  writeOctal(header, 136, 12, 0);
  header.fill(0x20, 148, 156);
  header[156] = '0'.charCodeAt(0);
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');
  writeBytes(header, 345, prefixBytes);
  let checksum = 0;
  for (let index = 0; index < BLOCK_SIZE; index += 1) checksum += header[index];
  const checksumText = checksum.toString(8).padStart(6, '0');
  header.write(checksumText, 148, 6, 'ascii');
  header[154] = 0;
  header[155] = 0x20;
  return header;
}

function normalizeEntry(input, index) {
  if (!input || typeof input !== 'object') {
    throw archiveError(`Archive entry at index ${index} must be an object.`, { index, reason: 'invalid-entry' });
  }
  const normalizedPath = normalizeArchivePath(input.path);
  let content;
  if (Buffer.isBuffer(input.content)) {
    content = input.content;
  } else if (typeof input.content === 'string') {
    content = Buffer.from(input.content, 'utf8');
  } else {
    throw archiveError(`Archive entry '${normalizedPath}' must have string or Buffer content.`, {
      path: normalizedPath,
      reason: 'invalid-content'
    });
  }
  const mode = Number.isInteger(input.mode) ? (input.mode & 0o777) : defaultMode(normalizedPath, content);
  return { path: normalizedPath, content, mode };
}

function normalizeEntries(entries) {
  if (!Array.isArray(entries)) {
    throw new TypeError('createTarGz(entries): entries must be an array');
  }
  const seen = new Set();
  const normalized = entries.map((entry, index) => normalizeEntry(entry, index));
  for (const entry of normalized) {
    if (seen.has(entry.path)) {
      throw archiveError(`Duplicate archive entry path: ${entry.path}`, {
        path: entry.path,
        reason: 'duplicate-path'
      });
    }
    seen.add(entry.path);
  }
  normalized.sort((left, right) => compareText(left.path, right.path));
  return normalized;
}

/**
 * Builds a deterministic gzip-compressed ustar archive. Entries are sorted by
 * path, timestamps and ownership are fixed, and shebang files receive 0755
 * permissions independent of the host filesystem.
 *
 * @param {Array<{ path: string, content: Buffer | string, mode?: number }>} entries
 * @returns {Buffer}
 */
function createTarGz(entries) {
  const normalized = normalizeEntries(entries);
  const chunks = [];
  for (const entry of normalized) {
    chunks.push(createTarHeader(entry.path, entry.content, entry.mode));
    chunks.push(entry.content);
    const remainder = entry.content.length % BLOCK_SIZE;
    if (remainder !== 0) {
      chunks.push(Buffer.alloc(BLOCK_SIZE - remainder, 0));
    }
  }
  chunks.push(Buffer.alloc(BLOCK_SIZE * 2, 0));
  const tar = Buffer.concat(chunks);
  const gzipped = zlib.gzipSync(tar, { level: 9 });
  if (gzipped.length >= 10) {
    gzipped[4] = 0;
    gzipped[5] = 0;
    gzipped[6] = 0;
    gzipped[7] = 0;
    gzipped[9] = 255;
  }
  return gzipped;
}

function isZeroBlock(block) {
  for (let index = 0; index < block.length; index += 1) {
    if (block[index] !== 0) return false;
  }
  return true;
}

function readFieldText(block, offset, length) {
  let end = offset;
  const limit = offset + length;
  while (end < limit && block[end] !== 0) end += 1;
  return block.toString('utf8', offset, end);
}

function readOctal(block, offset, length, fieldName) {
  const raw = readFieldText(block, offset, length).trim();
  if (raw.length === 0) return 0;
  if (!/^[0-7]+$/.test(raw)) {
    throw archiveError(`Tar ${fieldName} field is not octal: '${raw}'`, { field: fieldName, reason: 'invalid-tar' });
  }
  return parseInt(raw, 8);
}

/**
 * Reads a gzip-compressed ustar archive produced by createTarGz. Useful for
 * verifying release tarballs without relying on external tar tools.
 *
 * @param {Buffer} archiveBuffer
 * @param {{ includeContent?: boolean }} [options]
 * @returns {Array<{ path: string, size: number, mode: number, mtime: number, type: string, content?: Buffer }>}
 */
function listTarGzEntries(archiveBuffer, options = {}) {
  if (!Buffer.isBuffer(archiveBuffer)) {
    throw new TypeError('listTarGzEntries(archiveBuffer): archiveBuffer must be a Buffer');
  }
  let tar;
  try {
    tar = zlib.gunzipSync(archiveBuffer);
  } catch (error) {
    throw archiveError(`Archive is not valid gzip data: ${error.message}`, { reason: 'invalid-gzip' }, error);
  }
  const includeContent = options && options.includeContent === true;
  const entries = [];
  let offset = 0;
  while (offset + BLOCK_SIZE <= tar.length) {
    const header = tar.subarray(offset, offset + BLOCK_SIZE);
    if (isZeroBlock(header)) break;
    const name = readFieldText(header, 0, 100);
    const prefix = readFieldText(header, 345, 155);
    const mode = readOctal(header, 100, 8, 'mode');
    const size = readOctal(header, 124, 12, 'size');
    const mtime = readOctal(header, 136, 12, 'mtime');
    const type = String.fromCharCode(header[156] || '0'.charCodeAt(0));
    if (type !== '0') {
      throw archiveError(`Unsupported tar entry type '${type}' for ${name}.`, { path: name, reason: 'unsupported-type' });
    }
    const contentOffset = offset + BLOCK_SIZE;
    const contentEnd = contentOffset + size;
    if (contentEnd > tar.length) {
      throw archiveError('Tar entry content extends past the end of the archive.', { path: name, reason: 'invalid-tar' });
    }
    const entryPath = prefix ? `${prefix}/${name}` : name;
    const record = { path: entryPath, size, mode, mtime, type };
    if (includeContent) record.content = Buffer.from(tar.subarray(contentOffset, contentEnd));
    entries.push(record);
    offset = contentOffset + Math.ceil(size / BLOCK_SIZE) * BLOCK_SIZE;
  }
  return entries;
}

/**
 * Recursively collects files under a directory in deterministic path order.
 *
 * @param {string} directoryPath
 * @returns {Array<{ path: string, absolutePath: string }>}
 */
function collectDirectoryFiles(directoryPath) {
  if (typeof directoryPath !== 'string' || directoryPath.trim().length === 0) {
    throw new TypeError('collectDirectoryFiles(directoryPath): directoryPath must be a non-empty string');
  }
  const root = path.resolve(directoryPath);
  let stats;
  try {
    stats = fs.statSync(root);
  } catch (error) {
    throw new PackagingError(`Directory was not found for packaging: ${root}`, {
      code: 'NCA_PACKAGE_DIRECTORY_NOT_FOUND',
      details: { directoryPath: root },
      cause: error
    });
  }
  if (!stats.isDirectory()) {
    throw new PackagingError(`Packaging input is not a directory: ${root}`, {
      code: 'NCA_PACKAGE_DIRECTORY_NOT_FOUND',
      details: { directoryPath: root }
    });
  }
  const results = [];
  function walk(currentDir) {
    const names = fs.readdirSync(currentDir, { withFileTypes: true })
      .map((entry) => entry.name)
      .sort(compareText);
    for (const name of names) {
      const absolutePath = path.join(currentDir, name);
      const entryStats = fs.lstatSync(absolutePath);
      if (entryStats.isDirectory()) {
        walk(absolutePath);
      } else if (entryStats.isFile()) {
        results.push({
          path: toPosixPath(path.relative(root, absolutePath)),
          absolutePath
        });
      } else {
        throw archiveError(`Unsupported directory entry for packaging: ${absolutePath}`, {
          path: absolutePath,
          reason: 'unsupported-entry'
        });
      }
    }
  }
  walk(root);
  results.sort((left, right) => compareText(left.path, right.path));
  return results;
}

/**
 * Builds a deterministic npm-style tarball buffer for a directory.
 *
 * @param {string} packageDir
 * @param {{ prefix?: string }} [options]
 * @returns {{ buffer: Buffer, files: Array<{ path: string, bytes: number, sha256: string }> }}
 */
function createPackageTarball(packageDir, options = {}) {
  const prefix = normalizePrefix(options && options.prefix !== undefined ? options.prefix : 'package');
  const files = collectDirectoryFiles(packageDir);
  const entries = files.map((file) => {
    const archivePath = prefix ? `${prefix}/${file.path}` : file.path;
    return {
      path: archivePath,
      content: fs.readFileSync(file.absolutePath)
    };
  });
  const normalized = normalizeEntries(entries);
  const buffer = createTarGz(normalized);
  return {
    buffer,
    files: normalized.map((entry) => ({
      path: entry.path,
      bytes: entry.content.length,
      sha256: hashContent(entry.content)
    }))
  };
}

/**
 * Writes a deterministic tarball for a directory to disk.
 *
 * @param {string} packageDir
 * @param {string} tarballPath
 * @param {{ prefix?: string, cwd?: string }} [options]
 * @returns {{ tarballPath: string, bytes: number, sha256: string, fileCount: number, files: Array<{ path: string, bytes: number, sha256: string }> }}
 */
function writePackageTarball(packageDir, tarballPath, options = {}) {
  if (typeof tarballPath !== 'string' || tarballPath.trim().length === 0) {
    throw new TypeError('writePackageTarball(packageDir, tarballPath): tarballPath must be a non-empty string');
  }
  const cwd = typeof options.cwd === 'string' && options.cwd.length > 0 ? options.cwd : process.cwd();
  const resolvedTarball = path.resolve(cwd, tarballPath);
  const { buffer, files } = createPackageTarball(packageDir, options);
  try {
    fs.mkdirSync(path.dirname(resolvedTarball), { recursive: true });
    fs.writeFileSync(resolvedTarball, buffer);
  } catch (error) {
    throw new PackagingError(`Failed to write tarball ${resolvedTarball}: ${error.message}`, {
      code: 'NCA_PACKAGE_WRITE_FAILED',
      details: {
        path: resolvedTarball,
        osCode: error && typeof error.code === 'string' ? error.code : null
      },
      cause: error
    });
  }
  return {
    tarballPath: resolvedTarball,
    bytes: buffer.length,
    sha256: hashContent(buffer),
    fileCount: files.length,
    files
  };
}

module.exports = {
  BLOCK_SIZE,
  DEFAULT_FILE_MODE,
  EXECUTABLE_MODE,
  normalizeArchivePath,
  createTarGz,
  listTarGzEntries,
  collectDirectoryFiles,
  createPackageTarball,
  writePackageTarball
};
