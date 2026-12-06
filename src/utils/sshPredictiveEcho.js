/**
 * Eco predictivo SSH: pinta ASCII imprimible al instante y elimina el eco remoto
 * coincidente para no duplicar caracteres.
 *
 * Se cancela (pending clear, sin strip) si llega CSI disruptivo (CUP, clear,
 * alt-screen, etc.) o hay mismatch — el redibujo remoto manda.
 * No predecir en password / TUI / suppress (lo decide isBlocked).
 */

const ESC = '\x1b';

/** ESC de secuencia que empieza en `esc`, o text.length si aún abierta. */
function sequenceEnd(text, esc) {
  const next = text.charCodeAt(esc + 1);
  if (Number.isNaN(next)) return text.length;
  if (next === 91) {
    // CSI ... final 0x40–0x7e
    for (let i = esc + 2; i < text.length; i++) {
      const code = text.charCodeAt(i);
      if (code >= 0x40 && code <= 0x7e) return i + 1;
    }
    return text.length;
  }
  if (next === 93) {
    // OSC ... BEL o ST
    for (let i = esc + 2; i < text.length; i++) {
      const code = text.charCodeAt(i);
      if (code === 7) return i + 1;
      if (code === 27 && text.charCodeAt(i + 1) === 92) return i + 2;
    }
    return text.length;
  }
  return Math.min(text.length, esc + 2);
}

/** SGR (`m`) u otras CSI inocuas que no mueven el caret ni borran. */
function isBenignCsi(seq) {
  if (!seq || seq[0] !== ESC || seq[1] !== '[') return false;
  const final = seq[seq.length - 1];
  // SGR; DECSET/DECRST de blink/cursor visibility (?12 / ?25)
  if (final === 'm') return true;
  if ((final === 'h' || final === 'l') && seq.includes('?')) {
    return /\?[\d;]*(?:12|25)[\d;]*[hl]/.test(seq) && !/\?(?:1049|1048|1047|47)/.test(seq);
  }
  return false;
}

function isPrintableAsciiByte(data) {
  if (typeof data !== 'string' || data.length !== 1) return false;
  const code = data.charCodeAt(0);
  return code >= 0x20 && code !== 0x7f && code < 0x80;
}

/**
 * @param {{
 *   writeLocal?: (chunk: string) => void,
 *   isEnabled?: () => boolean,
 *   isBlocked?: () => boolean
 * }} [opts]
 */
const RE_ALT_ENTER = /\x1b\[\?(?:1049|1048|1047|47)h/;
const RE_ALT_LEAVE = /\x1b\[\?(?:1049|1048|1047|47)l/;

export function createSshPredictiveEcho(opts = {}) {
  const writeLocal = typeof opts.writeLocal === 'function' ? opts.writeLocal : null;
  const isEnabled = typeof opts.isEnabled === 'function' ? opts.isEnabled : () => true;
  const isBlocked = typeof opts.isBlocked === 'function' ? opts.isBlocked : () => false;

  /** @type {string} */
  let pending = '';
  let altScreen = false;

  const clear = () => {
    pending = '';
  };

  const noteAltScreen = (text) => {
    if (RE_ALT_ENTER.test(text)) altScreen = true;
    if (RE_ALT_LEAVE.test(text)) altScreen = false;
  };

  const cannotPredict = () => !isEnabled() || isBlocked() || altScreen;

  const noteInput = (data) => {
    if (cannotPredict() || data == null || data === '') return;

    if (data === '\x7f' || data === '\b') {
      if (!pending.length) return;
      pending = pending.slice(0, -1);
      try {
        // BS + DCH: borra la celda predicha sin dejar espacio.
        writeLocal?.('\b\x1b[P');
      } catch (_) { /* noop */ }
      return;
    }

    if (data === '\r' || data === '\n') {
      clear();
      return;
    }

    // Flechas / CSI / UTF-8 multi-byte: no predecir; invalidar cola.
    if (!isPrintableAsciiByte(data)) {
      clear();
      return;
    }

    pending += data;
    try {
      writeLocal?.(data);
    } catch (_) { /* noop */ }
  };

  /**
   * Quita del payload remoto los caracteres que ya pintamos en local.
   * @param {string|*} data
   * @returns {string|*}
   */
  const reconcile = (data) => {
    if (data == null || data === '') return data;
    const text = typeof data === 'string' ? data : String(data);
    noteAltScreen(text);

    if (!pending.length) return data;
    if (isBlocked() || altScreen) {
      clear();
      return data;
    }

    let pi = 0;
    let out = '';
    let i = 0;

    while (i < text.length && pi < pending.length) {
      if (text[i] === ESC) {
        const end = sequenceEnd(text, i);
        const seq = text.slice(i, end);
        if (!isBenignCsi(seq)) {
          clear();
          return data;
        }
        out += seq;
        i = end;
        continue;
      }

      // Controles (CR/LF/tab): no son eco de tecla predicha.
      const code = text.charCodeAt(i);
      if (code < 0x20 || code === 0x7f) {
        clear();
        return data;
      }

      if (text[i] === pending[pi]) {
        pi += 1;
        i += 1;
        continue;
      }

      clear();
      return data;
    }

    pending = pending.slice(pi);
    return out + text.slice(i);
  };

  return {
    noteInput,
    reconcile,
    clear,
    /** @internal tests */
    getPending: () => pending,
    /** @internal tests */
    isAltScreen: () => altScreen
  };
}
