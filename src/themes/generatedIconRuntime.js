import { futuristCatalog } from './icon-themes/futurist-catalog';
import { vscodeActionCatalog, vscodeCatalog } from './icon-themes/vscode-catalog';
import { resolveRemovedIconThemeId } from '../utils/iconThemeColor';

const builders = {
  tree: new Map(),
  action: new Map(),
  rail: new Map()
};

const cache = {
  tree: new Map(),
  action: new Map(),
  rail: new Map()
};

const COLOR_FIELDS = ['color', 'c1', 'c2', 'c3', 'veil', 'glow', 'stroke', 'accent', 'secondary', 'tertiary'];

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function hexToHsl(hex) {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('#') || hex.length < 7) return [0, 0, 0];
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      default: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return [h * 360, s * 100, l * 100];
}

function hslToHex(h, s, l) {
  const sat = clamp(s, 0, 100) / 100;
  const lig = clamp(l, 0, 100) / 100;
  const a = sat * Math.min(lig, 1 - lig);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    const color = lig - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

function retintHex(original, target) {
  if (!original || typeof original !== 'string' || !original.startsWith('#')) return original;
  const [, s, l] = hexToHsl(original);
  const [th, ts] = hexToHsl(target);
  if (s < 10 && l < 22) return original;
  if (s < 10) return hslToHex(th, Math.max(ts, 28), l);
  return hslToHex(th, clamp((s * 0.3) + (ts * 0.7), 24, 92), l);
}

export function derivePaletteSpec(spec, targetColor) {
  const next = {
    ...spec,
    id: `${spec.id}__${String(targetColor || '').replace('#', '')}`
  };
  COLOR_FIELDS.forEach((field) => {
    if (next[field]) next[field] = retintHex(next[field], targetColor);
  });
  if (spec.color || spec.id === 'ghost_ui' || String(spec.id || '').startsWith('ghost')) {
    next.color = targetColor;
  }
  return next;
}

export function registerGeneratedBuilder(kind, id, builder) {
  if (!builders[kind] || !id || typeof builder !== 'function') return;
  builders[kind].set(id, builder);
  builders[kind].set(String(id).toLowerCase(), builder);
}

function sameId(left, right) {
  return String(left || '').toLowerCase() === String(right || '').toLowerCase();
}

function lookupSpec(themeId) {
  const id = resolveRemovedIconThemeId(
    resolveRemovedIconThemeId(themeId, 'sidebar'),
    'action'
  );
  if (sameId(id, 'ghost_ui') || sameId(themeId, 'ghost_ui')) {
    return { id: 'ghost_ui', name: 'Ghost UI', color: '#ffffff' };
  }
  return futuristCatalog.find((item) => sameId(item.id, id) || sameId(item.id, themeId))
    || vscodeActionCatalog.find((item) => sameId(item.id, id) || sameId(item.id, themeId))
    || vscodeCatalog.find((item) => sameId(item.id, id) || sameId(item.id, themeId))
    || null;
}

export function isGeneratedIconTheme(themeId) {
  return Boolean(lookupSpec(themeId));
}

export function getRebuiltGeneratedTheme(kind, themeId, targetColor) {
  if (!targetColor || !themeId) return null;
  const spec = lookupSpec(themeId);
  if (!spec) return null;
  const builder = builders[kind]?.get(spec.id) || builders[kind]?.get(String(spec.id).toLowerCase())
    || builders[kind]?.get(themeId) || builders[kind]?.get(String(themeId).toLowerCase());
  if (!builder) return null;
  const key = `${kind}:${spec.id}:${targetColor}`;
  if (cache[kind].has(key)) return cache[kind].get(key);
  const built = builder(derivePaletteSpec(spec, targetColor));
  cache[kind].set(key, built);
  return built;
}

export function getRebuiltGeneratedIcons(kind, themeId, targetColor) {
  const theme = getRebuiltGeneratedTheme(kind, themeId, targetColor);
  if (!theme) return null;
  return theme.icons || theme;
}
