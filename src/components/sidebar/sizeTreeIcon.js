import React from 'react';

const DEFAULT_SIZE = 20;

export function normalizeTreeIconSize(sizePx, fallback = DEFAULT_SIZE) {
  const value = Number(sizePx);
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return Math.max(12, Math.min(32, Math.round(value)));
}

export function treeGlyphStyle(sizePx) {
  const size = normalizeTreeIconSize(sizePx);
  return {
    fontSize: `${size}px`,
    width: `${size}px`,
    height: `${size}px`,
    flexShrink: 0
  };
}

/**
 * Encaja un icono de árbol o explorador en la caja única de tamaño.
 * El viewBox del pack define la forma; el tamaño de pantalla es siempre sizePx.
 */
export function sizeTreeIcon(icon, sizePx, extraStyle) {
  if (!React.isValidElement(icon)) return icon;
  const size = normalizeTreeIconSize(sizePx);
  const isSvg = icon.type === 'svg';
  const nextProps = {
    width: size,
    height: size,
    className: [icon.props.className, 'nt-tree-icon'].filter(Boolean).join(' '),
    style: {
      ...icon.props.style,
      ...extraStyle,
      width: `${size}px`,
      height: `${size}px`,
      flexShrink: 0,
      display: icon.props.style?.display || 'block'
    }
  };
  if (isSvg) {
    nextProps.preserveAspectRatio = icon.props.preserveAspectRatio || 'xMidYMid meet';
  }
  return React.cloneElement(icon, nextProps);
}
