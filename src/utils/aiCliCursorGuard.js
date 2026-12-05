/**
 * Antigravity por SSH: el “parpadeo” es el caret de xterm (block/outline) siendo
 * redibujado o con blink DEC activo. Relleno vs hueco = fases del blink/block.
 *
 * createSshTuiCursorGuard: con salida caliente (CUP/bytes) oculta el caret (?25l),
 * filtra ?25h y apaga modo blink (?12). No toca term.options → sin lag al teclear.
 */

export const CSI_HIDE_CURSOR = '\x1b[?25l';
export const CSI_SHOW_CURSOR = '\x1b[?25h';
export const CSI_BLINK_OFF = '\x1b[?12l';

const RE_SHOW_CURSOR = /\x1b\[\?25h/gi;
const RE_BLINK_MODE_ON = /\x1b\[\?12h/gi;
const RE_PRIVATE_SET = /\x1b\[\?([0-9;]+)h/gi;
const RE_CUP = /\x1b\[[0-9;]*[Hf]/g;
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
  // ?12;25h / ?25;12h / etc.: tras el SET, forzar ?12l sin apagar el resto.
  text = text.replace(RE_PRIVATE_SET, (full, params) => (
    privateParamsInclude12(params) ? `${full}${CSI_BLINK_OFF}` : full
  ));
  return text;
}

/**
 * @param {{ writeLocal?: (chunk: string) => void, idleMs?: number, hotBytes?: number, hotCups?: number }} [opts]
 */
export function createSshTuiCursorGuard(opts = {}) {
  const idleMs = typeof opts.idleMs === 'number' ? opts.idleMs : 600;
  const hotBytes = typeof opts.hotBytes === 'number' ? opts.hotBytes : 280;
  const hotCups = typeof opts.hotCups === 'number' ? opts.hotCups : 3;
  const writeLocal = typeof opts.writeLocal === 'function' ? opts.writeLocal : null;

  let suppressed = false;
  let idleTimer = null;
  let windowStart = 0;
  let byteWindow = 0;
  let cupWindow = 0;

  const armIdle = () => {
    if (idleTimer != null) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      idleTimer = null;
      suppressed = false;
      byteWindow = 0;
      cupWindow = 0;
      try {
        writeLocal?.(CSI_BLINK_OFF + CSI_SHOW_CURSOR);
      } catch (_) { /* noop */ }
    }, idleMs);
  };

  const noteHeat = (text) => {
    const now = Date.now();
    if (now - windowStart > 120) {
      windowStart = now;
      byteWindow = 0;
      cupWindow = 0;
    }
    byteWindow += text.length;
    RE_CUP.lastIndex = 0;
    let m;
    while ((m = RE_CUP.exec(text))) {
      cupWindow += 1;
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
    noteHeat(text);

    const hot = byteWindow >= hotBytes || cupWindow >= hotCups;
    const shouldSuppress = suppressed || hot;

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
    _debug: () => ({ suppressed, byteWindow, cupWindow })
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
