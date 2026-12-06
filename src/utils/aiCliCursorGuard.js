/**
 * Antigravity por SSH: el caret estroboscópico al pensar viene de alternar ?25h/?25l.
 *
 * Pensar (con o sin tipar): suppress — caret oculto. Como Kitty/iTerm y el AI CLI
 *   local: NO forzar SHOW al teclear en ráfaga (WebGL + caret visible = estrobo).
 * Tipar en calma: no entrar en suppress; strip ?25 del eco (agy idle) para que
 *   el caret no desaparezca; CUP intacto. Sin blinkOff local.
 */

export const CSI_HIDE_CURSOR = '\x1b[?25l';
export const CSI_SHOW_CURSOR = '\x1b[?25h';
export const CSI_BLINK_OFF = '\x1b[?12l';
export const CSI_SAVE_CURSOR = '\x1b7';
export const CSI_RESTORE_CURSOR = '\x1b8';

const RE_SHOW_CURSOR = /\x1b\[\?25h/gi;
const RE_CURSOR_VIS_ANY = /\x1b\[\?25[hl]/gi;
const RE_PRIVATE_MODE = /\x1b\[\?([0-9;]+)([hl])/gi;
const RE_BLINK_MODE_ON = /\x1b\[\?12h/gi;
const RE_PRIVATE_SET = /\x1b\[\?([0-9;]+)h/gi;
const RE_CURSOR_VIS = /\x1b\[\?25([hl])/gi;
/** DECSCUSR: 1/3/5 blinking → 2/4/6 steady (espacio opcional). */
const RE_BLINKING_DECSCUSR = /\x1b\[0*([135]) ?q/g;

function privateParamsInclude12(params) {
  return /(?:^|;)12(?:;|$)/.test(String(params || ''));
}

/**
 * Quita DECTCEM (?25) solo o dentro de listas Pm (?12;25h → ?12h).
 * @param {string} text
 * @returns {string}
 */
export function stripCursorVisibilityCsi(text) {
  if (!text) return text;
  let out = String(text).replace(RE_CURSOR_VIS_ANY, '');
  out = out.replace(RE_PRIVATE_MODE, (full, params, hl) => {
    const raw = String(params).split(';');
    const parts = raw.filter((p) => p !== '' && p !== '25');
    if (parts.length === raw.filter((p) => p !== '').length) return full;
    if (parts.length === 0) return '';
    return `\x1b[?${parts.join(';')}${hl}`;
  });
  return out;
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
 * Tipado: sin ?25 + blink DEC apagado (sin stripShowCursor del busy-sanitize).
 * @param {string|Uint8Array|*} data
 * @returns {string|*}
 */
export function sanitizeAiCliCursorWhileTyping(data) {
  if (data == null || data === '') return data;
  const text = typeof data === 'string' ? data : String(data);
  return sanitizeAiCliCursorWhileBusy(stripCursorVisibilityCsi(text), { stripShowCursor: false });
}

/**
 * @param {{
 *   writeLocal?: (chunk: string) => void,
 *   idleMs?: number,
 *   typingGraceMs?: number,
 *   preferredBlink?: boolean,
 *   setCursorBlink?: (value: boolean) => void
 * }} [opts]
 */
export function createSshTuiCursorGuard(opts = {}) {
  const idleMs = typeof opts.idleMs === 'number' ? opts.idleMs : 700;
  const typingGraceMs = typeof opts.typingGraceMs === 'number' ? opts.typingGraceMs : 1200;
  const preferredBlink = opts.preferredBlink !== false;
  const writeLocal = typeof opts.writeLocal === 'function' ? opts.writeLocal : null;
  const setCursorBlink = typeof opts.setCursorBlink === 'function' ? opts.setCursorBlink : null;

  let suppressed = false;
  let idleTimer = null;
  let typingBlinkTimer = null;
  let typingBlinkOff = false;
  let windowStart = 0;
  let toggles = 0;
  let lastVis = null;
  let lastUserInputAt = 0;

  const clearIdleTimer = () => {
    if (idleTimer != null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  };

  const clearTypingBlinkTimer = () => {
    if (typingBlinkTimer != null) {
      clearTimeout(typingBlinkTimer);
      typingBlinkTimer = null;
    }
  };

  const restoreTypingBlink = () => {
    clearTypingBlinkTimer();
    if (!typingBlinkOff) return;
    typingBlinkOff = false;
    try {
      setCursorBlink?.(preferredBlink);
    } catch (_) { /* noop */ }
  };

  const armIdle = () => {
    clearIdleTimer();
    idleTimer = setTimeout(() => {
      idleTimer = null;
      suppressed = false;
      toggles = 0;
      lastVis = null;
      try {
        writeLocal?.(CSI_SHOW_CURSOR);
      } catch (_) { /* noop */ }
    }, idleMs);
  };

  const isTypingRecently = () => (
    lastUserInputAt > 0 && (Date.now() - lastUserInputAt) < typingGraceMs
  );

  const exitSuppress = () => {
    if (!suppressed) return;
    clearIdleTimer();
    suppressed = false;
    toggles = 0;
    lastVis = null;
    try {
      writeLocal?.(CSI_SHOW_CURSOR);
    } catch (_) { /* noop */ }
  };

  const blinkOffOption = () => {
    try {
      setCursorBlink?.(false);
    } catch (_) { /* noop */ }
  };

  const noteUserInput = () => {
    lastUserInputAt = Date.now();
    clearTypingBlinkTimer();
    typingBlinkTimer = setTimeout(() => {
      typingBlinkTimer = null;
      restoreTypingBlink();
    }, typingGraceMs);

    // Ráfaga agy: no SHOW. El caret sigue oculto hasta idle (como otros clientes).
    if (suppressed) {
      typingBlinkOff = true;
      blinkOffOption();
      armIdle();
      return;
    }

    // Calma: asegurar caret visible (agy idle puede haber dejado ?25l).
    try {
      writeLocal?.(CSI_SHOW_CURSOR);
    } catch (_) { /* noop */ }
  };

  /** Enter solo oculta el caret si ya hay ráfaga ?25 (agy). La shell en calma no se toca. */
  const noteSubmit = () => {
    lastUserInputAt = 0;
    clearTypingBlinkTimer();
    if (!suppressed && toggles < 1) return;
    typingBlinkOff = true;
    try {
      setCursorBlink?.(false);
    } catch (_) { /* noop */ }
    try {
      writeLocal?.(CSI_BLINK_OFF);
    } catch (_) { /* noop */ }
    if (!suppressed) enterSuppress();
    else {
      try {
        writeLocal?.(CSI_HIDE_CURSOR);
      } catch (_) { /* noop */ }
    }
    armIdle();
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
    const typing = isTypingRecently();

    // Eco ASCII sin ESC: sin regex. Solo refrescar idle si YA hay suppress (pensar).
    if (text.indexOf('\x1b') === -1) {
      if (suppressed) {
        armIdle();
      } else if (!typing && toggles >= 1) {
        enterSuppress();
        armIdle();
      }
      return text;
    }

    noteVisibilityToggles(text);

    // Tipar con suppress ya activo (agy pensando): caret oculto, sin SHOW.
    if (typing && suppressed) {
      armIdle();
      return sanitizeAiCliCursorWhileBusy(text, { stripShowCursor: true });
    }

    // Tipar en calma: no enterSuppress (ni HIDE local). Strip ?25 del eco para que
    // un ?25l de agy idle no apague el caret; CUP / \x1b[A intactos.
    if (typing) {
      return sanitizeAiCliCursorWhileTyping(text);
    }

    const shouldSuppress = suppressed || toggles >= 1;

    if (!shouldSuppress) {
      return sanitizeAiCliCursorWhileBusy(text, { stripShowCursor: false });
    }

    enterSuppress();
    armIdle();
    return sanitizeAiCliCursorWhileBusy(text, { stripShowCursor: true });
  };

  const dispose = () => {
    clearIdleTimer();
    restoreTypingBlink();
    suppressed = false;
  };

  return {
    prepare,
    noteUserInput,
    noteSubmit,
    dispose,
    isSuppressed: () => suppressed,
    /** @internal tests */
    _debug: () => ({ suppressed, toggles, lastUserInputAt, typingBlinkOff })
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
