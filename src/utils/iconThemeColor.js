import { uiThemes } from '../themes/ui-themes';
import { ghostCatalog } from '../themes/icon-themes/ghost-catalog';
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

const GHOST_FAMILY = {
  canonicalId: 'ghost_ui',
  ids: new Set(['ghost_ui', ...ghostCatalog.map((item) => item.id)]),
  colors: Object.fromEntries([
    ['ghost_ui', '#ffffff'],
    ...ghostCatalog.map((item) => [item.id, item.color])
  ])
};

const FUTURIST_CANONICAL = {
  holo: 'holoCyan',
  synth: 'synthSunset',
  cyber: 'cyberpunkPro',
  tron: 'tronBlue',
  terminal: 'terminalHud'
};

const VSCODE_CANONICAL = {
  duotone: 'monokaiPro',
  neon: 'andromeda',
  horizon: 'ariakeDark',
  studio: 'celestial',
  kawaii: 'pinkCatBoo'
};

const futuristById = new Map(futuristCatalog.map((item) => [item.id, item]));
const vscodeById = new Map(vscodeActionCatalog.map((item) => [item.id, item]));

function readStorage(key, fallback = '') {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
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

export function clonePackColor(themeId) {
  const id = String(themeId || '');
  if (GHOST_FAMILY.colors[id]) return GHOST_FAMILY.colors[id];
  const futurist = futuristById.get(id);
  if (futurist) return futurist.stroke || futurist.c2 || futurist.glow || '';
  const vscode = vscodeById.get(id);
  if (vscode) return vscode.stroke || vscode.glow || '';
  return '';
}

export function canonicalVisibleIconThemeId(themeId, { surface = 'sidebar' } = {}) {
  const id = String(themeId || '');
  if (!id) return id;
  if (GHOST_FAMILY.ids.has(id) && id !== 'ghost_ui') return 'ghost_ui';
  const futurist = futuristById.get(id);
  if (futurist) return FUTURIST_CANONICAL[futurist.style] || id;
  const vscode = vscodeById.get(id);
  if (vscode) {
    if (surface === 'action' && ['material', 'dracula', 'onedark', 'palenight', 'tokyonight'].includes(id)) {
      return id;
    }
    return VSCODE_CANONICAL[vscode.style] || id;
  }
  return id;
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

export function resolveIconTint(surface, themeId) {
  const mode = readIconColorMode(surface);
  if (mode === 'pack') return null;
  if (mode === 'custom') {
    return readIconCustomColor(surface) || clonePackColor(themeId) || readUiAccentColor();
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
