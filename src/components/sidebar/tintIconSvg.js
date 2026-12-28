import React from 'react';
import { hexToHsl } from './svgColorUtils';
import { normalizeHexColor, resolveIconTint, resolveRemovedIconThemeId } from '../../utils/iconThemeColor';
import { getRebuiltGeneratedIcons, getRebuiltGeneratedTheme } from '../../themes/generatedIconRuntime';

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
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

function parseColor(value) {
  if (!value || typeof value !== 'string') return null;
  const raw = value.trim();
  if (raw === 'none' || raw === 'transparent' || raw.startsWith('url(')) return null;
  if (raw === 'currentColor') return { kind: 'current' };
  if (raw === 'white') return { kind: 'hex', hex: '#ffffff' };
  if (raw === 'black') return { kind: 'hex', hex: '#000000' };
  const hex = normalizeHexColor(raw);
  if (hex) return { kind: 'hex', hex };
  const rgb = raw.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
  if (!rgb) return null;
  const toHex = (n) => Math.round(Number(n)).toString(16).padStart(2, '0');
  return {
    kind: 'hex',
    hex: `#${toHex(rgb[1])}${toHex(rgb[2])}${toHex(rgb[3])}`,
    alpha: rgb[4]
  };
}

function retintValue(value, targetHex, { tintNeutrals = false } = {}) {
  const parsed = parseColor(value);
  if (!parsed) return value;
  if (parsed.kind === 'current') return targetHex;
  const [h, s, l] = hexToHsl(parsed.hex);
  const [th, ts] = hexToHsl(targetHex);
  if (!tintNeutrals && s < 12) return value;
  const next = (tintNeutrals && s < 12)
    ? targetHex
    : hslToHex(th, s < 12 ? Math.max(ts, 42) : clamp((s * 0.35) + (ts * 0.65), 18, 92), l);
  if (parsed.alpha != null) {
    const r = parseInt(next.slice(1, 3), 16);
    const g = parseInt(next.slice(3, 5), 16);
    const b = parseInt(next.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${parsed.alpha})`;
  }
  void h;
  return next;
}

function tintProps(props, targetHex, options) {
  if (!props) return props;
  const next = { ...props };
  ['fill', 'stroke', 'stopColor', 'floodColor', 'color'].forEach((key) => {
    if (next[key]) next[key] = retintValue(next[key], targetHex, options);
  });
  if (next.style && typeof next.style === 'object') {
    next.style = { ...next.style };
    if (next.style.color) next.style.color = retintValue(next.style.color, targetHex, options);
    if (next.style.fill) next.style.fill = retintValue(next.style.fill, targetHex, options);
    if (next.style.stroke) next.style.stroke = retintValue(next.style.stroke, targetHex, options);
  }
  return next;
}

export function tintIconSvg(element, targetColor, options = {}) {
  const targetHex = normalizeHexColor(targetColor);
  if (!targetHex || !React.isValidElement(element)) return element;

  const walk = (node, index = 0) => {
    if (!React.isValidElement(node)) return node;
    const nextProps = tintProps(node.props, targetHex, options);
    const children = node.props?.children;
    let nextChildren = children;
    if (Array.isArray(children)) {
      nextChildren = children.map((child, idx) => walk(child, idx));
    } else if (children) {
      nextChildren = walk(children, 0);
    }
    if (!nextProps.key) nextProps.key = `tint-${index}`;
    return React.cloneElement(node, nextProps, nextChildren);
  };

  const tinted = walk(element);
  return React.cloneElement(tinted, {
    style: {
      ...(tinted.props.style || {}),
      color: targetHex
    }
  });
}

export function tintIconMap(icons, targetColor, options = {}) {
  if (!icons || !targetColor) return icons;
  const next = {};
  Object.keys(icons).forEach((key) => {
    next[key] = tintIconSvg(icons[key], targetColor, options);
  });
  return next;
}

export function shouldTintNeutrals(themeId) {
  const id = String(themeId || '').toLowerCase();
  return id === 'ghost_ui' || id.startsWith('ghost');
}

export function applySurfaceTint(icon, surface, themeId) {
  const id = resolveRemovedIconThemeId(themeId, surface === 'action' ? 'action' : surface === 'file' ? 'file' : 'sidebar');
  const tint = resolveIconTint(surface, themeId);
  if (!tint) return icon;
  return tintIconSvg(icon, tint, { tintNeutrals: shouldTintNeutrals(id) });
}

export function applySurfaceTintMap(icons, surface, themeId) {
  const id = resolveRemovedIconThemeId(themeId, surface === 'action' ? 'action' : surface === 'file' ? 'file' : 'sidebar');
  const tint = resolveIconTint(surface, themeId);
  if (!tint || !icons) return icons;
  const kind = surface === 'action' ? 'action' : 'tree';
  const rebuilt = getRebuiltGeneratedIcons(kind, id, tint);
  if (rebuilt) return rebuilt;
  return tintIconMap(icons, tint, { tintNeutrals: shouldTintNeutrals(id) });
}

export function getTintedSessionActionIcons(sessionActionIconThemes, themeId) {
  const id = resolveRemovedIconThemeId(themeId || 'modern', 'action');
  const icons = sessionActionIconThemes?.[id]?.icons
    || sessionActionIconThemes?.modern?.icons
    || sessionActionIconThemes?.classic?.icons;
  return applySurfaceTintMap(icons, 'action', id) || icons;
}

export function getSurfaceThemeIcons(iconThemesMap, themeId, surface, fallbackId = 'nord') {
  const id = resolveRemovedIconThemeId(themeId, surface === 'file' ? 'file' : 'sidebar');
  const tint = resolveIconTint(surface, themeId);
  if (tint) {
    const rebuilt = getRebuiltGeneratedTheme('tree', id, tint);
    if (rebuilt?.icons) return rebuilt.icons;
  }
  return iconThemesMap?.[id]?.icons
    || iconThemesMap?.[String(id || '').toLowerCase()]?.icons
    || iconThemesMap?.[fallbackId]?.icons
    || {};
}

export function applyGeneratedRailTint(icon, themeId, iconKey) {
  const id = resolveRemovedIconThemeId(themeId, 'action');
  const tint = resolveIconTint('action', themeId);
  if (!tint) return icon;
  const rebuilt = getRebuiltGeneratedIcons('rail', id, tint);
  if (rebuilt?.[iconKey]) return rebuilt[iconKey];
  return tintIconSvg(icon, tint, { tintNeutrals: shouldTintNeutrals(id) });
}
