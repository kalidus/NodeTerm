/**
 * Carga de CSS de apariencia y de paneles secundarios.
 * El arranque solo pide la distribución y los efectos del tema activo.
 * El resto entra con el componente que lo usa.
 */

const LAYOUT_LOADERS = {
  atelier: () => import('../styles/layout/atelier.css'),
  mux: () => import('../styles/layout/mux.css'),
  islas: () => import('../styles/layout/islas.css'),
  dock: () => import('../styles/layout/dock.css'),
  tablero: () => import('../styles/layout/tablero.css'),
  studio: () => import('../styles/layout/studio.css')
};

const LAYOUT_ALIASES = {
  brutal: 'atelier',
  gaceta: 'atelier',
  rail: 'studio',
  console: 'studio',
  kiosk: 'studio',
  'modern-custom': 'unified-rounded'
};

const pending = new Map();

function loadOnce(key, loader) {
  if (!pending.has(key)) {
    pending.set(key, loader().catch((err) => {
      pending.delete(key);
      throw err;
    }));
  }
  return pending.get(key);
}

export function canonicalLayoutId(layoutId) {
  const id = typeof layoutId === 'string' && layoutId ? layoutId : 'unified';
  return LAYOUT_ALIASES[id] || id;
}

export function layoutNeedsExtraCss(layoutId) {
  return Object.hasOwn(LAYOUT_LOADERS, canonicalLayoutId(layoutId));
}

export function loadLayoutCss(layoutId) {
  const id = canonicalLayoutId(layoutId);
  const loader = LAYOUT_LOADERS[id];
  if (!loader) return Promise.resolve(id);
  return loadOnce(`layout:${id}`, loader).then(() => id);
}

export function loadAnimatedThemesCss() {
  return loadOnce('animated-themes', () => import('../styles/components/animated-themes.css'));
}

export function themeNeedsAnimationCss(theme) {
  return Boolean(theme?.colors?.animationType);
}

export async function ensureStartupAppearanceCss({ layoutId, theme } = {}) {
  const tasks = [loadLayoutCss(layoutId)];
  if (themeNeedsAnimationCss(theme)) tasks.push(loadAnimatedThemesCss());
  await Promise.all(tasks);
}

/** Compatibilidad: ya no precarga paneles ni todas las distribuciones. */
export function loadDeferredFeatureCss() {
  return Promise.resolve();
}

export function warmDeferredFeatureCss() {}
