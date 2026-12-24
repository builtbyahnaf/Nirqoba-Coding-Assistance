'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  DEFAULT_FILE_MODE,
  EXECUTABLE_MODE,
  normalizeArchivePath,
  createTarGz,
  listTarGzEntries,
  collectDirectoryFiles,
  createPackageTarball,
  writePackageTarball
} = require('../src/packaging/archive');
const { PackagingError } = require('../src/packaging/errors');
const { hashContent } = require('../src/packaging/util');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nca-archive-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('createTarGz produces deterministic sorted archives with fixed metadata', () => {
  const entries = [
    { path: 'bin/nca.js', content: '#!/usr/bin/env node\nconsole.log("nca");\n' },
    { path: 'package.json', content: '{"name":"demo"}\n' },
    { path: 'src/index.js', content: "'use strict';\nmodule.exports = {};\n", mode: 0o600 }
  ];
  const first = createTarGz(entries);
  const second = createTarGz(entries.slice().reverse());
  assert.deepEqual(first, second);
  assert.equal(first[4], 0);
  assert.equal(first[5], 0);
  assert.equal(first[6], 0);
  assert.equal(first[7], 0);
  assert.equal(first[9], 255);

  const listed = listTarGzEntries(first, { includeContent: true });
  assert.deepEqual(
    listed.map((entry) => entry.path),
    ['bin/nca.js', 'package.json', 'src/index.js']
  );
  assert.equal(listed[0].mode, EXECUTABLE_MODE);
  assert.equal(listed[1].mode, DEFAULT_FILE_MODE);
  assert.equal(listed[2].mode, 0o600);
  assert.equal(listed.every((entry) => entry.mtime === 0 && entry.type === '0'), true);
  assert.equal(listed[0].content.toString('utf8'), entries[0].content);
  assert.equal(listed[1].size, Buffer.byteLength(entries[1].content));
  assert.equal(listed[2].content.toString('utf8'), entries[2].content);
});

test('createTarGz supports empty archives and long paths that fit the ustar prefix field', () => {
  const empty = createTarGz([]);
  assert.deepEqual(listTarGzEntries(empty), []);

  const longPath = `deep/nested/${'a'.repeat(70)}/${'b'.repeat(60)}.js`;
  assert.equal(longPath.length > 100, true);
  const archive = createTarGz([{ path: longPath, content: 'module.exports = 1;\n' }]);
  const listed = listTarGzEntries(archive, { includeContent: true });
  assert.equal(listed.length, 1);
  assert.equal(listed[0].path, longPath);
  assert.equal(listed[0].content.toString('utf8'), 'module.exports = 1;\n');

  assert.throws(
    () => createTarGz([{ path: 'c'.repeat(120), content: 'x' }]),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_ARCHIVE_INVALID'
      && error.details.reason === 'path-too-long'
  );
  assert.throws(
    () => createTarGz([{ path: `${'d'.repeat(160)}/${'e'.repeat(120)}`, content: 'x' }]),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_ARCHIVE_INVALID'
      && error.details.reason === 'path-too-long'
  );
});

test('archive path validation rejects unsafe and duplicate entry paths', () => {
  assert.equal(normalizeArchivePath('./src\\index.js'), 'src/index.js');
  for (const bad of ['', '/abs/path', '../escape', 'dir/../escape', 'C:\\drive\\file.js', 'a\0b']) {
    assert.throws(
      () => normalizeArchivePath(bad),
      (error) => error instanceof PackagingError
        && error.code === 'NCA_PACKAGE_ARCHIVE_INVALID'
        && error.details.reason === 'invalid-path'
    );
  }
  assert.throws(
    () => createTarGz([
      { path: 'a.js', content: '1' },
      { path: './a.js', content: '2' }
    ]),
    (error) => error instanceof PackagingError && error.details.reason === 'duplicate-path'
  );
  assert.throws(
    () => createTarGz('not-an-array'),
    (error) => error instanceof TypeError
  );
  assert.throws(
    () => createTarGz([{ path: 'bad.js', content: 42 }]),
    (error) => error instanceof PackagingError && error.details.reason === 'invalid-content'
  );
});

test('listTarGzEntries rejects invalid gzip and non-buffer input', () => {
  assert.throws(
    () => listTarGzEntries('not-a-buffer'),
    (error) => error instanceof TypeError
  );
  assert.throws(
    () => listTarGzEntries(Buffer.from('not gzip')),
    (error) => error instanceof PackagingError
      && error.code === 'NCA_PACKAGE_ARCHIVE_INVALID'
      && error.details.reason === 'invalid-gzip'
  );
});

test('package tarballs collect directory files deterministically and write to disk', (t) => {
  const dir = tempDir(t);
  const packageDir = path.join(dir, 'package');
  fs.mkdirSync(path.join(packageDir, 'bin'), { recursive: true });
  fs.mkdirSync(path.join(packageDir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(packageDir, 'bin', 'nca.js'), '#!/usr/bin/env node\n');
  fs.writeFileSync(path.join(packageDir, 'src', 'index.js'), 'module.exports = 1;\n');
  fs.writeFileSync(path.join(packageDir, 'README.md'), '# Demo\n');

  assert.deepEqual(
    collectDirectoryFiles(packageDir).map((file) => file.path),
    ['README.md', 'bin/nca.js', 'src/index.js']
  );

  const first = createPackageTarball(packageDir);
  const second = createPackageTarball(packageDir, { prefix: 'package' });
  assert.deepEqual(first.buffer, second.buffer);
  assert.deepEqual(
    first.files.map((file) => file.path),
    ['package/README.md', 'package/bin/nca.js', 'package/src/index.js']
  );
  assert.equal(first.files.every((file) => file.bytes > 0 && /^[0-9a-f]{64}$/.test(file.sha256)), true);
  const listed = listTarGzEntries(first.buffer);
  assert.equal(listed[0].path, 'package/README.md');
  assert.equal(listed.find((entry) => entry.path === 'package/bin/nca.js').mode, EXECUTABLE_MODE);

  const tarballPath = path.join(dir, 'releases', 'demo-1.0.0.tgz');
  const written = writePackageTarball(packageDir, tarballPath);
  assert.equal(written.tarballPath, tarballPath);
  assert.equal(written.fileCount, 3);
  assert.equal(written.sha256, hashContent(fs.readFileSync(tarballPath)));
  assert.equal(written.bytes, fs.readFileSync(tarballPath).length);

  assert.throws(
    () => createPackageTarball(packageDir, { prefix: '../bad' }),
    (error) => error instanceof PackagingError && error.details.reason === 'invalid-path'
  );
  assert.throws(
    () => collectDirectoryFiles(path.join(dir, 'missing')),
    (error) => error instanceof PackagingError && error.code === 'NCA_PACKAGE_DIRECTORY_NOT_FOUND'
  );
  assert.throws(
    () => collectDirectoryFiles(path.join(packageDir, 'README.md')),
    (error) => error instanceof PackagingError && error.code === 'NCA_PACKAGE_DIRECTORY_NOT_FOUND'
  );
});
