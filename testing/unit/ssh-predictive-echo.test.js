const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

function loadPredictiveEcho() {
  const src = fs.readFileSync(path.join(__dirname, '../../src/utils/sshPredictiveEcho.js'), 'utf8');
  const wrapped = src
    .replace(/export function /g, 'function ')
    + '\nmodule.exports = { createSshPredictiveEcho };';
  const module = { exports: {} };
  const fn = new Function('module', 'exports', wrapped);
  fn(module, module.exports);
  return module.exports;
}

const { createSshPredictiveEcho } = loadPredictiveEcho();

describe('createSshPredictiveEcho', () => {
  it('predice ASCII y quita el eco remoto coincidente', () => {
    const local = [];
    const echo = createSshPredictiveEcho({
      writeLocal: (c) => local.push(c),
      isEnabled: () => true,
      isBlocked: () => false
    });
    echo.noteInput('a');
    echo.noteInput('b');
    assert.deepStrictEqual(local, ['a', 'b']);
    assert.strictEqual(echo.getPending(), 'ab');
    assert.strictEqual(echo.reconcile('ab'), '');
    assert.strictEqual(echo.getPending(), '');
  });

  it('conserva SGR benigno y sigue matcheando el carácter', () => {
    const echo = createSshPredictiveEcho({
      writeLocal: () => {},
      isEnabled: () => true
    });
    echo.noteInput('x');
    assert.strictEqual(echo.reconcile('\x1b[31mx'), '\x1b[31m');
    assert.strictEqual(echo.getPending(), '');
  });

  it('ante CUP cancela pending y no strip', () => {
    const echo = createSshPredictiveEcho({ writeLocal: () => {}, isEnabled: () => true });
    echo.noteInput('a');
    const remote = '\x1b[1;1Ha';
    assert.strictEqual(echo.reconcile(remote), remote);
    assert.strictEqual(echo.getPending(), '');
  });

  it('mismatch cancela y devuelve el remoto intacto', () => {
    const echo = createSshPredictiveEcho({ writeLocal: () => {}, isEnabled: () => true });
    echo.noteInput('a');
    assert.strictEqual(echo.reconcile('z'), 'z');
    assert.strictEqual(echo.getPending(), '');
  });

  it('backspace local borra la predicción pendiente', () => {
    const local = [];
    const echo = createSshPredictiveEcho({
      writeLocal: (c) => local.push(c),
      isEnabled: () => true
    });
    echo.noteInput('a');
    echo.noteInput('b');
    echo.noteInput('\x7f');
    assert.strictEqual(echo.getPending(), 'a');
    assert.ok(local.some((c) => c.includes('\b')));
    assert.strictEqual(echo.reconcile('a'), '');
  });

  it('no predice si disabled o blocked', () => {
    const local = [];
    let blocked = false;
    const echo = createSshPredictiveEcho({
      writeLocal: (c) => local.push(c),
      isEnabled: () => true,
      isBlocked: () => blocked
    });
    blocked = true;
    echo.noteInput('a');
    assert.deepStrictEqual(local, []);
    blocked = false;
    const off = createSshPredictiveEcho({
      writeLocal: (c) => local.push(c),
      isEnabled: () => false
    });
    off.noteInput('b');
    assert.deepStrictEqual(local, []);
  });

  it('Enter limpia pending', () => {
    const echo = createSshPredictiveEcho({ writeLocal: () => {}, isEnabled: () => true });
    echo.noteInput('a');
    echo.noteInput('\r');
    assert.strictEqual(echo.getPending(), '');
  });

  it('alt-screen cancela predicción y no predice dentro de TUI', () => {
    const local = [];
    const echo = createSshPredictiveEcho({
      writeLocal: (c) => local.push(c),
      isEnabled: () => true
    });
    echo.noteInput('a');
    echo.reconcile('\x1b[?1049h');
    assert.strictEqual(echo.getPending(), '');
    assert.strictEqual(echo.isAltScreen(), true);
    echo.noteInput('b');
    assert.deepStrictEqual(local, ['a']);
    echo.reconcile('\x1b[?1049l');
    assert.strictEqual(echo.isAltScreen(), false);
  });
});
