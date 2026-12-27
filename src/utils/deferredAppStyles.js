/**
 * Carga de CSS de apariencia y de paneles secundarios.
 * El arranque solo pide la distribución y los efectos del tema activo.
 * El resto entra con el componente que lo usa.
 */

import { pinTreeThemeCssOrder as pinLoadedTreeThemeCssOrder } from './cssSheetOrder.js';

const LAYOUT_LOADERS = {
  default: () => import('../styles/layout/default.css'),
  cyberpunk: () => import('../styles/layout/cyberpunk.css'),
  'unified-rounded': () => import('../styles/layout/unified-rounded.css'),
  'unified-app-rounded': () => import('../styles/layout/unified-app-rounded.css'),
  'unified-compact': () => import('../styles/layout/unified-compact.css'),
  atelier: () => import('../styles/layout/atelier.css'),
  mux: () => import('../styles/layout/mux.css'),
  islas: () => import('../styles/layout/islas.css'),
  dock: () => import('../styles/layout/dock.css'),
  tablero: () => import('../styles/layout/tablero.css'),
  studio: () => import('../styles/layout/studio.css')
};

const TAB_LAYOUT_LOADERS = {
  compact: () => import('../styles/components/tab-layouts/compact.css'),
  spacious: () => import('../styles/components/tab-layouts/spacious.css'),
  underline: () => import('../styles/components/tab-layouts/underline.css'),
  boxed: () => import('../styles/components/tab-layouts/boxed.css'),
  minimal: () => import('../styles/components/tab-layouts/minimal.css'),
  vscode: () => import('../styles/components/tab-layouts/vscode.css'),
  browser: () => import('../styles/components/tab-layouts/browser.css'),
  classicBrowser: () => import('../styles/components/tab-layouts/classicBrowser.css'),
  retroTerminal: () => import('../styles/components/tab-layouts/retroTerminal.css'),
  arcPills: () => import('../styles/components/tab-layouts/arcPills.css'),
  chrome: () => import('../styles/components/tab-layouts/chrome.css'),
  termius: () => import('../styles/components/tab-layouts/termius.css')
};

const BASE_FRAME_STYLES = new Set(['default', 'macos', 'gnome', 'kde', 'windows', 'minimal']);

const LAYOUT_ALIASES = {
  brutal: 'atelier',
  gaceta: 'atelier',
  rail: 'studio',
  console: 'studio',
  kiosk: 'studio',
  'modern-custom': 'unified-rounded'
};

const pending = new Map();
const loadedLayoutCss = new Set();
const loadedAnimationCss = new Set();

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

/** True si el layout no necesita hoja extra o esa hoja ya está inyectada. */
export function isLayoutCssReady(layoutId) {
  const id = canonicalLayoutId(layoutId);
  return !layoutNeedsExtraCss(id) || loadedLayoutCss.has(id);
}

export function loadLayoutCss(layoutId) {
  const id = canonicalLayoutId(layoutId);
  const loader = LAYOUT_LOADERS[id];
  if (!loader) return Promise.resolve(id);
  return loadOnce(`layout:${id}`, loader).then(() => {
    loadedLayoutCss.add(id);
    return id;
  });
}

export function loadTabLayoutCss(layoutId) {
  const loader = TAB_LAYOUT_LOADERS[layoutId];
  if (!loader) return Promise.resolve(layoutId || 'default');
  return loadOnce(`tab-layout:${layoutId}`, loader).then(() => layoutId);
}

export function frameStyleNeedsSkinCss(styleId) {
  return Boolean(styleId) && !BASE_FRAME_STYLES.has(styleId);
}

export function loadTerminalFrameSkinCss() {
  return loadOnce('terminal-frame-skins', () => import('../styles/components/terminal-frame-skins.css'));
}

