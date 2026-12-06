const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

function loadCursorGuard() {
  const src = fs.readFileSync(path.join(__dirname, '../../src/utils/aiCliCursorGuard.js'), 'utf8');
  const wrapped = src
    .replace(/export const /g, 'const ')
    .replace(/export function /g, 'function ')
    + '\nmodule.exports = { sanitizeAiCliCursorWhileBusy, sanitizeAiCliCursorWhileTyping, stripCursorVisibilityCsi, CSI_HIDE_CURSOR, CSI_SHOW_CURSOR, CSI_BLINK_OFF, createAiCliBusyCursorController, createSshTuiCursorGuard };';
  const module = { exports: {} };
  const fn = new Function('module', 'exports', wrapped);
  fn(module, module.exports);
  return module.exports;
}

const {
  sanitizeAiCliCursorWhileBusy,
  sanitizeAiCliCursorWhileTyping,
  stripCursorVisibilityCsi,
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

describe('stripCursorVisibilityCsi / sanitizeAiCliCursorWhileTyping', () => {
  it('quita ?25h y ?25l', () => {
    assert.strictEqual(
      stripCursorVisibilityCsi(`a${CSI_HIDE_CURSOR}b${CSI_SHOW_CURSOR}c`),
      'abc'
    );
  });

  it('saca 25 de listas Pm', () => {
    assert.strictEqual(stripCursorVisibilityCsi('\x1b[?12;25h'), '\x1b[?12h');
    assert.strictEqual(stripCursorVisibilityCsi('\x1b[?25;12l'), '\x1b[?12l');
  });

  it('tipado: sin ?25 y blink DEC off', () => {
    const out = sanitizeAiCliCursorWhileTyping(`x\x1b[?12h\x1b[1 q${CSI_HIDE_CURSOR}y`);
    assert.strictEqual(out.includes(CSI_HIDE_CURSOR), false);
    assert.strictEqual(out.includes(CSI_SHOW_CURSOR), false);
    assert.ok(out.includes(CSI_BLINK_OFF));
    assert.ok(out.includes('\x1b[2 q'));
    assert.ok(out.includes('x'));
    assert.ok(out.includes('y'));
  });

  it('tipado conserva CUP y cursor-up (readline / historial)', () => {
    const out = sanitizeAiCliCursorWhileTyping('x\x1b[10;10H\x1b[Ay');
    assert.ok(out.includes('\x1b[10;10H'));
    assert.ok(out.includes('\x1b[A'));
    assert.ok(out.includes('x'));
    assert.ok(out.includes('y'));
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

  it('early-out sin ESC: eco plano idéntico y sin HIDE en calma', () => {
    const written = [];
    const guard = createSshTuiCursorGuard({
      writeLocal: (c) => written.push(c),
      setCursorBlink: () => {},
      idleMs: 50,
      typingGraceMs: 400
    });
    assert.strictEqual(guard.prepare('hola'), 'hola');
    guard.noteUserInput();
    assert.strictEqual(guard.prepare('xyz'), 'xyz');
    assert.strictEqual(guard.isSuppressed(), false);
    assert.strictEqual(written.some((w) => w.includes(CSI_HIDE_CURSOR)), false);
    guard.dispose();
  });

  it('early-out sin ESC durante suppress sigue oculto y refresca idle', () => {
    const written = [];
    const guard = createSshTuiCursorGuard({
      writeLocal: (c) => written.push(c),
      idleMs: 80,
      typingGraceMs: 400
    });
    guard.prepare(CSI_HIDE_CURSOR);
    guard.prepare(CSI_SHOW_CURSOR);
    assert.strictEqual(guard.isSuppressed(), true);
    written.length = 0;
    assert.strictEqual(guard.prepare('a'), 'a');
    assert.strictEqual(guard.isSuppressed(), true);
    assert.strictEqual(written.some((w) => w.includes(CSI_SHOW_CURSOR)), false);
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

  it('con noteUserInput en calma no hay suppress ni blinkOff', () => {
    const written = [];
    const blinkCalls = [];
    const guard = createSshTuiCursorGuard({
      writeLocal: (c) => written.push(c),
      setCursorBlink: (v) => blinkCalls.push(v),
      idleMs: 50,
      typingGraceMs: 400,
      preferredBlink: true
    });
    guard.noteUserInput();
    assert.strictEqual(blinkCalls.includes(false), false);
    assert.strictEqual(written.some((w) => w.includes(CSI_HIDE_CURSOR)), false);
    assert.strictEqual(guard.prepare('hola'), 'hola');
    assert.strictEqual(guard.isSuppressed(), false);
    guard.dispose();
  });

  it('en gracia de tipado en calma: strip ?25, CUP intacto, sin blinkOff ni suppress', () => {
    const written = [];
    const blinkCalls = [];
    const guard = createSshTuiCursorGuard({
      writeLocal: (c) => written.push(c),
      idleMs: 50,
      typingGraceMs: 400,
      setCursorBlink: (v) => blinkCalls.push(v)
    });
    guard.noteUserInput();
    const out = guard.prepare(`x\x1b[?12h\x1b[1 q${CSI_HIDE_CURSOR}\x1b[3;3Hy`);
    assert.strictEqual(out.includes(CSI_HIDE_CURSOR), false);
    assert.strictEqual(out.includes(CSI_SHOW_CURSOR), false);
    assert.ok(out.includes('\x1b[3;3H'));
    assert.ok(out.includes(CSI_BLINK_OFF));
    assert.ok(out.includes('\x1b[2 q'));
    assert.strictEqual(guard.isSuppressed(), false);
    assert.strictEqual(written.some((w) => w.includes(CSI_HIDE_CURSOR)), false);
    assert.strictEqual(blinkCalls.includes(false), false);
    guard.dispose();
  });

  it('tipar en calma no entra en suppress aunque el eco alterne ?25 (agy idle)', () => {
    const written = [];
    const guard = createSshTuiCursorGuard({
      writeLocal: (c) => written.push(c),
      idleMs: 500,
      typingGraceMs: 400
    });
    guard.noteUserInput();
    guard.prepare(`a${CSI_HIDE_CURSOR}`);
    const out = guard.prepare(`b${CSI_SHOW_CURSOR}`);
    assert.strictEqual(guard.isSuppressed(), false);
    assert.strictEqual(written.some((w) => w.includes(CSI_HIDE_CURSOR)), false);
    assert.strictEqual(out.includes(CSI_SHOW_CURSOR), false);
    assert.strictEqual(out.includes(CSI_HIDE_CURSOR), false);
    assert.strictEqual(guard.prepare('c'), 'c');
    assert.strictEqual(guard.isSuppressed(), false);
    guard.dispose();
  });

  it('sin tipado, ?12h sigue convirtiéndose a ?12l', () => {
    const guard = createSshTuiCursorGuard({ idleMs: 50, typingGraceMs: 400 });
    const out = guard.prepare('x\x1b[?12hy');
    assert.ok(out.includes(CSI_BLINK_OFF));
    assert.strictEqual(out.includes('\x1b[?12h'), false);
    guard.dispose();
  });

  it('noteUserInput durante suppress NO hace SHOW (caret sigue oculto)', () => {
    const written = [];
    const blinkCalls = [];
    const guard = createSshTuiCursorGuard({
      writeLocal: (c) => written.push(c),
      setCursorBlink: (v) => blinkCalls.push(v),
      idleMs: 500,
      typingGraceMs: 400,
      preferredBlink: true
    });
    guard.prepare(`a${CSI_HIDE_CURSOR}`);
    guard.prepare(`b${CSI_SHOW_CURSOR}`);
    assert.strictEqual(guard.isSuppressed(), true);
    const showsBefore = written.filter((w) => w.includes(CSI_SHOW_CURSOR)).length;
    guard.noteUserInput();
    assert.strictEqual(guard.isSuppressed(), true);
    assert.strictEqual(
      written.filter((w) => w.includes(CSI_SHOW_CURSOR)).length,
      showsBefore
    );
    assert.ok(blinkCalls.includes(false));
    const out = guard.prepare(`c\x1b[A\x1b[5;5H${CSI_SHOW_CURSOR}d`);
    assert.strictEqual(guard.isSuppressed(), true);
    assert.strictEqual(out.includes(CSI_SHOW_CURSOR), false);
    assert.ok(out.includes('\x1b[A'));
    assert.ok(out.includes('\x1b[5;5H'));
    assert.ok(out.includes('c') && out.includes('d'));
    guard.dispose();
  });

  it('en ráfaga agy, al tipar se filtra show y CUP/?A pasan', () => {
    const written = [];
    const guard = createSshTuiCursorGuard({
      writeLocal: (c) => written.push(c),
      setCursorBlink: () => {},
      idleMs: 800,
      typingGraceMs: 400
    });
    guard.prepare(CSI_HIDE_CURSOR);
    guard.prepare(CSI_SHOW_CURSOR);
    guard.prepare(CSI_HIDE_CURSOR);
    guard.noteUserInput();
    assert.strictEqual(guard.isSuppressed(), true);
    const out = guard.prepare(`Z\x1b[3;3H${CSI_SHOW_CURSOR}*`);
    assert.ok(out.includes('\x1b[3;3H'));
    assert.strictEqual(out.includes(CSI_SHOW_CURSOR), false);
    assert.ok(out.includes('Z') && out.includes('*'));
    assert.strictEqual(guard.prepare('a'), 'a');
    assert.strictEqual(guard.prepare('x\x1b[Ay'), 'x\x1b[Ay');
    guard.dispose();
  });

  it('tipado en calma no envuelve el historial', () => {
    const guard = createSshTuiCursorGuard({ idleMs: 50, typingGraceMs: 400 });
    guard.noteUserInput();
    const out = guard.prepare('x\x1b[Ay');
    assert.strictEqual(out.includes('\x1b7'), false);
    assert.ok(out.includes('\x1b[A'));
    assert.ok(out.includes('x') && out.includes('y'));
    guard.dispose();
  });

  it('noteSubmit en shell en calma no oculta el caret', () => {
    const written = [];
    const guard = createSshTuiCursorGuard({
      writeLocal: (c) => written.push(c),
      setCursorBlink: () => {},
      idleMs: 500,
      typingGraceMs: 400
    });
    guard.noteUserInput();
    written.length = 0;
    guard.noteSubmit();
    assert.strictEqual(guard.isSuppressed(), false);
    assert.strictEqual(written.some((w) => w.includes(CSI_HIDE_CURSOR)), false);
    const redraw = guard.prepare('prev\r\x1b[Knext');
    assert.strictEqual(redraw, 'prev\r\x1b[Knext');
    guard.dispose();
  });

  it('noteSubmit durante ráfaga de cursor oculta el caret', () => {
    const written = [];
    const guard = createSshTuiCursorGuard({
      writeLocal: (c) => written.push(c),
      setCursorBlink: () => {},
      idleMs: 500,
      typingGraceMs: 400
    });
    guard.prepare(`a${CSI_HIDE_CURSOR}`);
    guard.prepare(`b${CSI_SHOW_CURSOR}`);
    assert.strictEqual(guard.isSuppressed(), true);
    written.length = 0;
    guard.noteSubmit();
    assert.strictEqual(guard.isSuppressed(), true);
    assert.ok(written.some((w) => w.includes(CSI_HIDE_CURSOR)));
    const out = guard.prepare(`y${CSI_SHOW_CURSOR}`);
    assert.strictEqual(out.includes(CSI_SHOW_CURSOR), false);
    assert.ok(out.includes('y'));
    guard.dispose();
  });
});
