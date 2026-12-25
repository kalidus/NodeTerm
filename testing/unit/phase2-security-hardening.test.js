const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const tar = require('tar');

const {
  assertSafeOutboundUrl,
  isBlockedMetadataHost,
  isLoopbackHost,
  isPrivateHost
} = require('../../src/main/utils/ssrf-guard');

describe('Fase 2 — ssrf-guard', () => {
  it('bloquea metadata cloud y link-local', () => {
    assert.strictEqual(isBlockedMetadataHost('169.254.169.254'), true);
    assert.strictEqual(isBlockedMetadataHost('metadata.google.internal'), true);
    assert.strictEqual(
      assertSafeOutboundUrl('http://169.254.169.254/latest/meta-data/', { allowPrivate: true, allowLoopback: true }).ok,
      false
    );
  });

  it('bloquea loopback salvo allowLoopback', () => {
    assert.strictEqual(isLoopbackHost('127.0.0.1'), true);
    assert.strictEqual(assertSafeOutboundUrl('http://127.0.0.1:8080/').ok, false);
    assert.strictEqual(
      assertSafeOutboundUrl('http://127.0.0.1:8080/', { allowLoopback: true, allowPrivate: true }).ok,
      true
    );
  });

  it('bloquea privadas salvo allowPrivate', () => {
    assert.strictEqual(isPrivateHost('192.168.1.10'), true);
    assert.strictEqual(assertSafeOutboundUrl('http://192.168.1.10/').ok, false);
    assert.strictEqual(
      assertSafeOutboundUrl('https://192.168.1.10/status', { allowPrivate: true }).ok,
      true
    );
  });

  it('exige mismo origin cuando allowedOrigin está definido', () => {
    const ok = assertSafeOutboundUrl('https://cloud.example.com/remote.php/dav', {
      allowedOrigin: 'https://cloud.example.com'
    });
    assert.strictEqual(ok.ok, true);

    const bad = assertSafeOutboundUrl('https://evil.example/steal', {
      allowedOrigin: 'https://cloud.example.com'
    });
    assert.strictEqual(bad.ok, false);
  });

  it('rechaza protocolos no http(s)', () => {
    assert.strictEqual(assertSafeOutboundUrl('file:///etc/passwd').ok, false);
    assert.strictEqual(assertSafeOutboundUrl('ftp://example.com/').ok, false);
  });
});

describe('Fase 2 — Joplin tar-slip filter', () => {
  const { JoplinImportService } = (() => {
    // Cargar clase sin ejecutar import
    const mod = require('../../src/main/services/JoplinImportService');
    return { JoplinImportService: mod };
  })();

  it('rechaza rutas con .. y absolutas', () => {
    const tempDir = path.join(os.tmpdir(), 'nodeterm-joplin-test');
    assert.strictEqual(
      JoplinImportService.isSafeTarEntry({ path: '../evil.md' }, tempDir),
      false
    );
    assert.strictEqual(
      JoplinImportService.isSafeTarEntry({ path: '/etc/passwd' }, tempDir),
      false
    );
    assert.strictEqual(
      JoplinImportService.isSafeTarEntry({ path: 'notes/hello.md' }, tempDir),
      true
    );
  });

  it('rechaza enlaces simbólicos y hard links', () => {
    const tempDir = path.join(os.tmpdir(), 'nodeterm-joplin-test');
    assert.strictEqual(
      JoplinImportService.isSafeTarEntry({ path: 'link.md', type: 'SymbolicLink', linkpath: '/tmp/outside' }, tempDir),
      false
    );
    assert.strictEqual(
      JoplinImportService.isSafeTarEntry({ path: 'hard.md', type: 'Link', linkpath: 'notes/hello.md' }, tempDir),
      false
    );
  });
});

describe('Fase 2 — Joplin extract con tar 8', () => {
  const JoplinImportService = require('../../src/main/services/JoplinImportService');

  const joplinNote = `Hola Joplin

Cuerpo de prueba

id: abcdef0123456789abcdef0123456789
parent_id:
created_time: 2026-01-01 00:00:00Z
updated_time: 2026-01-01 00:00:00Z
type_: 1
title: Nota smoke
`;

  it('importa una nota desde un .jex real', async () => {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'nodeterm-jex-ok-'));
    try {
      const src = path.join(work, 'src');
      fs.mkdirSync(src);
      fs.writeFileSync(path.join(src, 'note.md'), joplinNote);
      const jex = path.join(work, 'export.jex');
      await tar.create({ file: jex, cwd: src }, ['note.md']);

      const result = await JoplinImportService.importJex(jex);
      assert.strictEqual(result.success, true);
      assert.strictEqual(result.structure.noteCount, 1);
      assert.strictEqual(result.structure.nodes[0].label, 'Nota smoke');
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  });

  it('no extrae path traversal ni symlink fuera del temporal', async () => {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'nodeterm-jex-evil-'));
    const outside = path.join(work, 'outside.md');
    try {
      fs.writeFileSync(outside, 'secreto\n');
      const src = path.join(work, 'src');
      fs.mkdirSync(src);
      fs.writeFileSync(path.join(src, 'ok.md'), joplinNote);
      fs.symlinkSync(outside, path.join(src, 'link.md'));

      const traversalTar = path.join(work, 'traversal.jex');
      await tar.create({ file: traversalTar, cwd: src, preservePaths: true }, ['../outside.md']);

      const symlinkTar = path.join(work, 'symlink.jex');
      await tar.create({ file: symlinkTar, cwd: src }, ['ok.md', 'link.md']);

      const extractDir = path.join(work, 'extract');
      fs.mkdirSync(extractDir);
      await tar.extract({
        file: traversalTar,
        cwd: extractDir,
        filter: (p, entry) => JoplinImportService.isSafeTarEntry(entry || { path: p }, extractDir)
      });
      await tar.extract({
        file: symlinkTar,
        cwd: extractDir,
        filter: (p, entry) => JoplinImportService.isSafeTarEntry(entry || { path: p }, extractDir)
      });

      assert.strictEqual(fs.existsSync(path.join(extractDir, 'ok.md')), true);
      assert.strictEqual(fs.existsSync(path.join(extractDir, 'outside.md')), false);
      assert.strictEqual(fs.existsSync(path.join(extractDir, 'link.md')), false);
      assert.strictEqual(fs.readFileSync(outside, 'utf8'), 'secreto\n');
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  });
});

describe('Fase 2 — validateImportFilePath para .jex', () => {
  const { validateImportFilePath } = require('../../src/main/handlers/system-handlers');

  it('acepta extensión .jex', () => {
    const res = validateImportFilePath('C:\\Users\\test\\export.jex');
    assert.strictEqual(res.ok, true);
  });

  it('rechaza archivos sensibles aunque tengan extensión rara', () => {
    // .env no está en allowlist
    const res = validateImportFilePath('C:\\Users\\test\\.env');
    assert.strictEqual(res.ok, false);
  });
});
