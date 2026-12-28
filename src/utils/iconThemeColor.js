import { uiThemes } from '../themes/ui-themes';
import { futuristCatalog } from '../themes/icon-themes/futurist-catalog';
import { vscodeActionCatalog } from '../themes/icon-themes/vscode-catalog';
import { persistSyncedSetting } from './persistSyncedSetting';

export const ICON_COLOR_MODES = ['pack', 'theme', 'custom'];

export const ICON_COLOR_SURFACES = {
  sidebar: {
    modeKey: 'iconThemeSidebarColorMode',
    colorKey: 'iconThemeSidebarColor',
    themeKey: 'iconThemeSidebar'
  },
  file: {
    modeKey: 'iconThemeColorMode',
    colorKey: 'iconThemeColor',
    themeKey: 'iconTheme'
  },
  action: {
    modeKey: 'sessionActionIconColorMode',
    colorKey: 'sessionActionIconColor',
    themeKey: 'sessionActionIconTheme'
  }
};

export const ICON_COLOR_STORAGE_KEYS = Object.values(ICON_COLOR_SURFACES).flatMap((item) => [item.modeKey, item.colorKey]);

const listeners = new Set();
let snapshot = 0;

const TREE_FILE = ['sidebar', 'file'];
const ALL_SURFACES = ['sidebar', 'file', 'action'];

/**
 * Variantes de solo color retiradas del catálogo.
 * parent = estilo que se conserva; color = tinte original del clon.
 */
export const LEGACY_REMOVED_ICON_THEMES = {
  ghostCyan: { parent: 'ghost_ui', color: '#67e8f9', surfaces: TREE_FILE },
  ghostAmber: { parent: 'ghost_ui', color: '#fbbf24', surfaces: TREE_FILE },
  ghostEmerald: { parent: 'ghost_ui', color: '#34d399', surfaces: TREE_FILE },
  ghostCrimson: { parent: 'ghost_ui', color: '#fb7185', surfaces: TREE_FILE },
  ghostViolet: { parent: 'ghost_ui', color: '#c084fc', surfaces: TREE_FILE },
  ghostArctic: { parent: 'ghost_ui', color: '#7dd3fc', surfaces: TREE_FILE },
  ghostSakura: { parent: 'ghost_ui', color: '#f9a8d4', surfaces: TREE_FILE },
  ghostOcean: { parent: 'ghost_ui', color: '#38bdf8', surfaces: TREE_FILE },
  ghostToxic: { parent: 'ghost_ui', color: '#a3e635', surfaces: TREE_FILE },
  ghostCopper: { parent: 'ghost_ui', color: '#fb923c', surfaces: TREE_FILE },
  ghostLemon: { parent: 'ghost_ui', color: '#facc15', surfaces: TREE_FILE },
  ghostLagoon: { parent: 'ghost_ui', color: '#2dd4bf', surfaces: TREE_FILE },
  holoAmber: { parent: 'holoCyan', color: '#ffb000', surfaces: ALL_SURFACES },
  holoEmerald: { parent: 'holoCyan', color: '#00ff88', surfaces: ALL_SURFACES },
  holoCrimson: { parent: 'holoCyan', color: '#ff0055', surfaces: ALL_SURFACES },
  holoViolet: { parent: 'holoCyan', color: '#a855f7', surfaces: ALL_SURFACES },
  plasmaCore: { parent: 'holoCyan', color: '#00f2ff', surfaces: ALL_SURFACES },
  synthOcean: { parent: 'synthSunset', color: '#38bdf8', surfaces: ALL_SURFACES },
  synthEmerald: { parent: 'synthSunset', color: '#22c55e', surfaces: ALL_SURFACES },
  synthCrimson: { parent: 'synthSunset', color: '#ef4444', surfaces: ALL_SURFACES },
  synthArctic: { parent: 'synthSunset', color: '#38bdf8', surfaces: ALL_SURFACES },
  synthViolet: { parent: 'synthSunset', color: '#a855f7', surfaces: ALL_SURFACES },
  synthToxic: { parent: 'synthSunset', color: '#84cc16', surfaces: ALL_SURFACES },
  synthCopper: { parent: 'synthSunset', color: '#ea580c', surfaces: ALL_SURFACES },
  synthSakura: { parent: 'synthSunset', color: '#f472b6', surfaces: ALL_SURFACES },
  synthLemon: { parent: 'synthSunset', color: '#eab308', surfaces: ALL_SURFACES },
  synthLagoon: { parent: 'synthSunset', color: '#14b8a6', surfaces: ALL_SURFACES },
  stealthOps: { parent: 'synthSunset', color: '#ff5500', surfaces: ALL_SURFACES },
  terminalAmber: { parent: 'terminalHud', color: '#ffb000', surfaces: ALL_SURFACES },
  terminalCyan: { parent: 'terminalHud', color: '#00e5ff', surfaces: ALL_SURFACES },
  terminalMagenta: { parent: 'terminalHud', color: '#ff4ecd', surfaces: ALL_SURFACES },
  terminalRed: { parent: 'terminalHud', color: '#ff3355', surfaces: ALL_SURFACES },
  terminalOrange: { parent: 'terminalHud', color: '#ff6a00', surfaces: ALL_SURFACES },
  terminalViolet: { parent: 'terminalHud', color: '#c084fc', surfaces: ALL_SURFACES },
  terminalIce: { parent: 'terminalHud', color: '#e0f2fe', surfaces: ALL_SURFACES },
  ayu: { parent: 'monokaiPro', color: '#ffcc66', accent: '#73d0ff', surfaces: ALL_SURFACES },
  cobalt2: { parent: 'celestial', color: '#ffc600', accent: '#0088ff', surfaces: ALL_SURFACES },
  codestackr: { parent: 'celestial', color: '#ff652f', accent: '#00e5ff', surfaces: ALL_SURFACES },
  fireflyPro: { parent: 'celestial', color: '#facc15', accent: '#50fa7b', surfaces: ALL_SURFACES },
  horizon: { parent: 'ariakeDark', color: '#e95678', accent: '#fab795', surfaces: ALL_SURFACES },
  midnightCity: { parent: 'andromeda', color: '#9d4edd', accent: '#00b4d8', surfaces: ALL_SURFACES },
  midnightSynth: { parent: 'andromeda', color: '#ff2a85', accent: '#00f0ff', surfaces: ALL_SURFACES },
  natty: { parent: 'ariakeDark', color: '#4dabf7', accent: '#38d9a9', surfaces: ALL_SURFACES },
  nightOwl: { parent: 'monokaiPro', color: '#c792ea', accent: '#7fdbca', surfaces: ALL_SURFACES },
  noctis: { parent: 'monokaiPro', color: '#16a3b6', accent: '#e69533', surfaces: ALL_SURFACES },
  jellyfish: { parent: 'andromeda', color: '#ff5c8a', accent: '#00f5d4', surfaces: ALL_SURFACES },
  outrun: { parent: 'andromeda', color: '#ff0055', accent: '#00ffff', surfaces: ALL_SURFACES }
};

