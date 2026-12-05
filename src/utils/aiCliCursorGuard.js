/**
 * Antigravity por SSH: el caret estroboscópico viene de blink DEC (?12 / DECSCUSR)
 * y de alternar ?25h/?25l. No usar “salida caliente” (CUP/bytes): MOTD, prompt
 * fancy y ls disparaban hide y el cursor desaparecía en SSH normal.
 *
 * createSshTuiCursorGuard: solo suprime si detecta estrobo real; siempre neutraliza
 * blink DEC sin ocultar el caret en uso normal.
 */

export const CSI_HIDE_CURSOR = '\x1b[?25l';
export const CSI_SHOW_CURSOR = '\x1b[?25h';
export const CSI_BLINK_OFF = '\x1b[?12l';

const RE_SHOW_CURSOR = /\x1b\[\?25h/gi;
const RE_BLINK_MODE_ON = /\x1b\[\?12h/gi;
const RE_PRIVATE_SET = /\x1b\[\?([0-9;]+)h/gi;
const RE_CURSOR_VIS = /\x1b\[\?25([hl])/gi;
/** DECSCUSR: 1/3/5 blinking → 2/4/6 steady (espacio opcional). */
const RE_BLINKING_DECSCUSR = /\x1b\[0*([135]) ?q/g;

function privateParamsInclude12(params) {
  return /(?:^|;)12(?:;|$)/.test(String(params || ''));
}

/**
 * Apaga blink DEC/DECSCUSR. Si stripShowCursor, quita ?25h.
 * @param {string|Uint8Array|*} data
 * @param {{ stripShowCursor?: boolean }} [opts]
 * @returns {string|*}
 */
export function sanitizeAiCliCursorWhileBusy(data, opts = {}) {
  if (data == null || data === '') return data;
  const stripShowCursor = opts.stripShowCursor !== false;
  let text = typeof data === 'string' ? data : String(data);
  if (stripShowCursor) {
    text = text.replace(RE_SHOW_CURSOR, '');
  }
  text = text.replace(RE_BLINKING_DECSCUSR, (_, n) => `\x1b[${Number(n) + 1} q`);
  text = text.replace(RE_BLINK_MODE_ON, CSI_BLINK_OFF);
  text = text.replace(RE_PRIVATE_SET, (full, params) => (
    privateParamsInclude12(params) ? `${full}${CSI_BLINK_OFF}` : full
  ));
  return text;
}

/**
 * @param {{ writeLocal?: (chunk: string) => void, idleMs?: number }} [opts]
 */
export function createSshTuiCursorGuard(opts = {}) {
  const idleMs = typeof opts.idleMs === 'number' ? opts.idleMs : 700;
  const writeLocal = typeof opts.writeLocal === 'function' ? opts.writeLocal : null;

  let suppressed = false;
  let idleTimer = null;
  let windowStart = 0;
  let toggles = 0;
  let lastVis = null;

  const armIdle = () => {
    if (idleTimer != null) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      idleTimer = null;
      suppressed = false;
      toggles = 0;
      lastVis = null;
      try {
        // Restaurar caret visible; no forzar blink off al salir (SSH normal).
        writeLocal?.(CSI_SHOW_CURSOR);
      } catch (_) { /* noop */ }
    }, idleMs);
  };

  const noteVisibilityToggles = (text) => {
    const now = Date.now();
    if (now - windowStart > 300) {
      windowStart = now;
      toggles = 0;
      lastVis = null;
    }
    RE_CURSOR_VIS.lastIndex = 0;
    let m;
    while ((m = RE_CURSOR_VIS.exec(text))) {
      const v = m[1].toLowerCase();
      if (lastVis && lastVis !== v) toggles += 1;
      lastVis = v;
    }
  };

  const enterSuppress = () => {
    if (suppressed) return;
    suppressed = true;
    try {
      writeLocal?.(CSI_BLINK_OFF + CSI_HIDE_CURSOR);
    } catch (_) { /* noop */ }
  };

  const prepare = (data) => {
    if (data == null || data === '') return data;
    const text = typeof data === 'string' ? data : String(data);
    noteVisibilityToggles(text);

    // Ocultar caret SOLO si alterna ?25h/?25l (estrobo Antigravity).
    // ?12h / DECSCUSR se neutralizan siempre sin hide (si no, un prompt con
    // DECSCUSR 1 q dejaba el cursor invisible en SSH normal).
    const shouldSuppress = suppressed || toggles >= 1;

    if (!shouldSuppress) {
      return sanitizeAiCliCursorWhileBusy(text, { stripShowCursor: false });
    }

    enterSuppress();
    armIdle();
    return sanitizeAiCliCursorWhileBusy(text, { stripShowCursor: true });
  };

  const dispose = () => {
    if (idleTimer != null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    suppressed = false;
  };

  return {
    prepare,
    dispose,
    isSuppressed: () => suppressed,
    /** @internal tests */
    _debug: () => ({ suppressed, toggles })
  };
}

/**
 * @param {{ current: import('@xterm/xterm').Terminal | null }} termRef
 * @param {{
 *   idleMs?: number,
 *   preferredBlink?: boolean,
 *   hideCursor?: boolean,
 *   writeLocal?: (chunk: string) => void
 * }} [opts]
 */
export function createAiCliBusyCursorController(termRef, opts = {}) {
  const idleMs = typeof opts.idleMs === 'number' ? opts.idleMs : 900;
  const preferredBlink = opts.preferredBlink !== false;
  const hideCursor = opts.hideCursor !== false;
  const writeLocal = typeof opts.writeLocal === 'function' ? opts.writeLocal : null;
  let busy = false;
  let idleTimer = null;

  const setBlink = (value) => {
    const term = termRef?.current;
    if (!term) return;
    try {
      term.options.cursorBlink = !!value;
    } catch (_) { /* noop */ }
  };

  const noteBurst = () => {
    if (!busy) {
      busy = true;
      setBlink(false);
      if (hideCursor) {
        try {
          writeLocal?.(CSI_BLINK_OFF + CSI_HIDE_CURSOR);
        } catch (_) { /* noop */ }
      }
    }
    if (idleTimer != null) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      idleTimer = null;
      busy = false;
      if (hideCursor) {
        try {
          writeLocal?.(CSI_SHOW_CURSOR);
        } catch (_) { /* noop */ }
      }
      setBlink(preferredBlink);
    }, idleMs);
  };

  const prepare = (data) => (
    busy ? sanitizeAiCliCursorWhileBusy(data, { stripShowCursor: hideCursor }) : data
  );

  const dispose = () => {
    if (idleTimer != null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    busy = false;
  };

  return {
    noteBurst,
    prepare,
    dispose,
    isBusy: () => busy
  };
}
