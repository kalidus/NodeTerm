/**
 * Resuelve la familia de fuente del terminal.
 * "FiraCode Nerd Font" es systemOnly: si no está instalada se usa Fira Code
 * embebida. "Symbols Nerd Font" (doble celda, no Mono) va siempre de fallback
 * para iconos PUA (eza/ll) sin depender de una Nerd completa en el sistema.
 */

const NERD_FONT_RE = /FiraCode\s+Nerd\s+Font/i;
const NERD_SYMBOLS_FAMILY = 'Symbols Nerd Font';
const NERD_SYMBOLS = `"${NERD_SYMBOLS_FAMILY}"`;
const PROMPT_SYMBOL_FAMILY = 'NodeTerm Prompt';
const PROMPT_SYMBOL = `"${PROMPT_SYMBOL_FAMILY}"`;
const EMBEDDED_PRIMARY = '"Fira Code", "JetBrains Mono"';
const SYMBOLS_FAMILY_RE = /^symbols\s+nerd\s+font(\s+mono)?$/i;
const PROMPT_FAMILY_RE = /^nodeterm\s+prompt$/i;

let nerdFontAvailableCache = null;
let fontsCssLoadPromise = null;
let promptFontPreloadPromise = null;
let promptFontWatchStarted = false;
let promptFontWasReady = false;
const liveTerminals = new Set();

function promptFontReady() {
  if (typeof document === 'undefined' || !document.fonts?.check) return false;
  try {
    return document.fonts.check('16px "NodeTerm Prompt"', '❯');
  } catch {
    return false;
  }
}

let promptFontRefreshQueued = false;

function refreshLiveTerminalFonts() {
  if (!promptFontReady() || promptFontRefreshQueued) return;
  promptFontRefreshQueued = true;
  queueMicrotask(() => {
    promptFontRefreshQueued = false;
    if (!promptFontReady()) return;
    for (const term of [...liveTerminals]) {
      try {
        applyReadyTerminalFont(term, term.options?.fontFamily);
      } catch { /* ignore */ }
    }
  });
}

function startPromptFontWatch() {
  if (promptFontWatchStarted || typeof document === 'undefined' || !document.fonts) return;
  promptFontWatchStarted = true;
  document.fonts.addEventListener?.('loadingdone', refreshLiveTerminalFonts);
  document.fonts.ready?.then(refreshLiveTerminalFonts).catch(() => {});
  // Otras hojas pueden volver a registrar la cara y dejar el ❯ sin cargar.
  // Si eso pasa, se vuelve a pedir y los terminales abiertos repintan el glifo.
  setInterval(() => {
    const ready = promptFontReady();
    if (!ready) {
      promptFontWasReady = false;
      preloadPromptFont();
      return;
    }
    if (!promptFontWasReady) {
      promptFontWasReady = true;
      refreshLiveTerminalFonts();
    }
  }, 250);
}

/**
 * Carga el ❯ recortado. Es un archivo mínimo y se registra al arrancar,
 * así una pestaña nueva no dibuja el fallback pequeño.
 * @returns {Promise<void>}
 */
