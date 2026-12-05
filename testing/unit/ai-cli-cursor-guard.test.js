const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

function loadCursorGuard() {
  const src = fs.readFileSync(path.join(__dirname, '../../src/utils/aiCliCursorGuard.js'), 'utf8');
  const wrapped = src
    .replace(/export const /g, 'const ')
    .replace(/export function /g, 'function ')
    + '\nmodule.exports = { sanitizeAiCliCursorWhileBusy, CSI_HIDE_CURSOR, CSI_SHOW_CURSOR, CSI_BLINK_OFF, createAiCliBusyCursorController, createSshTuiCursorGuard };';
  const module = { exports: {} };
  const fn = new Function('module', 'exports', wrapped);
  fn(module, module.exports);
  return module.exports;
}

const {
  sanitizeAiCliCursorWhileBusy,
  CSI_HIDE_CURSOR,
  CSI_SHOW_CURSOR,
  CSI_BLINK_OFF,
  createSshTuiCursorGuard
} = loadCursorGuard();

describe('sanitizeAiCliCursorWhileBusy', () => {
  it('quita show-cursor y deja hide', () => {
    const input = `hello${CSI_SHOW_CURSOR}world${CSI_HIDE_CURSOR}`;
    assert.strictEqual(
      sanitizeAiCliCursorWhileBusy(input),
      `helloworld${CSI_HIDE_CURSOR}`
    );
  });

  it('convierte ?12h y DECSCUSR parpadeante', () => {
    assert.strictEqual(sanitizeAiCliCursorWhileBusy('\x1b[?12h'), CSI_BLINK_OFF);
    assert.strictEqual(sanitizeAiCliCursorWhileBusy('\x1b[1 q'), '\x1b[2 q');
    assert.strictEqual(sanitizeAiCliCursorWhileBusy('\x1b[1q'), '\x1b[2 q');
  });

  it('tras ?12;25h añade ?12l sin quitar el set', () => {
    const out = sanitizeAiCliCursorWhileBusy('\x1b[?12;25h', { stripShowCursor: false });
    assert.ok(out.includes('\x1b[?12;25h'));
    assert.ok(out.includes(CSI_BLINK_OFF));
  });
});

describe('createSshTuiCursorGuard', () => {
  it('eco / CUP de prompt no suprime', () => {
    const written = [];
    const guard = createSshTuiCursorGuard({
      writeLocal: (c) => written.push(c),
      idleMs: 50
    });
    assert.strictEqual(guard.prepare('a'), 'a');
    assert.strictEqual(
      guard.prepare('\x1b[1;1H\x1b[2;1H\x1b[3;1Hprompt$ '),
      '\x1b[1;1H\x1b[2;1H\x1b[3;1Hprompt$ '
    );
    assert.strictEqual(guard.isSuppressed(), false);
    assert.strictEqual(written.length, 0);
    guard.dispose();
  });

  it('ráfaga de bytes sin blink/?25 no suprime (ls/MOTD)', () => {
    const written = [];
    const guard = createSshTuiCursorGuard({
      writeLocal: (c) => written.push(c),
      idleMs: 50
    });
    guard.prepare('x'.repeat(5000));
    assert.strictEqual(guard.isSuppressed(), false);
    assert.strictEqual(written.length, 0);
    guard.dispose();
  });

  it('alternar ?25h/?25l suprime y filtra show-cursor', () => {
    const written = [];
    const guard = createSshTuiCursorGuard({
      writeLocal: (c) => written.push(c),
      idleMs: 50
    });
    guard.prepare(`a${CSI_HIDE_CURSOR}`);
    const out = guard.prepare(`b${CSI_SHOW_CURSOR}`);
    assert.strictEqual(guard.isSuppressed(), true);
    assert.ok(written.some((w) => w.includes(CSI_HIDE_CURSOR)));
    assert.strictEqual(out.includes(CSI_SHOW_CURSOR), false);
    guard.dispose();
  });

  it('?12h no oculta caret; solo apaga blink DEC', () => {
    const written = [];
    const guard = createSshTuiCursorGuard({
      writeLocal: (c) => written.push(c),
      idleMs: 50
    });
    const out = guard.prepare('x\x1b[?12hy');
    assert.strictEqual(guard.isSuppressed(), false);
    assert.strictEqual(written.length, 0);
    assert.ok(out.includes(CSI_BLINK_OFF));
    assert.ok(out.includes('x'));
    assert.ok(out.includes('y'));
    guard.dispose();
  });
});
