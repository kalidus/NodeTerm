/**
 * AppMenu - utilidades y clases compartidas para menus contextuales/app.
 * Look unificado via tokens --ui-context-* y clase app-menu-surface.
 */

export const APP_MENU_SURFACE_CLASS = 'app-menu-surface';
export const APP_MENU_ITEM_CLASS = 'app-menu-item';
export const APP_MENU_SEPARATOR_CLASS = 'app-menu-separator';
export const APP_MENU_EMPTY_CLASS = 'app-menu-empty';

/**
 * Props de estilo posicion fixed tipicas para menus custom (React).
 * @param {{ left: number, top: number }} position
 * @param {object} [extra]
 */
export function getAppMenuSurfaceStyle(position = {}, extra = {}) {
  return {
    position: 'fixed',
    left: position.left ?? position.x ?? 0,
    top: position.top ?? position.y ?? 0,
    zIndex: 9999,
    minWidth: 180,
    maxHeight: 320,
    overflow: 'auto',
    ...extra
  };
}

/**
 * Combina clases de superficie de menu.
 * @param {...(string|false|null|undefined)} classes
 */
export function appMenuClassNames(...classes) {
  return ['app-menu-surface', ...classes].filter(Boolean).join(' ');
}

/**
 * Calcula left/top (y maxHeight si hace falta) para que un menu fixed
 * quede dentro del viewport. Usa width/height de layout (offset*) preferiblemente,
 * ya que getBoundingClientRect puede subestimar durante animaciones con transform.
 *
 * @param {{ x?: number, y?: number, left?: number, top?: number, width: number, height: number, margin?: number }} opts
 * @returns {{ left: number, top: number, maxHeight: number|undefined }}
 */
export function clampFixedMenuPosition({
  x,
  y,
  left: leftIn,
  top: topIn,
  width,
  height,
  margin = 8
} = {}) {
  const windowWidth = typeof window !== 'undefined' ? window.innerWidth : 0;
  const windowHeight = typeof window !== 'undefined' ? window.innerHeight : 0;
  const safeWidth = Math.max(0, Number(width) || 0);
  const safeHeight = Math.max(0, Number(height) || 0);
  const maxAvailableHeight = Math.max(0, windowHeight - margin * 2);

  let left = Number(leftIn ?? x ?? 0) || 0;
  let top = Number(topIn ?? y ?? 0) || 0;
  let maxHeight;

  if (safeWidth > 0 && left + safeWidth > windowWidth - margin) {
    left = windowWidth - safeWidth - margin;
  }
  left = Math.max(margin, left);

  if (safeHeight > maxAvailableHeight) {
    top = margin;
    maxHeight = maxAvailableHeight;
  } else {
    if (top + safeHeight > windowHeight - margin) {
      top = windowHeight - safeHeight - margin;
    }
    top = Math.max(margin, top);

    const spaceBelow = windowHeight - margin - top;
    if (safeHeight > spaceBelow) {
      maxHeight = Math.max(0, spaceBelow);
    }
  }

  return {
    left: Math.round(left),
    top: Math.round(top),
    maxHeight: maxHeight != null ? Math.round(maxHeight) : undefined
  };
}

/**
 * Mide el elemento con offsetWidth/offsetHeight (estable ante transforms),
 * aplica clampFixedMenuPosition y escribe left/top/maxHeight/overflowY en el DOM.
 *
 * @param {HTMLElement|null} el
 * @param {{ x?: number, y?: number, left?: number, top?: number, margin?: number }} coords
 * @returns {{ left: number, top: number, maxHeight: number|undefined }|null}
 */
export function applyFixedMenuPosition(el, coords = {}) {
  if (!el || typeof window === 'undefined') return null;

  const width = el.offsetWidth || 0;
  const height = el.offsetHeight || 0;
  const { left, top, maxHeight } = clampFixedMenuPosition({
    ...coords,
    width,
    height,
    margin: coords.margin ?? 8
  });

  el.style.left = `${left}px`;
  el.style.top = `${top}px`;

  if (maxHeight != null) {
    el.style.maxHeight = `${maxHeight}px`;
    el.style.overflowY = 'auto';
  } else {
    el.style.removeProperty('max-height');
    // No forzar overflowY; CSS de seguridad puede aportar el default
  }

  return { left, top, maxHeight };
}

export default {
  APP_MENU_SURFACE_CLASS,
  APP_MENU_ITEM_CLASS,
  APP_MENU_SEPARATOR_CLASS,
  APP_MENU_EMPTY_CLASS,
  getAppMenuSurfaceStyle,
  appMenuClassNames,
  clampFixedMenuPosition,
  applyFixedMenuPosition
};