const legacyByLower = new Map(
  Object.entries(LEGACY_REMOVED_ICON_THEMES).map(([id, spec]) => [id.toLowerCase(), { id, ...spec }])
);

const futuristById = new Map(futuristCatalog.map((item) => [item.id, item]));
const vscodeById = new Map(vscodeActionCatalog.map((item) => [item.id, item]));

function readStorage(key, fallback = '') {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    if (value == null || value === '') localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch (_) { /* ignore */ }
}

export function normalizeHexColor(value) {
  if (!value || typeof value !== 'string') return '';
  const raw = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
    return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`.toLowerCase();
  }
  return '';
}

export function readUiAccentColor() {
  const css = typeof document !== 'undefined'
    ? normalizeHexColor(getComputedStyle(document.documentElement).getPropertyValue('--ui-button-primary').trim())
    : '';
  if (css) return css;
  const themeName = readStorage('ui_theme', 'Light');
  return normalizeHexColor(uiThemes[themeName]?.colors?.buttonPrimary) || '#3b82f6';
}

export function readIconColorMode(surface) {
  const keys = ICON_COLOR_SURFACES[surface];
  const mode = keys ? readStorage(keys.modeKey, 'pack') : 'pack';
  return ICON_COLOR_MODES.includes(mode) ? mode : 'pack';
}

export function readIconCustomColor(surface) {
  const keys = ICON_COLOR_SURFACES[surface];
  return keys ? normalizeHexColor(readStorage(keys.colorKey)) : '';
}

export function lookupLegacyRemovedIconTheme(themeId, surface = 'sidebar') {
  const spec = legacyByLower.get(String(themeId || '').toLowerCase());
  if (!spec) return null;
  if (spec.surfaces && !spec.surfaces.includes(surface)) return null;
  return spec;
}

export function resolveRemovedIconThemeId(themeId, surface = 'sidebar') {
  const raw = String(themeId || '');
  const spec = lookupLegacyRemovedIconTheme(raw, surface);
  return spec ? spec.parent : raw;
}

export function legacyCloneColor(themeId, surface = 'sidebar') {
  return lookupLegacyRemovedIconTheme(themeId, surface)?.color || '';
}

export function legacyNotebookPalette(themeId) {
  const spec = lookupLegacyRemovedIconTheme(themeId, 'file')
    || lookupLegacyRemovedIconTheme(themeId, 'sidebar');
  if (!spec) return null;
  if (spec.parent === 'ghost_ui') return { kind: 'ghost', color: spec.color };
  if (spec.accent) return { kind: 'vscode', stroke: spec.color, accent: spec.accent };
  return null;
}

export function clonePackColor(themeId, surface = 'sidebar') {
  const legacy = legacyCloneColor(themeId, surface);
  if (legacy) return legacy;
  const id = String(themeId || '');
  if (id === 'ghost_ui' || id.toLowerCase() === 'ghost_ui') return '#ffffff';
  const futurist = futuristById.get(id);
  if (futurist) return futurist.stroke || futurist.c2 || futurist.glow || '';
  const vscode = vscodeById.get(id);
  if (vscode) return vscode.stroke || vscode.glow || '';
  return '';
}

export function canonicalVisibleIconThemeId(themeId, { surface = 'sidebar' } = {}) {
  const id = String(themeId || '');
  if (!id) return id;
  const resolved = resolveRemovedIconThemeId(id, surface);
  if (resolved.toLowerCase() === 'ghost_ui') return 'ghost_ui';
  const futurist = futuristById.get(resolved) || [...futuristById.values()].find((item) => item.id.toLowerCase() === resolved.toLowerCase());
  if (futurist) return futurist.id;
  const vscode = vscodeById.get(resolved) || [...vscodeById.values()].find((item) => item.id.toLowerCase() === resolved.toLowerCase());
  if (vscode) {
    if (surface === 'action' && ['material', 'dracula', 'onedark', 'palenight', 'tokyonight'].includes(vscode.id)) {
      return vscode.id;
    }
    return vscode.id;
  }
  return resolved;
}

export function visibleThemeMeta(meta) {
  return (meta || []).filter((item) => !item.hidden);
}

export function visibleIconThemeLabel(themeId, meta, surface = 'sidebar') {
  const canonical = canonicalVisibleIconThemeId(themeId, { surface });
  const list = meta || [];
  const visible = list.find((item) => item.id === canonical || String(item.id).toLowerCase() === String(canonical).toLowerCase());
  if (visible?.name) return visible.name;
  const stored = list.find((item) => item.id === themeId || String(item.id).toLowerCase() === String(themeId || '').toLowerCase());
  return stored?.name || canonical || themeId || '—';
}

export function migrateRemovedIconThemeSettings() {
  if (typeof localStorage === 'undefined') return false;
  let changed = false;

  Object.entries(ICON_COLOR_SURFACES).forEach(([surface, keys]) => {
    const stored = readStorage(keys.themeKey);
    const spec = lookupLegacyRemovedIconTheme(stored, surface);
    if (!spec) return;
    writeStorage(keys.themeKey, spec.parent);
    changed = true;
    if (readIconColorMode(surface) === 'pack' && spec.color) {
      writeStorage(keys.modeKey, 'custom');
      writeStorage(keys.colorKey, spec.color);
    }
  });

  try {
    const raw = localStorage.getItem('sidebarSectionAppearance');
    if (raw) {
      const map = JSON.parse(raw);
      let sectionChanged = false;
      Object.values(map || {}).forEach((entry) => {
        if (!entry || typeof entry !== 'object') return;
        const spec = lookupLegacyRemovedIconTheme(entry.iconTheme, 'sidebar');
        if (!spec) return;
        entry.iconTheme = spec.parent;
        sectionChanged = true;
      });
      if (sectionChanged) {
        writeStorage('sidebarSectionAppearance', JSON.stringify(map));
        changed = true;
      }
    }
  } catch (_) { /* ignore */ }

  return changed;
}

export function resolveIconTint(surface, themeId) {
  migrateRemovedIconThemeSettings();
  const mode = readIconColorMode(surface);
  if (mode === 'pack') {
    return legacyCloneColor(themeId, surface) || null;
  }
  if (mode === 'custom') {
    return readIconCustomColor(surface) || clonePackColor(themeId, surface) || readUiAccentColor();
  }
  return readUiAccentColor();
}

export function subscribeIconColor(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getIconColorSnapshot() {
  return snapshot;
}

export function bumpIconColorSnapshot() {
  snapshot += 1;
  listeners.forEach((listener) => {
    try { listener(); } catch (_) { /* ignore */ }
  });
  try {
    window.dispatchEvent(new Event('icon-theme-changed'));
  } catch (_) { /* ignore */ }
}

export function notifyIconColorChanged() {
  bumpIconColorSnapshot();
  try {
    window.dispatchEvent(new Event('settings-updated'));
  } catch (_) { /* ignore */ }
}

export function persistIconColorSetting(key, value) {
  persistSyncedSetting(key, value === '' ? null : value);
  notifyIconColorChanged();
}
