import { themeManager } from './themeManager';
import { persistSyncedSetting } from './persistSyncedSetting';
import { canonicalLayoutId, isLayoutCssReady, layoutNeedsExtraCss, loadLayoutCss } from './deferredAppStyles';
import { translateOr } from '../i18n/translate.js';

/** Clave localStorage del estilo de apariencia (layout global de la UI). */
export const UI_LAYOUT_STORAGE_KEY = 'ui_layout';

const LAYOUT_BODY_CLASSES = ['layout-default', 'layout-cyberpunk', 'layout-unified', 'layout-unified-compact', 'layout-unified-rounded', 'layout-unified-app-rounded', 'layout-atelier', 'layout-mux', 'layout-islas', 'layout-dock', 'layout-tablero', 'layout-studio'];

/** Opciones de layout para selectores rápidos (titlebar, etc.). */
export const UI_LAYOUT_OPTIONS = [
  { id: 'default', name: 'Default', icon: 'pi-box' },
  { id: 'unified', name: 'Unified', icon: 'pi-stop' },
  { id: 'unified-compact', name: 'Unified Compacto', icon: 'pi-minus' },
  { id: 'unified-rounded', name: 'Unified Rounded', icon: 'pi-circle' },
  { id: 'unified-app-rounded', name: 'App Rounded', icon: 'pi-window-maximize' },
  { id: 'cyberpunk', name: 'Cyberpunk', icon: 'pi-bolt' },
  { id: 'atelier', name: 'Atelier', icon: 'pi-star' },
  { id: 'mux', name: 'Mux', icon: 'pi-th-large' },
  { id: 'studio', name: 'Studio', icon: 'pi-desktop' },
  { id: 'islas', name: 'Islas', icon: 'pi-th-large' },
  { id: 'dock', name: 'Dock', icon: 'pi-arrow-down' },
  { id: 'tablero', name: 'Tablero', icon: 'pi-id-card' },
];

export function getLocalizedUiLayoutOptions() {
  return UI_LAYOUT_OPTIONS.map((opt) => ({
    ...opt,
    name: translateOr(`settings.appearance.layoutUi.layouts.${opt.id}.name`, opt.name)
  }));
}

function syncIconThemeForLayout(layoutId) {
  if (layoutId === 'cyberpunk') {
    localStorage.setItem('iconTheme', 'cyber_blue');
    localStorage.setItem('iconThemeSidebar', 'cyber_blue');
  } else if (layoutId === 'tablero') {
    localStorage.setItem('iconTheme', 'fluent');
    localStorage.setItem('iconThemeSidebar', 'fluent');
  } else if (
    layoutId === 'unified' ||
    layoutId === 'unified-compact' ||
    layoutId === 'unified-rounded' ||
    layoutId === 'unified-app-rounded' ||
    layoutId === 'atelier' ||
    layoutId === 'mux' ||
    layoutId === 'islas' ||
    layoutId === 'dock' ||
    layoutId === 'studio'
  ) {
    localStorage.setItem('iconTheme', 'cupertino');
    localStorage.setItem('iconThemeSidebar', 'cupertino');
  } else if (layoutId === 'default') {
    localStorage.setItem('iconTheme', 'ghost_ui');
    localStorage.setItem('iconThemeSidebar', 'ghost_ui');
  } else {
    return;
  }
  window.dispatchEvent(new CustomEvent('settings-updated', {
    detail: { source: 'layout-sync' }
  }));
}

let layoutApplySeq = 0;

function readStoredLayoutId() {
  let layoutId = localStorage.getItem(UI_LAYOUT_STORAGE_KEY) || 'unified';
  if (layoutId === 'modern-custom') {
    layoutId = 'unified-rounded';
    localStorage.setItem(UI_LAYOUT_STORAGE_KEY, layoutId);
  }
  if (layoutId === 'brutal' || layoutId === 'gaceta') {
    layoutId = 'atelier';
    localStorage.setItem(UI_LAYOUT_STORAGE_KEY, layoutId);
  }
  if (layoutId === 'rail' || layoutId === 'console' || layoutId === 'kiosk') {
    layoutId = 'studio';
    localStorage.setItem(UI_LAYOUT_STORAGE_KEY, layoutId);
  }
  return layoutId;
}

function commitLayoutClass(layoutId) {
  document.body.classList.remove(...LAYOUT_BODY_CLASSES);
  // Unified Compacto hereda todo el chrome de Unified + overrides densos.
  if (layoutId === 'unified-compact') {
    document.body.classList.add('layout-unified', 'layout-unified-compact');
  } else {
    document.body.classList.add(`layout-${layoutId}`);
  }
  if (window.electronAPI && window.electronAPI.setWindowCorners) {
    window.electronAPI.setWindowCorners(layoutId);
  }
}

/**
 * Aplica en <body> el layout guardado (moderno / cyberpunk / unificado).
 * Si la hoja extra aún no está lista, conserva la clase anterior hasta que llegue.
 * @returns {string} layoutId aplicado
 */
export function applyUILayoutFromStorage() {
  if (typeof document === 'undefined') {
    return 'unified';
  }

  const layoutId = readStoredLayoutId();
  const seq = ++layoutApplySeq;
  if (!layoutNeedsExtraCss(layoutId) || isLayoutCssReady(layoutId)) {
    commitLayoutClass(layoutId);
    return layoutId;
  }

  loadLayoutCss(layoutId).then(() => {
    if (seq !== layoutApplySeq) return;
    commitLayoutClass(layoutId);
  }).catch((err) => {
    console.warn('[Layout] No se pudo cargar el CSS de', canonicalLayoutId(layoutId), err);
  });
  return layoutId;
}

export function whenLayoutCssReady() {
  if (typeof document === 'undefined') return Promise.resolve('unified');
  const layoutId = readStoredLayoutId();
  if (!layoutNeedsExtraCss(layoutId) || isLayoutCssReady(layoutId)) {
    commitLayoutClass(layoutId);
    return Promise.resolve(layoutId);
  }
  const seq = ++layoutApplySeq;
  return loadLayoutCss(layoutId).then(() => {
    if (seq === layoutApplySeq) commitLayoutClass(layoutId);
    return layoutId;
  });
}

/**
 * Persiste y aplica un layout de UI (iconos + body class + titlebar).
 * @param {string} layoutId
 * @returns {string} layoutId aplicado
 */
export function setUILayout(layoutId) {
  if (!layoutId) return applyUILayoutFromStorage();
  persistSyncedSetting(UI_LAYOUT_STORAGE_KEY, layoutId);
  syncIconThemeForLayout(layoutId);
  const applied = applyUILayoutFromStorage();
  themeManager.refreshTitlebarForCurrentLayout();
  window.dispatchEvent(new Event('layout-changed'));
  return applied;
}

export function getCurrentUILayoutId() {
  try {
    const id = localStorage.getItem(UI_LAYOUT_STORAGE_KEY) || 'unified';
    return id === 'modern-custom' ? 'unified-rounded' : id;
  } catch {
    return 'unified';
  }
}