export function preloadPromptFont() {
  if (typeof document === 'undefined') return Promise.resolve();
  startPromptFontWatch();
  if (promptFontReady()) return Promise.resolve();
  if (promptFontPreloadPromise) return promptFontPreloadPromise;
  promptFontPreloadPromise = (async () => {
    if (!document.fonts?.load) return;
    // La cara puede registrarse un instante después del primer intento,
    // o volver a quedar descargada si otra hoja reinicia las fuentes.
    for (let attempt = 0; attempt < 12; attempt += 1) {
      try {
        await document.fonts.load('16px "NodeTerm Prompt"', '❯');
      } catch { /* reintento */ }
      if (promptFontReady()) {
        refreshLiveTerminalFonts();
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
  })().catch(() => undefined).finally(() => {
    promptFontPreloadPromise = null;
  });
  return promptFontPreloadPromise;
}

/**
 * Un terminal vivo vuelve a pintar el ❯ cuando la fuente del prompt termina de cargar.
 * @param {{ options?: { fontFamily?: string } } | null | undefined} term
 * @returns {() => void}
 */
export function registerTerminalFontTarget(term) {
  if (!term) return () => {};
  liveTerminals.add(term);
  startPromptFontWatch();
  if (promptFontReady()) {
    try { applyReadyTerminalFont(term, term.options?.fontFamily); } catch { /* ignore */ }
  }
  preloadPromptFont();
  return () => { liveTerminals.delete(term); };
}

function probeNerdFontAvailable() {
  if (typeof document === 'undefined') return false;
  try {
    if (document.fonts?.check) {
      if (document.fonts.check('12px "FiraCode Nerd Font"')) return true;
      if (document.fonts.check("12px 'FiraCode Nerd Font'")) return true;
    }
  } catch { /* ignore */ }
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    ctx.font = '12px monospace';
    const base = ctx.measureText('ABCDEFWMi@|').width;
    ctx.font = '12px "FiraCode Nerd Font", monospace';
    const nerd = ctx.measureText('ABCDEFWMi@|').width;
    return Math.abs(nerd - base) > 0.5;
  } catch {
    return false;
  }
}

export function isNerdFontAvailable() {
  if (nerdFontAvailableCache !== null) return nerdFontAvailableCache;
  nerdFontAvailableCache = probeNerdFontAvailable();
  return nerdFontAvailableCache;
}

/** Invalida caché (p. ej. tras instalar fuentes). */
export function resetNerdFontAvailabilityCache() {
  nerdFontAvailableCache = null;
}

/**
 * Carga fonts.css (incluye Symbols Nerd Font) si aún no está en el bundle.
 * Idempotente; seguro llamar al montar un terminal.
 * @returns {Promise<void>}
 */
export function ensureTerminalFontsLoaded() {
  if (typeof document === 'undefined') return Promise.resolve();
  if (fontsCssLoadPromise) return fontsCssLoadPromise;
  fontsCssLoadPromise = import('../styles/fonts.css')
    .then(() => undefined)
    .catch(() => undefined);
  return fontsCssLoadPromise;
}

/**
 * Nombre de familia principal de una pila CSS ("Victor Mono", monospace → Victor Mono).
 * @param {string} [fontFamily]
 * @returns {string}
 */
export function primaryFontFamilyName(fontFamily) {
  const match = String(fontFamily || '').trim().match(/^["']?([^"',]+)["']?/);
  return match ? match[1].trim() : '';
}

/**
 * Espera a que una familia empaquetada (UI o mono) esté usable en el documento.
 * @param {string} [fontFamily]
 * @param {number|string} [size=14]
 * @returns {Promise<string>} nombre de familia principal
 */
export async function readyBundledFontFamily(fontFamily, size = 14) {
  await ensureTerminalFontsLoaded();
  const family = primaryFontFamilyName(fontFamily);
  if (!family || typeof document === 'undefined' || !document.fonts?.load) {
    return family;
  }
  const px = Math.max(8, Number(size) || 14);
  try {
    await Promise.all([
      document.fonts.load(`${px}px "${family}"`),
      document.fonts.load(`${px}px ${family}`),
      document.fonts.load(`600 ${px}px "${family}"`),
      document.fonts.load(`700 ${px}px "${family}"`)
    ]);
  } catch { /* ignore */ }
  try {
    if (document.fonts.ready) await document.fonts.ready;
  } catch { /* ignore */ }
  return family;
}

/**
 * Asegura CSS de fuentes y espera a que la familia pedida esté usable.
 * Evita que xterm mida con el fallback monospace al cambiar de preset.
 * @param {string} [fontFamily]
 * @param {number|string} [size=14]
 * @returns {Promise<string>} pila CSS resuelta
 */
export async function readyTerminalFontFamily(fontFamily, size = 14) {
  const resolved = resolveTerminalFontFamily(fontFamily);
  await preloadPromptFont();
  await readyBundledFontFamily(resolved, size);
  // fonts.css puede haber reiniciado la cara del ❯ al inyectarse.
  await preloadPromptFont();
  const px = Math.max(8, Number(size) || 14);
  try {
    if (typeof document !== 'undefined' && document.fonts?.load) {
      // El prompt ❯ no está en los subconjuntos latin de las mono empaquetadas.
      await document.fonts.load(`${px}px "NodeTerm Prompt"`, '❯');
      await document.fonts.load(`${px}px "Symbols Nerd Font"`, '❯');
      await document.fonts.load(`${px}px "Symbols Nerd Font"`);
    }
  } catch { /* ignore */ }
  return resolved;
}

/**
 * Aplica la pila ya cargada y rehace el atlas de glifos.
 * Si la cadena no cambia, xterm conserva el ❯ dibujado con el fallback pequeño.
 * @param {{ options: { fontFamily?: string }, rows?: number, refresh?: Function, clearTextureAtlas?: Function } | null | undefined} term
 * @param {string} resolved
 */
export function applyReadyTerminalFont(term, resolved) {
  if (!term || !resolved) return;
  if (term.options.fontFamily !== resolved) {
    term.options.fontFamily = resolved;
  }
  try {
    term.clearTextureAtlas?.();
  } catch { /* ignore */ }
  try {
    const rows = term.rows || 0;
    if (rows > 0) term.refresh?.(0, rows - 1);
  } catch { /* ignore */ }
}

/**
 * Inserta el ❯ escalado y "Symbols Nerd Font" antes de monospace / al final.
 * @param {string} stack
 * @returns {string}
 */
export function withNerdSymbols(stack) {
  const raw = (stack || '').trim();
  if (!raw) {
    return `${EMBEDDED_PRIMARY}, ${PROMPT_SYMBOL}, ${NERD_SYMBOLS}, monospace`;
  }

  const parts = raw.split(',').map((part) => part.trim()).filter(Boolean);
  const filtered = parts.filter((part) => {
    const name = part.replace(/^["']|["']$/g, '');
    return !SYMBOLS_FAMILY_RE.test(name) && !PROMPT_FAMILY_RE.test(name);
  });

  const monoIdx = filtered.findIndex((part) => {
    const name = part.replace(/^["']|["']$/g, '').toLowerCase();
    return name === 'monospace' || name === 'ui-monospace';
  });

  if (monoIdx === -1) {
    filtered.push(PROMPT_SYMBOL, NERD_SYMBOLS, 'monospace');
  } else {
    filtered.splice(monoIdx, 0, PROMPT_SYMBOL, NERD_SYMBOLS);
  }

  return filtered.join(', ');
}

/**
 * @param {string} [fontFamily]
 * @returns {string}
 */
export function resolveTerminalFontFamily(fontFamily) {
  const raw = (fontFamily || '').trim();

  if (!raw) {
    if (isNerdFontAvailable()) {
      return withNerdSymbols('"FiraCode Nerd Font", monospace');
    }
    return withNerdSymbols(`${EMBEDDED_PRIMARY}, monospace`);
  }

  if (NERD_FONT_RE.test(raw)) {
    if (isNerdFontAvailable()) {
      return withNerdSymbols(raw);
    }
    return withNerdSymbols(`${EMBEDDED_PRIMARY}, monospace`);
  }

  return withNerdSymbols(raw);
}

export function getDefaultLocalTerminalFontFamily() {
  try {
    const saved = localStorage.getItem('basicapp_local_terminal_font_family');
    if (saved) return resolveTerminalFontFamily(saved);
  } catch { /* ignore */ }
  return resolveTerminalFontFamily('"FiraCode Nerd Font", monospace');
}