const TREE_THEME_LOADERS = {
  minimal: () => import('../styles/components/tree-themes/minimal.css'),
  cursor: () => import('../styles/components/tree-themes/cursor.css'),
  cursorCompact: () => import('../styles/components/tree-themes/cursorCompact.css'),
  connected: () => import('../styles/components/tree-themes/connected.css'),
  compact: () => import('../styles/components/tree-themes/compact.css'),
  dotted: () => import('../styles/components/tree-themes/dotted.css'),
  modern: () => import('../styles/components/tree-themes/modern.css'),
  connectedCompact: () => import('../styles/components/tree-themes/connectedCompact.css'),
  modernCompact: () => import('../styles/components/tree-themes/modernCompact.css'),
  neon: () => import('../styles/components/tree-themes/neon.css'),
  cyber: () => import('../styles/components/tree-themes/cyber.css'),
  circuit: () => import('../styles/components/tree-themes/circuit.css'),
  terminal: () => import('../styles/components/tree-themes/terminal.css'),
  matrix: () => import('../styles/components/tree-themes/matrix.css'),
  hologram: () => import('../styles/components/tree-themes/hologram.css'),
  gradient: () => import('../styles/components/tree-themes/gradient.css'),
  aurora: () => import('../styles/components/tree-themes/aurora.css'),
  frost: () => import('../styles/components/tree-themes/frost.css'),
  double: () => import('../styles/components/tree-themes/double.css'),
  explorer: () => import('../styles/components/tree-themes/explorer.css'),
  windowsClassic: () => import('../styles/components/tree-themes/windowsClassic.css'),
  protocol: () => import('../styles/components/tree-themes/protocol.css')
};

export function canonicalTreeThemeCssId(themeId) {
  if (themeId === 'default') return 'cursorCompact';
  return TREE_THEME_LOADERS[themeId] ? themeId : 'cursorCompact';
}

export function loadTreeThemeSharedCss() {
  return loadOnce('tree-themes-shared', () => import('../styles/components/tree-themes.css'));
}

function pinTreeThemeCssOrder() {
  if (typeof document === 'undefined') return;
  pinLoadedTreeThemeCssOrder(document);
}

export function loadTreeThemeCss(themeId) {
  const id = canonicalTreeThemeCssId(themeId);
  return loadTreeThemeSharedCss()
    .then(() => loadOnce(`tree-theme:${id}`, TREE_THEME_LOADERS[id]))
    .then(() => {
      pinTreeThemeCssOrder();
      return id;
    });
}

export function loadTreeThemesCss(themeIds = []) {
  const ids = [...new Set((themeIds.length ? themeIds : ['cursorCompact']).map(canonicalTreeThemeCssId))];
  return loadTreeThemeSharedCss()
    .then(() => Promise.all(ids.map((id) => loadOnce(`tree-theme:${id}`, TREE_THEME_LOADERS[id]))))
    .then(() => {
      pinTreeThemeCssOrder();
      return ids;
    });
}

export function storedTreeThemeIds() {
  const ids = new Set();
  try {
    const stored = localStorage.getItem('nodeterm_tree_theme') || localStorage.getItem('treeTheme') || 'cursorCompact';
    ids.add(canonicalTreeThemeCssId(stored));
    const raw = localStorage.getItem('sidebarSectionAppearance');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        Object.values(parsed).forEach((entry) => {
          if (entry && typeof entry.treeTheme === 'string') ids.add(canonicalTreeThemeCssId(entry.treeTheme));
        });
      }
    }
  } catch {
    ids.add('cursorCompact');
  }
  if (!ids.size) ids.add('cursorCompact');
  return [...ids];
}

export function loadStoredTreeThemeCss() {
  return loadTreeThemesCss(storedTreeThemeIds());
}

export function loadAnimatedThemesCss(animationType) {
  return import('./animatedThemeCss')
    .then((mod) => mod.loadAnimatedThemeCss(animationType))
    .then((id) => {
      if (id) loadedAnimationCss.add(id);
      return id;
    });
}

export function isAnimatedThemeCssReady(animationType) {
  return Boolean(animationType) && loadedAnimationCss.has(animationType);
}

export function themeNeedsAnimationCss(theme) {
  return Boolean(theme?.colors?.animationType);
}

export async function ensureStartupAppearanceCss({ layoutId, theme, tabLayoutId, frameStyle, homeFrameStyle } = {}) {
  const tasks = [loadLayoutCss(layoutId), loadTabLayoutCss(tabLayoutId || 'default')];
  if (themeNeedsAnimationCss(theme)) tasks.push(loadAnimatedThemesCss(theme.colors.animationType));
  tasks.push(loadStoredTreeThemeCss());
  if (frameStyleNeedsSkinCss(frameStyle) || frameStyleNeedsSkinCss(homeFrameStyle)) {
    tasks.push(loadTerminalFrameSkinCss());
  }
  await Promise.all(tasks);
}

/** Compatibilidad: ya no precarga paneles ni todas las distribuciones. */
export function loadDeferredFeatureCss() {
  return Promise.resolve();
}

export function warmDeferredFeatureCss() {}
