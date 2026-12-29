import React, { useState, useEffect, useRef, useCallback } from 'react';
import '../styles/pages/dashboard.css';
import { OverlayPanel } from 'primereact/overlaypanel';
import { getVersionInfo } from '../version-info';
import { useTranslation } from '../i18n/hooks/useTranslation';
import TabbedTerminal from './TabbedTerminal';
import ConnectionHistory from './ConnectionHistory';
import StandaloneStatusBar from './StandaloneStatusBar';
import { uiThemes } from '../themes/ui-themes';
import { themeManager } from '../utils/themeManager';
import { themes } from '../themes';
import { getRecents, getFavorites, onUpdate, getRecentPasswords, subscribeRecents, recordRecentPassword } from '../utils/connectionStore';
import { STORAGE_KEYS } from '../utils/constants';
import { isUnixWslDefault } from '../utils/defaultLocalTerminal';
import { writeText as clipboardWriteText } from '../utils/clipboard';
import {
  persistHomeTabSetting,
  readBoolSetting,
  readFloatSetting,
  HOME_BACKDROP_BLUR_KEY,
  HOME_BACKDROP_BLUR_DEFAULT,
  clampHomeBackdropBlur,
  homeBackdropFilter
} from '../utils/homeTabSync';
import { persistSyncedSetting } from '../utils/persistSyncedSetting';
import localStorageSyncService from '../services/LocalStorageSyncService';
import {
  getLocalizedTerminalFrameStyleOptions,
  getCurrentHomeTabFrameStyle,
  getTerminalFrameStyleLabel,
  setHomeTabFrameStyle as persistHomeTabFrameStyle
} from '../utils/terminalFrameStyle';
import { adjustOpacity, homePanelSurface } from '../utils/homePanelOpacity';
import {
  calculateDragSnap,
  calculateResizeSnap,
  autoEqualizeBottomRow,
  clampPanelsToCanvas,
  clampRectToCanvas,
  attachCanvasSize,
  scalePanelsToCanvas,
  resolveLayoutSourceCanvas,
  getLayoutCanvasSize,
  preserveShowingPanels,
  MINIMIZED_PANEL_HEIGHT as SNAP_MINIMIZED_HEIGHT
} from '../utils/homeTabSnapping';
import {
  getBuiltinPresets,
  getUserPresets,
  saveUserPreset,
  deleteUserPreset,
  getCurrentDisplayKey,
  saveLayoutForCurrentDisplay,
  saveLayoutForDisplay,
  ensureRequiredHomeTerminal,
  placeMasterKeySetupPanel,
  buildFirstRunHomePanelsLayout,
  resolveSavedHomePanelsLayout,
  MONITOR_LAYOUTS_KEY
} from '../utils/homeTabPresets';
import { ensureHomeWidgetLayout } from '../utils/homeWidgets';
import { allocHomePanelZ } from '../utils/homePanelStack';
import HomeOptionsOverlay from './home/HomeOptionsOverlay';
import TerminalFrameStyleOption from './TerminalFrameStyleOption';
import { useHomeWallpaper } from '../utils/homeWallpaper';

function layoutHasPanel(layout, panelId) {
  return !!(layout && layout[panelId] && typeof layout[panelId] === 'object');
}

function placeIntroRecordingsPanel(layout, canvasW, canvasH) {
  const w = canvasW > 100 ? canvasW : 1200;
  const h = canvasH > 100 ? canvasH : 800;
  const pad = 16;
  const width = Math.min(380, Math.max(280, w - pad * 2));
  const height = Math.min(340, Math.max(180, h - pad * 2));
  return {
    ...layout,
    recordings: {
      ...(layout.recordings || {}),
      visible: true,
      x: Math.max(pad, w - width - pad),
      y: pad,
      width,
      height,
      minWidth: 280,
      minHeight: 180,
      zIndex: 30,
      isMaximized: false,
      isMinimized: false
    }
  };
}

function placeUnlockPanel(layout, canvasW, canvasH, zIndex) {
  const w = canvasW > 100 ? canvasW : 1200;
  const h = canvasH > 100 ? canvasH : 800;
  const pad = 16;
  const width = Math.min(540, Math.max(460, Math.floor(w * 0.4)));
  const height = Math.min(760, Math.max(620, Math.floor(h * 0.88)));
  return {
    ...layout,
    unlock: {
      ...(layout.unlock || {}),
      visible: true,
      x: Math.max(pad, Math.floor((w - width) / 2)),
      y: Math.max(pad, Math.floor((h - height) / 2)),
      width,
      height,
      minWidth: 420,
      minHeight: 520,
      zIndex: zIndex || allocHomePanelZ(),
      isMaximized: false,
      isMinimized: false
    }
  };
}

const computeDefaultPanelsLayout = (cWidth = (typeof window !== 'undefined' ? window.innerWidth : 1200), cHeight = (typeof window !== 'undefined' ? window.innerHeight : 800)) => {
  const w = cWidth > 100 ? cWidth : 1200;
  const h = cHeight > 100 ? cHeight : 800;
  const builtins = getBuiltinPresets(w, h);
  if (builtins.launcher?.layout) {
    return ensureRequiredHomeTerminal(ensureHomeWidgetLayout(builtins.launcher.layout, w, h));
  }
  return ensureHomeWidgetLayout({
    search: { visible: true, x: 20, y: 16, width: 560, height: 200, minWidth: 220, minHeight: 128, zIndex: 20, isMaximized: false },
    terminal: { visible: true, x: 20, y: 228, width: Math.max(380, w - 40), height: Math.max(240, h - 252), minWidth: 380, minHeight: 200, zIndex: 10, isMaximized: false },
    canvasWidth: w,
    canvasHeight: h
  }, w, h);
};

function loadHomePanelsLayoutState({ needsMasterKeySetup = false, masterKey = null } = {}) {
  const resolved = resolveSavedHomePanelsLayout();
  if (!resolved.layout) {
    return {
      firstRun: true,
      layout: buildFirstRunHomePanelsLayout(
        typeof window !== 'undefined' ? window.innerWidth : 1200,
        typeof window !== 'undefined' ? window.innerHeight : 800,
        { showMasterKey: Boolean(needsMasterKeySetup && !masterKey) }
      )
    };
  }

  const saved = resolved.layout;
  const defaults = computeDefaultPanelsLayout();
  const introduceRecordings = !layoutHasPanel(saved, 'recordings');
  const merged = { ...defaults, ...saved };
  const canvas = getLayoutCanvasSize(merged) || getLayoutCanvasSize(saved);
  const canvasW = canvas?.width || defaults.canvasWidth;
  const canvasH = canvas?.height || defaults.canvasHeight;
  let loaded = ensureRequiredHomeTerminal(
    ensureHomeWidgetLayout(merged, canvasW, canvasH)
  );
  if (introduceRecordings) {
    loaded = placeIntroRecordingsPanel(loaded, loaded.canvasWidth || canvasW, loaded.canvasHeight || canvasH);
  }
  return { firstRun: false, layout: loaded };
}

const MINIMIZED_PANEL_HEIGHT = SNAP_MINIMIZED_HEIGHT;

function getPanelRestoreHeight(panelId, current) {
  if (current && current.preMinimizedHeight) return current.preMinimizedHeight;
  if (panelId === 'search') return 126;
  if (panelId === 'terminal') return 240;
  return 280;
}

function withRequiredTerminalVisible(panel, panelId) {
  if (panelId !== 'terminal' || !panel) return panel;
  return { ...panel, visible: true };
}

function buildMinimizedPanelState(current, panelId) {
  if (!current) return current;
  if (current.isMinimized) {
    return withRequiredTerminalVisible({ ...current }, panelId);
  }
  const baseHeight = current.isMaximized && current.originalBounds
    ? current.originalBounds.height
    : current.height;
  const baseX = current.isMaximized && current.originalBounds
    ? current.originalBounds.x
    : current.x;
  const baseY = current.isMaximized && current.originalBounds
    ? current.originalBounds.y
    : current.y;
  const baseWidth = current.isMaximized && current.originalBounds
    ? current.originalBounds.width
    : current.width;

  return withRequiredTerminalVisible({
    ...current,
    x: baseX,
    y: baseY,
    width: baseWidth,
    preMinimizedHeight: baseHeight,
    height: MINIMIZED_PANEL_HEIGHT,
    isMinimized: true,
    isMaximized: false,
    originalBounds: null
  }, panelId);
}

function buildRestoredPanelState(current, panelId) {
  if (!current) return current;
  const restored = current.isMinimized
    ? {
        ...current,
        height: getPanelRestoreHeight(panelId, current),
        isMinimized: false,
        preMinimizedHeight: undefined,
        zIndex: allocHomePanelZ()
      }
    : { ...current };
  return withRequiredTerminalVisible(restored, panelId);
}

/**
 * Organiza de forma inteligente todos los paneles visibles actualmente
 * en una cuadrícula o distribución óptima según la resolución de la pantalla.
 */
const computeAutoOrganizeLayout = (currentLayout, width, height) => {
  const w = width > 100 ? width : 1200;
  const h = height > 100 ? height : 800;
  const pad = 16;
  const gap = 12;

  const next = { ...currentLayout };

  // 1. Buscador centrado superior
  const hasSearch = next.search && next.search.visible !== false;
  let topOffset = pad;
  if (hasSearch) {
    const sWidth = Math.min(Math.max(520, Math.floor(w * 0.48)), 640);
    const sHeight = 124;
    const sX = Math.max(pad, Math.floor((w - sWidth) / 2));
    const sY = pad;
    next.search = {
      ...next.search,
      visible: true,
      x: sX,
      y: sY,
      width: sWidth,
      height: sHeight,
      isMaximized: false
    };
    topOffset = sY + sHeight + gap;
  }

  const availableH = Math.max(220, h - topOffset - pad);
  const availableW = Math.max(340, w - pad * 2);

  // Paneles secundarios activos
  const activeSecondary = [];
  if (next.terminal && next.terminal.visible !== false) activeSecondary.push('terminal');
  if (next.recents && next.recents.visible) activeSecondary.push('recents');
  if (next.favorites && next.favorites.visible) activeSecondary.push('favorites');
  if (next.sysmon && next.sysmon.visible) activeSecondary.push('sysmon');
  if (next.filters && next.filters.visible) activeSecondary.push('filters');
  if (next.sessions && next.sessions.visible) activeSecondary.push('sessions');
  if (next.vault && next.vault.visible) activeSecondary.push('vault');
  if (next.notes && next.notes.visible) activeSecondary.push('notes');
  if (next.groups && next.groups.visible) activeSecondary.push('groups');
  if (next.recordings && next.recordings.visible) activeSecondary.push('recordings');

  const count = activeSecondary.length;

  if (count === 0) return next;

  if (count === 1) {
    // 1 panel: ocupa todo el ancho y alto disponible
    const key = activeSecondary[0];
    next[key] = {
      ...next[key],
      x: pad,
      y: topOffset,
      width: availableW,
      height: availableH,
      isMaximized: false
    };
  } else if (count === 2) {
    // 2 paneles: Divididos en 2 columnas equilibradas
    const colW = Math.max(280, Math.floor((availableW - gap) / 2));
    next[activeSecondary[0]] = {
      ...next[activeSecondary[0]],
      x: pad,
      y: topOffset,
      width: colW,
      height: availableH,
      isMaximized: false
    };
    next[activeSecondary[1]] = {
      ...next[activeSecondary[1]],
      x: pad + colW + gap,
      y: topOffset,
      width: availableW - colW - gap,
      height: availableH,
      isMaximized: false
    };
  } else if (count === 3) {
    // 3 paneles: Terminal a la izquierda (52%) y los otros 2 apilados a la derecha
    if (activeSecondary.includes('terminal')) {
      const termW = Math.floor(availableW * 0.52);
      const rightW = availableW - termW - gap;
      const otherKeys = activeSecondary.filter((k) => k !== 'terminal');
      const rightH = Math.floor((availableH - gap) / 2);

      next.terminal = {
        ...next.terminal,
        x: pad,
        y: topOffset,
        width: termW,
        height: availableH,
        isMaximized: false
      };
      next[otherKeys[0]] = {
        ...next[otherKeys[0]],
        x: pad + termW + gap,
        y: topOffset,
        width: rightW,
        height: rightH,
        isMaximized: false
      };
      next[otherKeys[1]] = {
        ...next[otherKeys[1]],
        x: pad + termW + gap,
        y: topOffset + rightH + gap,
        width: rightW,
        height: availableH - rightH - gap,
        isMaximized: false
      };
    } else {
      // 3 columnas equilibradas
      const colW = Math.floor((availableW - gap * 2) / 3);
      activeSecondary.forEach((key, idx) => {
        next[key] = {
          ...next[key],
          x: pad + idx * (colW + gap),
          y: topOffset,
          width: idx === 2 ? (availableW - 2 * (colW + gap)) : colW,
          height: availableH,
          isMaximized: false
        };
      });
    }
  } else if (count >= 4) {
    // 4 o más paneles: Cuadrícula 2 columnas
    const colW = Math.floor((availableW - gap) / 2);
    const rowCount = Math.ceil(count / 2);
    const rowH = Math.floor((availableH - gap * (rowCount - 1)) / rowCount);

    activeSecondary.forEach((key, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      next[key] = {
        ...next[key],
        x: pad + col * (colW + gap),
        y: topOffset + row * (rowH + gap),
        width: col === 1 ? (availableW - colW - gap) : colW,
        height: row === rowCount - 1 ? (availableH - (rowCount - 1) * (rowH + gap)) : rowH,
        isMaximized: false
      };
    });
  }

  return next;
};

const HomeTab = ({
  isActiveTab = true,
  onCreateSSHConnection,
  onCreateFolder,
  onOpenFileExplorer,
  onOpenSettings,
  localFontFamily,
  localFontSize,
  localPowerShellTheme,
  setLocalPowerShellTheme,
  localLinuxTerminalTheme,
  setLocalLinuxTerminalTheme,
  onCreateRdpConnection,
  onCreateVncConnection,
  onEditConnection,
  onLoadGroup,
  onOpenSSHTunnel,
  sidebarNodes = null,
  activeIds = new Set(),
  masterKey = null,
  secureStorage = null,
  needsMasterKeySetup = false,
  onMasterKeySetupSuccess = null,
  needsUnlock = false,
  onVaultUnlockSuccess = null,
  unlockHint = '',
  isMinimalMode = false,
  titleBarCollapsed = false,
  tabBarCollapsed = false,
  onContextMenu = null,
  terminalRefs = null
}) => {
  const { t: tPalette } = useTranslation('palette');
  const [activeIndex, setActiveIndex] = useState(0);
  const [terminalState, setTerminalState] = useState('normal');
  const [terminalFrameStyle, setTerminalFrameStyle] = useState(() => getCurrentHomeTabFrameStyle());

  useEffect(() => {
    const syncFrame = (e) => {
      const style = e?.detail?.style || getCurrentHomeTabFrameStyle();
      setTerminalFrameStyle(style);
    };
    window.addEventListener('home-frame-style-changed', syncFrame);
    return () => window.removeEventListener('home-frame-style-changed', syncFrame);
  }, []);

  const [favType, setFavType] = useState('all');
  const [recentConnections, setRecentConnections] = useState([]); // Estado para conexiones recientes
  const [recentPasswords, setRecentPasswords] = useState([]); // Estado para passwords recientes
  const [iconThemeKey, setIconThemeKey] = useState(0); // Para forzar re-render cuando cambia el tema de iconos
  const [statusBarVisible, setStatusBarVisible] = useState(() => {
    // Cargar preferencia desde localStorage, por defecto visible
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.HOME_TAB_STATUS_BAR_VISIBLE);
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  }); // Estado para mostrar/ocultar status bar
  const [terminalTitle, setTerminalTitle] = useState('Terminal Local');
  const [showLocalTerminalTabs, setShowLocalTerminalTabs] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.HOME_TAB_LOCAL_TERMINAL_TABS_VISIBLE);
      return saved !== null ? saved === 'true' : false;
    } catch {
      return false;
    }
  });

  const [rightColumnCollapsed, setRightColumnCollapsed] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.HOME_TAB_RIGHT_COLUMN_COLLAPSED);
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });
  const [rightColumnVisible, setRightColumnVisible] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.HOME_TAB_RIGHT_COLUMN_VISIBLE);
      return saved !== null ? saved === 'true' : false;
    } catch {
      return false;
    }
  });

  const [homeCardVisible, setHomeCardVisible] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.HOME_TAB_CARD_VISIBLE);
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  const [localTerminalMaximized, setLocalTerminalMaximized] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.HOME_TAB_LOCAL_TERMINAL_MAXIMIZED);
      return saved !== null ? saved === 'true' : false;
    } catch {
      return false;
    }
  });

  const [terminalOpacity, setTerminalOpacity] = useState(() => {
    try {
      const saved = localStorage.getItem('nodeterm_terminal_opacity');
      return saved !== null ? parseFloat(saved) : 1.0;
    } catch {
      return 1.0;
    }
  });

  const [homeBackdropBlur, setHomeBackdropBlur] = useState(() => {
    return clampHomeBackdropBlur(readFloatSetting(HOME_BACKDROP_BLUR_KEY, HOME_BACKDROP_BLUR_DEFAULT));
  });

  const [liteEffectsOn, setLiteEffectsOn] = useState(() => {
    try {
      return document.documentElement.getAttribute('data-ui-lite-effects') === 'true';
    } catch {
      return false;
    }
  });

  const [hideNonTerminalHeaders, setHideNonTerminalHeaders] = useState(() => {
    return readBoolSetting(STORAGE_KEYS.HOME_TAB_HIDE_NON_TERMINAL_HEADERS, false);
  });

  useEffect(() => {
    const onLite = (e) => setLiteEffectsOn(!!e.detail?.enabled);
    window.addEventListener('nodeterm-lite-effects-changed', onLite);
    return () => window.removeEventListener('nodeterm-lite-effects-changed', onLite);
  }, []);

  useEffect(() => {
    persistHomeTabSetting('nodeterm_terminal_opacity', terminalOpacity.toString());
  }, [terminalOpacity]);

  useEffect(() => {
    persistHomeTabSetting(HOME_BACKDROP_BLUR_KEY, String(homeBackdropBlur));
  }, [homeBackdropBlur]);

  useEffect(() => {
    persistHomeTabSetting(STORAGE_KEYS.HOME_TAB_HIDE_NON_TERMINAL_HEADERS, hideNonTerminalHeaders ? 'true' : 'false');
  }, [hideNonTerminalHeaders]);

  const syncHomeOptionsFromStorage = React.useCallback(() => {
    setTerminalOpacity(readFloatSetting('nodeterm_terminal_opacity', 1.0));
    setHomeBackdropBlur(clampHomeBackdropBlur(readFloatSetting(HOME_BACKDROP_BLUR_KEY, HOME_BACKDROP_BLUR_DEFAULT)));
    setTerminalFrameStyle(getCurrentHomeTabFrameStyle());
    setShowLocalTerminalTabs(readBoolSetting(STORAGE_KEYS.HOME_TAB_LOCAL_TERMINAL_TABS_VISIBLE, false));
    setStatusBarVisible(readBoolSetting(STORAGE_KEYS.HOME_TAB_STATUS_BAR_VISIBLE, true));
    setRightColumnVisible(readBoolSetting(STORAGE_KEYS.HOME_TAB_RIGHT_COLUMN_VISIBLE, false));
    setRightColumnCollapsed(readBoolSetting(STORAGE_KEYS.HOME_TAB_RIGHT_COLUMN_COLLAPSED, true));
    setHomeCardVisible(readBoolSetting(STORAGE_KEYS.HOME_TAB_CARD_VISIBLE, true));
    setLocalTerminalMaximized(readBoolSetting(STORAGE_KEYS.HOME_TAB_LOCAL_TERMINAL_MAXIMIZED, false));
    setHideNonTerminalHeaders(readBoolSetting(STORAGE_KEYS.HOME_TAB_HIDE_NON_TERMINAL_HEADERS, false));
    const linuxTheme = localStorage.getItem('localLinuxTerminalTheme');
    if (linuxTheme && setLocalLinuxTerminalTheme) {
      setLocalLinuxTerminalTheme(linuxTheme);
    }
  }, [setLocalLinuxTerminalTheme]);

  // Sincronizar opciones Home cuando llegan datos de otra instancia
  useEffect(() => {
    window.addEventListener('settings-updated', syncHomeOptionsFromStorage);
    window.addEventListener('localstorage-sync-ready', syncHomeOptionsFromStorage);
    window.addEventListener('storage', syncHomeOptionsFromStorage);
    return () => {
      window.removeEventListener('settings-updated', syncHomeOptionsFromStorage);
      window.removeEventListener('localstorage-sync-ready', syncHomeOptionsFromStorage);
      window.removeEventListener('storage', syncHomeOptionsFromStorage);
    };
  }, [syncHomeOptionsFromStorage]);

  const versionInfo = getVersionInfo();
  const embeddedTabbedTerminalRef = useRef();
  const embeddedTerminalInitialized = useRef(false); // evitar crear tabs nuevas al cambiar de vista
  const containerRef = useRef(null);
  const mainAreaRef = useRef(null);

  const homeOptionsOverlayRef = useRef(null);
  const localThemeOverlayRef = useRef(null);
  const frameStyleOverlayRef = useRef(null);

  // Abrir opciones de Home desde la titlebar (icono sliders)
  useEffect(() => {
    const openHomeOptions = (e) => {
      const anchor = e?.detail?.anchor;
      const overlay = homeOptionsOverlayRef.current;
      if (!anchor || !overlay?.toggle) return;
      overlay.toggle({
        currentTarget: anchor,
        target: anchor,
        preventDefault() {},
        stopPropagation() {},
      });
    };
    window.addEventListener('open-home-options', openHomeOptions);
    return () => window.removeEventListener('open-home-options', openHomeOptions);
  }, []);
  const [containerHeight, setContainerHeight] = useState(window.innerHeight - 100);
  const [containerWidth, setContainerWidth] = useState(window.innerWidth - 100);
  const prevContainerSizeRef = useRef({
    width: 0,
    height: 0,
    measured: false
  });

  // Estado modular para paneles arrastrables y redimensionables.
  // El layout global es la fuente de verdad; el canvas actual solo escala la vista.
  const authoredLayoutRef = useRef(null);
  const isFreshFirstRunLayoutRef = useRef(false);
  const layoutUserEditedRef = useRef(false);
  const bootHadSavedLayoutRef = useRef(false);
  const [panelsLayout, setPanelsLayout] = useState(() => {
    try {
      const loadedState = loadHomePanelsLayoutState({ needsMasterKeySetup, masterKey });
      isFreshFirstRunLayoutRef.current = loadedState.firstRun;
      bootHadSavedLayoutRef.current = !loadedState.firstRun;
      authoredLayoutRef.current = loadedState.layout;
      return loadedState.layout;
    } catch (e) {
      console.warn('Failed to parse saved home panels layout:', e);
    }
    const fallback = (needsMasterKeySetup && !masterKey)
      ? buildFirstRunHomePanelsLayout(
          typeof window !== 'undefined' ? window.innerWidth : 1200,
          typeof window !== 'undefined' ? window.innerHeight : 800,
          { showMasterKey: true }
        )
      : computeDefaultPanelsLayout();
    authoredLayoutRef.current = fallback;
    isFreshFirstRunLayoutRef.current = Boolean(needsMasterKeySetup && !masterKey);
    return fallback;
  });

  const [snapToGrid, setSnapToGrid] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.HOME_TAB_SNAP_TO_GRID);
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  // Snapping Magnético Inteligente con guías visuales en tiempo real
  const [smartSnap, setSmartSnap] = useState(() => {
    try {
      const saved = localStorage.getItem('nodeterm_home_smart_snap');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });
  const [userPresets, setUserPresets] = useState(() => getUserPresets());
  const panelsLayoutRef = useRef(panelsLayout);
  panelsLayoutRef.current = panelsLayout;
  const smartSnapRef = useRef(smartSnap);
  smartSnapRef.current = smartSnap;
  const masterKeySetupDismissedRef = useRef(false);
  const unlockDismissedRef = useRef(false);
  const [newPresetName, setNewPresetName] = useState('');
  const lastDisplayKeyRef = useRef(getCurrentDisplayKey());
  const layoutSyncLockRef = useRef(0);

  const beginLayoutSync = useCallback(() => {
    layoutSyncLockRef.current = Date.now();
  }, []);

  const isLayoutSyncLocked = useCallback(() => (
    Date.now() - layoutSyncLockRef.current < 450
  ), []);

  // Persistencia con debounce para el layout de paneles (guarda global y por monitor)
  const savePanelsLayoutTimerRef = useRef(null);
  const persistPanelsLayoutNow = useCallback((layout) => {
    if (!layout) return;
    try {
      if (!layoutUserEditedRef.current) {
        const syncReady = localStorageSyncService.isSyncReady();
        if (!syncReady) return;
        if (isFreshFirstRunLayoutRef.current && resolveSavedHomePanelsLayout().layout) {
          return;
        }
      }
      const safe = ensureRequiredHomeTerminal(layout);
      persistSyncedSetting(STORAGE_KEYS.HOME_TAB_PANELS_LAYOUT, JSON.stringify(safe));
      saveLayoutForCurrentDisplay(safe);
      const monitorRaw = localStorage.getItem(MONITOR_LAYOUTS_KEY);
      if (monitorRaw) {
        persistSyncedSetting(MONITOR_LAYOUTS_KEY, monitorRaw);
      }
    } catch (err) {
      console.error('Error saving home panels layout:', err);
    }
  }, []);

  const savePanelsLayoutDebounced = useCallback((layout) => {
    if (savePanelsLayoutTimerRef.current) {
      clearTimeout(savePanelsLayoutTimerRef.current);
    }
    savePanelsLayoutTimerRef.current = setTimeout(() => {
      persistPanelsLayoutNow(layout);
      savePanelsLayoutTimerRef.current = null;
    }, 400);
  }, [persistPanelsLayoutNow]);

  const flushPanelsLayout = useCallback(() => {
    if (savePanelsLayoutTimerRef.current) {
      clearTimeout(savePanelsLayoutTimerRef.current);
      savePanelsLayoutTimerRef.current = null;
    }
    persistPanelsLayoutNow(authoredLayoutRef.current);
  }, [persistPanelsLayoutNow]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushPanelsLayout();
      }
    };
    window.addEventListener('beforeunload', flushPanelsLayout);
    window.addEventListener('pagehide', flushPanelsLayout);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('beforeunload', flushPanelsLayout);
      window.removeEventListener('pagehide', flushPanelsLayout);
      document.removeEventListener('visibilitychange', onVisibility);
      flushPanelsLayout();
    };
  }, [flushPanelsLayout]);

  const getCanvasSize = useCallback(() => ({
    width: containerWidth > 100 ? containerWidth : (mainAreaRef.current?.offsetWidth || window.innerWidth),
    height: containerHeight > 100 ? containerHeight : (mainAreaRef.current?.offsetHeight || window.innerHeight)
  }), [containerWidth, containerHeight]);

  const commitAuthoredLayout = useCallback((layout, { userEdit = true } = {}) => {
    if (userEdit) {
      layoutUserEditedRef.current = true;
      isFreshFirstRunLayoutRef.current = false;
    }
    const w = mainAreaRef.current?.offsetWidth || (containerWidth > 100 ? containerWidth : 0);
    const h = mainAreaRef.current?.offsetHeight || (containerHeight > 100 ? containerHeight : 0);
    const authored = attachCanvasSize(
      ensureRequiredHomeTerminal(layout),
      w > 0 ? w : (layout?.canvasWidth || 1200),
      h > 0 ? h : (layout?.canvasHeight || 800)
    );
    authoredLayoutRef.current = authored;
    savePanelsLayoutDebounced(authored);
    return authored;
  }, [containerWidth, containerHeight, savePanelsLayoutDebounced]);

  const scaleAuthoredToCanvas = useCallback((toW, toH) => {
    const authored = authoredLayoutRef.current;
    if (!authored || toW <= 0 || toH <= 0) return null;
    const source = resolveLayoutSourceCanvas(authored, toW, toH);
    return ensureRequiredHomeTerminal(
      preserveShowingPanels(
        authored,
        scalePanelsToCanvas(authored, source.width, source.height, toW, toH)
      )
    );
  }, []);

  const rehydratePanelsLayoutFromStorage = useCallback((event) => {
    if (layoutUserEditedRef.current) return;

    const syncKeys = Array.isArray(event?.detail?.keys) ? event.detail.keys : null;
    const importedHomeLayout = Boolean(
      syncKeys && syncKeys.some((key) => (
        key === STORAGE_KEYS.HOME_TAB_PANELS_LAYOUT || key === MONITOR_LAYOUTS_KEY
      ))
    );
    // settings-updated genérico (tema, apariencia, etc.) no debe recolocar paneles.
    if (event?.type === 'settings-updated' && !importedHomeLayout) return;
    // Si el arranque ya tenia layout en localStorage, el sync diferido no debe reaplicarlo.
    if (
      event?.type !== 'settings-updated'
      && bootHadSavedLayoutRef.current
      && !isFreshFirstRunLayoutRef.current
    ) {
      return;
    }

    let loadedState;
    try {
      loadedState = loadHomePanelsLayoutState({ needsMasterKeySetup, masterKey });
    } catch (e) {
      console.warn('Failed to rehydrate home panels layout:', e);
      return;
    }
    if (loadedState.firstRun) return;

    try {
      if (JSON.stringify(authoredLayoutRef.current) === JSON.stringify(loadedState.layout)) {
        isFreshFirstRunLayoutRef.current = false;
        bootHadSavedLayoutRef.current = true;
        return;
      }
    } catch {
      // Si no se puede comparar, aplicar el layout cargado.
    }

    isFreshFirstRunLayoutRef.current = false;
    bootHadSavedLayoutRef.current = true;
    authoredLayoutRef.current = loadedState.layout;
    const w = mainAreaRef.current?.offsetWidth || 0;
    const h = mainAreaRef.current?.offsetHeight || 0;
    if (w > 100 && h > 100) {
      const scaled = scaleAuthoredToCanvas(w, h);
      beginLayoutSync();
      setPanelsLayout(scaled || loadedState.layout);
    } else {
      beginLayoutSync();
      setPanelsLayout(loadedState.layout);
    }
    if (
      needsUnlock
      && !masterKey
      && !unlockDismissedRef.current
      && !panelsLayoutRef.current?.unlock?.visible
    ) {
      window.dispatchEvent(new Event('focus-vault-unlock'));
    }
    if (
      needsMasterKeySetup
      && !masterKey
      && !masterKeySetupDismissedRef.current
      && !panelsLayoutRef.current?.masterKey?.visible
    ) {
      window.dispatchEvent(new Event('focus-master-key-setup'));
    }
  }, [needsMasterKeySetup, masterKey, needsUnlock, scaleAuthoredToCanvas, beginLayoutSync]);

  useEffect(() => {
    window.addEventListener('localstorage-sync-ready', rehydratePanelsLayoutFromStorage);
    window.addEventListener('settings-updated', rehydratePanelsLayoutFromStorage);
    if (localStorageSyncService.isSyncReady()) {
      rehydratePanelsLayoutFromStorage();
    }
    return () => {
      window.removeEventListener('localstorage-sync-ready', rehydratePanelsLayoutFromStorage);
      window.removeEventListener('settings-updated', rehydratePanelsLayoutFromStorage);
    };
  }, [rehydratePanelsLayoutFromStorage]);

  const canvasSizeGetterRef = useRef(getCanvasSize);
  canvasSizeGetterRef.current = getCanvasSize;

  const handlePanelLayoutChange = useCallback((panelId, updates) => {
    if (isLayoutSyncLocked()) return;
    setPanelsLayout((prev) => {
      const currentPanel = prev[panelId] || {};
      const updatedPanel = panelId === 'terminal'
        ? { ...currentPanel, ...updates, visible: true }
        : { ...currentPanel, ...updates };
      const next = ensureRequiredHomeTerminal({ ...prev, [panelId]: updatedPanel });
      return commitAuthoredLayout(next);
    });
    if (mainAreaRef.current) {
      prevContainerSizeRef.current = {
        width: mainAreaRef.current.offsetWidth,
        height: mainAreaRef.current.offsetHeight,
        measured: true
      };
    }
  }, [commitAuthoredLayout, isLayoutSyncLocked]);

  const handlePanelDragEnd = useCallback((panelId, finalBounds) => {
    if (isLayoutSyncLocked()) return;
    const layout = panelsLayoutRef.current;
    const bounds = canvasSizeGetterRef.current();
    const panel = layout[panelId] || {};
    const moved =
      Math.abs((finalBounds.x) - (Number(panel.x) || 0)) >= 3
      || Math.abs((finalBounds.y) - (Number(panel.y) || 0)) >= 3;
    if (!moved) return;
    const minW = Math.min(panel.minWidth || 160, bounds.width);
    const minH = Math.min(
      panel.isMinimized ? MINIMIZED_PANEL_HEIGHT : (panel.minHeight || 90),
      bounds.height
    );
    let nextRect = {
      x: finalBounds.x,
      y: finalBounds.y,
      width: finalBounds.width,
      height: finalBounds.height
    };
    if (smartSnapRef.current) {
      const snapped = calculateDragSnap(panelId, nextRect, layout, bounds);
      nextRect = { ...nextRect, x: snapped.x, y: snapped.y };
    }
    const clamped = clampRectToCanvas(nextRect, bounds.width, bounds.height, minW, minH);
    handlePanelLayoutChange(panelId, { x: clamped.x, y: clamped.y });
  }, [handlePanelLayoutChange, isLayoutSyncLocked]);

  const handlePanelResizeEnd = useCallback((panelId, finalBounds, direction) => {
    if (isLayoutSyncLocked()) return;
    const layout = panelsLayoutRef.current;
    const bounds = canvasSizeGetterRef.current();
    const panel = layout[panelId] || {};
    const changed =
      Math.abs((finalBounds.x) - (Number(panel.x) || 0)) >= 3
      || Math.abs((finalBounds.y) - (Number(panel.y) || 0)) >= 3
      || Math.abs((finalBounds.width) - (Number(panel.width) || 0)) >= 3
      || Math.abs((finalBounds.height) - (Number(panel.height) || 0)) >= 3;
    if (!changed) return;
    const minW = Math.min(panel.minWidth || 160, bounds.width);
    const minH = Math.min(
      panel.isMinimized ? MINIMIZED_PANEL_HEIGHT : (panel.minHeight || 90),
      bounds.height
    );
    let nextRect = {
      x: finalBounds.x,
      y: finalBounds.y,
      width: finalBounds.width,
      height: finalBounds.height
    };
    if (smartSnapRef.current) {
      const snapped = calculateResizeSnap(panelId, nextRect, direction || '', layout, bounds);
      nextRect = {
        x: snapped.x,
        y: snapped.y,
        width: snapped.width,
        height: snapped.height
      };
    }
    const clamped = clampRectToCanvas(nextRect, bounds.width, bounds.height, minW, minH);
    handlePanelLayoutChange(panelId, {
      x: clamped.x,
      y: clamped.y,
      width: clamped.width,
      height: clamped.height
    });
  }, [handlePanelLayoutChange, isLayoutSyncLocked]);

  const handleToggleSmartSnap = useCallback(() => {
    setSmartSnap((prev) => {
      const next = !prev;
      localStorage.setItem('nodeterm_home_smart_snap', String(next));
      return next;
    });
  }, []);

  const handleEqualizeBottomRow = useCallback(() => {
    const w = containerWidth > 100 ? containerWidth : (mainAreaRef.current?.offsetWidth || window.innerWidth);
    const h = containerHeight > 100 ? containerHeight : (mainAreaRef.current?.offsetHeight || window.innerHeight);
    const updated = ensureRequiredHomeTerminal(autoEqualizeBottomRow(panelsLayout, w, h));
    setPanelsLayout(commitAuthoredLayout(updated));
    setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 60);
  }, [containerWidth, containerHeight, panelsLayout, commitAuthoredLayout]);

  const handleApplyBuiltinPreset = useCallback((presetKey) => {
    const w = containerWidth > 100 ? containerWidth : (mainAreaRef.current?.offsetWidth || window.innerWidth);
    const h = containerHeight > 100 ? containerHeight : (mainAreaRef.current?.offsetHeight || window.innerHeight);
    const builtins = getBuiltinPresets(w, h);
    if (builtins[presetKey]?.layout) {
      const layout = ensureRequiredHomeTerminal(
        ensureHomeWidgetLayout(
          clampPanelsToCanvas(builtins[presetKey].layout, w, h),
          w,
          h
        )
      );
      setPanelsLayout(commitAuthoredLayout(layout));
      setTimeout(() => {
        window.dispatchEvent(new Event('resize'));
      }, 60);
    }
  }, [containerWidth, containerHeight, commitAuthoredLayout]);

  const handleSaveCustomPreset = useCallback(() => {
    if (!newPresetName.trim()) return;
    const snapshot = authoredLayoutRef.current || panelsLayout;
    const updated = saveUserPreset(newPresetName, snapshot);
    setUserPresets(updated);
    setNewPresetName('');
  }, [newPresetName, panelsLayout]);

  const handleDeleteCustomPreset = useCallback((presetId) => {
    const updated = deleteUserPreset(presetId);
    setUserPresets(updated);
  }, []);

  const handleApplyCustomPreset = useCallback((preset) => {
    if (!preset?.layout) return;
    const { width: w, height: h } = getCanvasSize();
    const source = resolveLayoutSourceCanvas(preset.layout, w, h);
    const layout = ensureRequiredHomeTerminal(
      scalePanelsToCanvas(preset.layout, source.width, source.height, w, h)
    );
    setPanelsLayout(commitAuthoredLayout(layout));
    setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 60);
  }, [commitAuthoredLayout, getCanvasSize]);

  const handleBringToFront = useCallback((panelId) => {
    setPanelsLayout((prev) => {
      const current = prev[panelId];
      if (!current) return prev;
      const nextZ = allocHomePanelZ();
      const next = { ...prev, [panelId]: { ...current, zIndex: nextZ } };
      const authored = authoredLayoutRef.current;
      if (authored && authored[panelId]) {
        layoutUserEditedRef.current = true;
        isFreshFirstRunLayoutRef.current = false;
        const authoredNext = {
          ...authored,
          [panelId]: { ...authored[panelId], zIndex: nextZ }
        };
        authoredLayoutRef.current = authoredNext;
        savePanelsLayoutDebounced(authoredNext);
      }
      return next;
    });
  }, [savePanelsLayoutDebounced]);

  const handleTogglePanelVisibility = useCallback((panelId, forceState, extraUpdates = null) => {
    if (panelId === 'terminal') {
      setPanelsLayout((prev) => {
        const defaults = computeDefaultPanelsLayout();
        const current = prev.terminal && typeof prev.terminal === 'object'
          ? prev.terminal
          : defaults.terminal;
        const wantsHide = forceState === undefined
          ? current.visible !== false
          : forceState === false;

        const nextPanel = wantsHide
          ? buildMinimizedPanelState(current, 'terminal')
          : buildRestoredPanelState(current, 'terminal');

        const next = ensureRequiredHomeTerminal({ ...prev, terminal: nextPanel });
        const { width: w, height: h } = getCanvasSize();
        const fitted = (w > 100 && h > 100 && !nextPanel.isMinimized)
          ? clampPanelsToCanvas(next, w, h)
          : next;
        const authored = commitAuthoredLayout(fitted);
        if (nextPanel.isMinimized !== current.isMinimized) {
          setTimeout(() => {
            window.dispatchEvent(new Event('resize'));
          }, 50);
        }
        return authored;
      });
      return;
    }

    setPanelsLayout((prev) => {
      const defaults = computeDefaultPanelsLayout();
      const current = prev[panelId] || defaults[panelId];
      if (!current) return prev;
      const isVis = forceState !== undefined ? forceState : !current.visible;

      let updatedPanel = {
        ...current,
        visible: isVis,
        zIndex: isVis ? allocHomePanelZ() : current.zIndex,
        ...(extraUpdates || {})
      };

      // Si se activa el panel y no se habia posicionado manualmente en la sesion actual
      if (isVis && mainAreaRef.current && !extraUpdates) {
        const w = mainAreaRef.current.offsetWidth || 1200;
        const h = mainAreaRef.current.offsetHeight || 800;
        const pad = 16;
        const gap = 12;

        const search = prev.search;
        const terminal = prev.terminal;
        const isSearchRight = search && search.visible !== false && search.x > w * 0.35;
        const isTermLeft = terminal && terminal.visible !== false && terminal.x <= pad + 30;

        const isTargetModule = panelId === 'recents' || panelId === 'favorites' || panelId === 'sysmon';

        if (isSearchRight && isTargetModule) {
          // Si el buscador esta arriba a la derecha, colocar el panel justo debajo del buscador
          const targetX = search.x;
          const targetW = search.width;
          const targetY = search.y + search.height + gap;
          const targetH = Math.max(200, h - targetY - pad);

          updatedPanel = {
            ...updatedPanel,
            x: targetX,
            y: targetY,
            width: targetW,
            height: targetH,
            isMaximized: false
          };
        } else if (isTermLeft && terminal.width < w - pad * 3 && isTargetModule) {
          // Si la terminal ocupa solo una columna izquierda, colocar a la derecha
          const targetX = terminal.x + terminal.width + gap;
          const targetW = Math.max(340, w - targetX - pad);
          const targetY = (search && search.visible !== false && search.y <= pad + 30 && search.x >= targetX - 50)
            ? search.y + search.height + gap
            : pad;
          const targetH = Math.max(200, h - targetY - pad);

          updatedPanel = {
            ...updatedPanel,
            x: targetX,
            y: targetY,
            width: targetW,
            height: targetH,
            isMaximized: false
          };
        }
      }

      const next = ensureRequiredHomeTerminal({
        ...prev,
        [panelId]: updatedPanel
      });
      const canvasW = mainAreaRef.current?.offsetWidth;
      const canvasH = mainAreaRef.current?.offsetHeight;
      const fitted = (canvasW > 0 && canvasH > 0)
        ? clampPanelsToCanvas(next, canvasW, canvasH)
        : next;
      return commitAuthoredLayout(fitted);
    });
  }, [commitAuthoredLayout, getCanvasSize]);

  const handleClosePanel = useCallback((panelId) => {
    if (panelId === 'masterKey' && needsMasterKeySetup && !masterKey) {
      masterKeySetupDismissedRef.current = true;
    }
    if (panelId === 'unlock' && needsUnlock && !masterKey) {
      unlockDismissedRef.current = true;
    }
    handleTogglePanelVisibility(panelId, false);
  }, [handleTogglePanelVisibility, needsMasterKeySetup, needsUnlock, masterKey]);

  // Soft setup: mostrar panel Home de clave maestra (no modal bloqueante)
  useEffect(() => {
    const showSetup = needsMasterKeySetup && !masterKey;
    if (!showSetup) {
      masterKeySetupDismissedRef.current = false;
      if (masterKey && panelsLayoutRef.current?.masterKey?.visible) {
        handleTogglePanelVisibility('masterKey', false);
      }
      return undefined;
    }

    const reveal = () => {
      masterKeySetupDismissedRef.current = false;
      setPanelsLayout((prev) => {
        const cur = prev?.masterKey;
        const w = mainAreaRef.current?.offsetWidth || prev.canvasWidth || 1200;
        const h = mainAreaRef.current?.offsetHeight || prev.canvasHeight || 800;
        const minDesiredH = Math.min(600, Math.max(520, h - 96));
        const needsResize = !cur?.visible
          || Number(cur.width) < 460
          || Number(cur.height) < minDesiredH;
        if (cur?.visible && !needsResize) return prev;
        return commitAuthoredLayout(placeMasterKeySetupPanel(prev, w, h), { userEdit: false });
      });
    };

    if (!masterKeySetupDismissedRef.current) {
      reveal();
    }

    const onFocusSetup = () => reveal();
    window.addEventListener('focus-master-key-setup', onFocusSetup);
    return () => window.removeEventListener('focus-master-key-setup', onFocusSetup);
  }, [needsMasterKeySetup, masterKey, handleTogglePanelVisibility, commitAuthoredLayout]);

  useEffect(() => {
    const showUnlock = needsUnlock && !masterKey;
    if (!showUnlock) {
      unlockDismissedRef.current = false;
      if (masterKey && panelsLayoutRef.current?.unlock?.visible) {
        handleTogglePanelVisibility('unlock', false);
      }
      return undefined;
    }

    const reveal = () => {
      unlockDismissedRef.current = false;
      setPanelsLayout((prev) => {
        const cur = prev?.unlock;
        const z = allocHomePanelZ();
        const needsResize = !cur?.visible
          || Number(cur.width) < 460
          || Number(cur.height) < 600;
        if (cur?.visible && !needsResize) {
          return commitAuthoredLayout({
            ...prev,
            unlock: { ...cur, visible: true, zIndex: z, isMinimized: false }
          }, { userEdit: false });
        }
        const w = mainAreaRef.current?.offsetWidth || prev.canvasWidth || 1200;
        const h = mainAreaRef.current?.offsetHeight || prev.canvasHeight || 800;
        return commitAuthoredLayout(placeUnlockPanel(prev, w, h, z), { userEdit: false });
      });
    };

    if (!unlockDismissedRef.current) {
      reveal();
    }

    const onFocusUnlock = () => reveal();
    window.addEventListener('focus-vault-unlock', onFocusUnlock);
    return () => window.removeEventListener('focus-vault-unlock', onFocusUnlock);
  }, [needsUnlock, masterKey, handleTogglePanelVisibility, commitAuthoredLayout]);

  const handleToggleMaximizePanel = useCallback((panelId) => {
    setPanelsLayout((prev) => {
      const current = prev[panelId];
      if (!current) return prev;

      const { width: w, height: h } = getCanvasSize();

      let nextPanel;
      if (current.isMaximized) {
        const restored = {
          ...current,
          x: current.originalBounds?.x ?? current.x,
          y: current.originalBounds?.y ?? current.y,
          width: current.originalBounds?.width ?? current.width,
          height: current.originalBounds?.height ?? current.height,
          isMaximized: false,
          isMinimized: false,
          originalBounds: null
        };
        nextPanel = clampRectToCanvas(
          restored,
          w,
          h,
          restored.minWidth || 160,
          restored.minHeight || 90
        );
      } else {
        const effectiveHeight = current.isMinimized
          ? (current.preMinimizedHeight || current.height || 280)
          : current.height;
        nextPanel = {
          ...current,
          originalBounds: {
            x: current.x,
            y: current.y,
            width: current.width,
            height: effectiveHeight
          },
          x: 0,
          y: 0,
          width: w,
          height: h,
          isMaximized: true,
          isMinimized: false,
          preMinimizedHeight: undefined,
          zIndex: allocHomePanelZ()
        };
      }

      const next = ensureRequiredHomeTerminal({
        ...prev,
        [panelId]: nextPanel
      });
      const authored = commitAuthoredLayout(next);
      setTimeout(() => {
        window.dispatchEvent(new Event('resize'));
      }, 50);
      return authored;
    });
  }, [getCanvasSize, commitAuthoredLayout]);

  const handleToggleMinimizePanel = useCallback((panelId) => {
    setPanelsLayout((prev) => {
      const current = prev[panelId];
      if (!current) return prev;

      const nextPanel = current.isMinimized
        ? buildRestoredPanelState(current, panelId)
        : buildMinimizedPanelState(current, panelId);

      const next = ensureRequiredHomeTerminal({
        ...prev,
        [panelId]: nextPanel
      });
      const { width: w, height: h } = getCanvasSize();
      const fitted = (w > 100 && h > 100 && !nextPanel.isMinimized)
        ? clampPanelsToCanvas(next, w, h)
        : next;
      const authored = commitAuthoredLayout(fitted);
      setTimeout(() => {
        window.dispatchEvent(new Event('resize'));
      }, 50);
      return authored;
    });
  }, [commitAuthoredLayout, getCanvasSize]);

  const handleResetLayout = useCallback(() => {
    const { width: w, height: h } = getCanvasSize();
    const fresh = ensureRequiredHomeTerminal(
      clampPanelsToCanvas(computeDefaultPanelsLayout(w, h), w, h)
    );
    setPanelsLayout(commitAuthoredLayout(fresh));
    window.dispatchEvent(new Event('resize'));
  }, [getCanvasSize, commitAuthoredLayout]);

  const handleAutoOrganizePanels = useCallback(() => {
    const { width: w, height: h } = getCanvasSize();
    const next = ensureRequiredHomeTerminal(
      clampPanelsToCanvas(computeAutoOrganizeLayout(panelsLayout, w, h), w, h)
    );
    setPanelsLayout(commitAuthoredLayout(next));
    setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 60);
  }, [getCanvasSize, panelsLayout, commitAuthoredLayout]);

  const handleApplySplitPreset = useCallback(() => {
    const { width: w, height: h } = getCanvasSize();
    const colW = Math.max(340, Math.floor((w - 48) / 2));
    const searchH = 124;
    const topY = 16;
    const bottomY = topY + searchH + 12;
    const bottomH = Math.max(220, h - bottomY - 24);

    const next = ensureRequiredHomeTerminal(clampPanelsToCanvas({
      ...panelsLayout,
      search: { ...panelsLayout.search, visible: true, x: Math.max(20, Math.floor((w - 560) / 2)), y: topY, width: 560, height: searchH, isMaximized: false },
      terminal: { ...panelsLayout.terminal, visible: true, x: 16, y: bottomY, width: colW, height: bottomH, zIndex: 12, isMaximized: false, isMinimized: false },
      recents: { ...panelsLayout.recents, visible: true, x: 28 + colW, y: bottomY, width: colW, height: bottomH, zIndex: 11, isMaximized: false }
    }, w, h));
    setPanelsLayout(commitAuthoredLayout(next));
    window.dispatchEvent(new Event('resize'));
  }, [getCanvasSize, panelsLayout, commitAuthoredLayout]);

  const handleApplyTerminalMaxPreset = useCallback(() => {
    const { width: w, height: h } = getCanvasSize();
    const next = ensureRequiredHomeTerminal(clampPanelsToCanvas({
      ...panelsLayout,
      search: { ...panelsLayout.search, visible: true, x: Math.max(20, Math.floor((w - 580) / 2)), y: 12, width: 580, height: 120, zIndex: 20, isMaximized: false },
      terminal: { ...panelsLayout.terminal, visible: true, x: 16, y: 140, width: w - 32, height: h - 156, zIndex: 10, isMaximized: false, isMinimized: false },
      recents: { ...panelsLayout.recents, visible: false },
      favorites: { ...panelsLayout.favorites, visible: false },
      quickbar: { ...panelsLayout.quickbar, visible: false }
    }, w, h));
    setPanelsLayout(commitAuthoredLayout(next));
    window.dispatchEvent(new Event('resize'));
  }, [getCanvasSize, panelsLayout, commitAuthoredLayout]);

  const handleToggleSnapToGrid = useCallback(() => {
    setSnapToGrid((prev) => {
      const next = !prev;
      localStorage.setItem(STORAGE_KEYS.HOME_TAB_SNAP_TO_GRID, String(next));
      return next;
    });
  }, []);

  // Estado para el terminal embebido como vista integrada (por defecto visible)
  const [terminalView, setTerminalView] = useState(true);
  const [embeddedTerminalHeight, setEmbeddedTerminalHeight] = useState(360);

  useEffect(() => {
    persistHomeTabSetting(
      STORAGE_KEYS.HOME_TAB_LOCAL_TERMINAL_TABS_VISIBLE,
      showLocalTerminalTabs.toString()
    );
    try {
      window.dispatchEvent(new CustomEvent('home-tab-local-terminal-tabs-visibility-changed', {
        detail: { visible: showLocalTerminalTabs }
      }));
    } catch {
      // Ignorar errores al despachar el evento
    }
  }, [showLocalTerminalTabs]);

  // Inicializar estado del terminal embebido al montar.
  // TabbedTerminal ya crea una pestaña inicial, así que aquí no debemos añadir otra.
  useEffect(() => {
    if (terminalView && !embeddedTerminalInitialized.current) {
      embeddedTerminalInitialized.current = true;

      setTimeout(() => {
        window.dispatchEvent(new Event('resize'));
      }, 500); // Retraso ligeramente mayor al montar inicialmente para asegurar render DOM
    }
  }, []);

  // Medir el canvas: escalar el layout autorado, sin persistir el resultado derivado
  useEffect(() => {
    const updateSize = () => {
      if (!mainAreaRef.current) return;
      const newH = mainAreaRef.current.offsetHeight;
      const newW = mainAreaRef.current.offsetWidth;
      if (newW < 100 || newH < 100) return;

      const prevW = prevContainerSizeRef.current.width;
      const prevH = prevContainerSizeRef.current.height;
      const hasRealPrev = prevContainerSizeRef.current.measured;

      const curDisplayKey = getCurrentDisplayKey();
      if (lastDisplayKeyRef.current !== curDisplayKey) {
        const prevKey = lastDisplayKeyRef.current;
        lastDisplayKeyRef.current = curDisplayKey;
        if (authoredLayoutRef.current) {
          saveLayoutForDisplay(prevKey, authoredLayoutRef.current);
        }
        const scaled = scaleAuthoredToCanvas(newW, newH);
        if (scaled) {
          beginLayoutSync();
          setPanelsLayout((prev) => preserveShowingPanels(prev, scaled));
        }
        prevContainerSizeRef.current = { width: newW, height: newH, measured: true };
        setContainerHeight(newH);
        setContainerWidth(newW);
        setTimeout(() => {
          window.dispatchEvent(new Event('resize'));
        }, 60);
        return;
      }

      const sizeChanged = !hasRealPrev
        || Math.abs(newW - prevW) > 4
        || Math.abs(newH - prevH) > 4;

      if (sizeChanged) {
        if (!hasRealPrev && isFreshFirstRunLayoutRef.current) {
          isFreshFirstRunLayoutRef.current = false;
          const exactFirstRun = buildFirstRunHomePanelsLayout(newW, newH, {
            showMasterKey: Boolean(panelsLayoutRef.current?.masterKey?.visible)
          });
          authoredLayoutRef.current = exactFirstRun;
          beginLayoutSync();
          setPanelsLayout(exactFirstRun);
          prevContainerSizeRef.current = { width: newW, height: newH, measured: true };
          setContainerHeight(newH);
          setContainerWidth(newW);
          return;
        }
        const authored = authoredLayoutRef.current;
        if (authored && !getLayoutCanvasSize(authored) && !hasRealPrev) {
          authoredLayoutRef.current = attachCanvasSize(authored, newW, newH);
        }
        const scaled = scaleAuthoredToCanvas(newW, newH);
        if (scaled) {
          beginLayoutSync();
          setPanelsLayout((prev) => preserveShowingPanels(prev, scaled));
        }
        prevContainerSizeRef.current = { width: newW, height: newH, measured: true };
        setContainerHeight(newH);
        setContainerWidth(newW);
        setTimeout(() => {
          window.dispatchEvent(new Event('resize'));
        }, 60);
      }
    };

    updateSize();

    const observer = new ResizeObserver(updateSize);
    if (mainAreaRef.current) observer.observe(mainAreaRef.current);

    window.addEventListener('resize', updateSize);
    return () => {
      window.removeEventListener('resize', updateSize);
      observer.disconnect();
    };
  }, [scaleAuthoredToCanvas, beginLayoutSync]);

  // Estado para forzar re-render al cambiar el tema
  const [themeVersion, setThemeVersion] = useState(0);

  // Escuchar cambios en el tema (evento global 'theme-changed')
  useEffect(() => {
    const onThemeChanged = () => {
      setThemeVersion(v => v + 1); // Forzar re-render
    };
    window.addEventListener('theme-changed', onThemeChanged);
    return () => window.removeEventListener('theme-changed', onThemeChanged);
  }, []);

  // Escuchar cambios en el tema de iconos de la Sidebar
  useEffect(() => {
    const handleIconThemeChange = () => {
      // Forzar re-render cuando cambia el tema de iconos
      setIconThemeKey(prev => prev + 1);
    };

    window.addEventListener('storage', handleIconThemeChange);
    window.addEventListener('icon-theme-changed', handleIconThemeChange);

    return () => {
      window.removeEventListener('storage', handleIconThemeChange);
      window.removeEventListener('icon-theme-changed', handleIconThemeChange);
    };
  }, []);

  // Escuchar cambios en la visibilidad del terminal local
  useEffect(() => {
    const handleTerminalVisibilityChange = (e) => {
      // Solo actuar si el cambio es específicamente para la visibilidad del terminal 
      // o si es el evento personalizado. Ignorar eventos de storage genéricos (como cambios de tema)
      if (e && e.type === 'storage') {
        if (e.key !== STORAGE_KEYS.HOME_TAB_LOCAL_TERMINAL_VISIBLE) {
          return;
        }
      }

      try {
        // El terminal integrado es obligatorio; este flag ya no controla un Rnd flotante.
      } catch {
        // ignore
      }
    };

    window.addEventListener('home-tab-local-terminal-visibility-changed', handleTerminalVisibilityChange);
    window.addEventListener('storage', handleTerminalVisibilityChange);

    return () => {
      window.removeEventListener('home-tab-local-terminal-visibility-changed', handleTerminalVisibilityChange);
      window.removeEventListener('storage', handleTerminalVisibilityChange);
    };
  }, []);

  // Determinar el t\u00EDtulo del terminal basado en la terminal por defecto
  useEffect(() => {
    const updateTerminalTitle = () => {
      try {
        const defaultTerminal = localStorage.getItem('nodeterm_default_local_terminal');
        const platform = window.electron?.platform || 'unknown';

        if (defaultTerminal) {
          if (isUnixWslDefault(platform, defaultTerminal)) {
            setTerminalTitle(platform === 'darwin' ? 'Terminal macOS' : 'Terminal Linux');
            return;
          }

          const terminalTitles = {
            'powershell': 'Windows PowerShell',
            'claude': 'Claude Code',
            'opencode': 'OpenCode',
            'wsl': 'WSL',
            'cygwin': 'NodeTerm',
            'linux-terminal': platform === 'darwin' ? 'Terminal macOS' : 'Terminal Linux'
          };

          if (defaultTerminal.startsWith('docker-')) {
            setTerminalTitle(`\uD83D\uDC33 ${defaultTerminal.replace('docker-', '')}`);
          } else if (terminalTitles[defaultTerminal]) {
            setTerminalTitle(terminalTitles[defaultTerminal]);
          } else {
            setTerminalTitle(defaultTerminal);
          }
        } else {
          // Fallback por defecto seg\u00FAn plataforma
          if (platform === 'linux') setTerminalTitle('Terminal Linux');
          else if (platform === 'darwin') setTerminalTitle('Terminal macOS');
          else setTerminalTitle('Windows PowerShell');
        }
      } catch (err) {
        setTerminalTitle('Terminal Local');
      }
    };

    updateTerminalTitle();
    window.addEventListener('storage', updateTerminalTitle);
    return () => window.removeEventListener('storage', updateTerminalTitle);
  }, []);

  // Evita que el panel de opciones quede visible al cambiar de vista/layout.
  useEffect(() => {
    try {
      homeOptionsOverlayRef.current?.hide();
      localThemeOverlayRef.current?.hide();
      frameStyleOverlayRef.current?.hide();
    } catch {
      // Ignorar fallos del overlay al desmontar o en cambios rápidos de vista
    }
  }, [terminalView, homeCardVisible, rightColumnVisible]);

  const RECENTS_LIMIT = 50;

  const loadRecentConnections = React.useCallback(() => {
    try {
      const recents = getRecents(RECENTS_LIMIT);
      setRecentConnections(recents);
    } catch (error) {
      console.error('Error cargando conexiones recientes:', error);
    }
  }, []);

  const loadRecentPasswords = React.useCallback(() => {
    try {
      const passwords = getRecentPasswords(5); // Limitar a 5 passwords recientes
      setRecentPasswords(passwords);
    } catch (error) {
      console.error('Error cargando passwords recientes:', error);
    }
  }, []);

  // Cargar conexiones recientes y passwords recientes + escuchar cambios
  useEffect(() => {
    loadRecentConnections();
    loadRecentPasswords();
    const off1 = onUpdate(() => {
      loadRecentConnections();
      loadRecentPasswords();
    });
    // Respaldo: suscripci\u00F3n directa que se ejecuta en el mismo tick que recordRecent (por si el evento falla en Electron)
    const off2 = subscribeRecents(() => {
      loadRecentConnections();
      loadRecentPasswords();
    });
    return () => {
      off1 && off1();
      off2 && off2();
    };
  }, [loadRecentConnections, loadRecentPasswords]);

  // Refrescar recientes al volver a la pesta\u00F1a Inicio (por si se perdi\u00F3 un evento o se conect\u00F3 desde otro grupo)
  useEffect(() => {
    if (isActiveTab) {
      loadRecentConnections();
      loadRecentPasswords();
    }
  }, [isActiveTab, loadRecentConnections, loadRecentPasswords]);


  // Funciones auxiliares para tipos de passwords
  const getPasswordTypeIcon = (type) => {
    // Si no hay tipo definido, intentar inferirlo del nombre o usar icono por defecto
    if (!type) return 'pi pi-key';

    switch (type.toLowerCase()) {
      case 'web':
      case 'website':
      case 'site':
        return 'pi pi-globe';
      case 'dev':
      case 'development':
      case 'github':
      case 'gitlab':
      case 'bitbucket':
        return 'pi pi-code';
      case 'cloud':
      case 'aws':
      case 'azure':
      case 'gcp':
        return 'pi pi-cloud';
      case 'db':
      case 'database':
      case 'mysql':
      case 'postgresql':
      case 'mongodb':
        return 'pi pi-database';
      case 'email':
      case 'gmail':
      case 'outlook':
        return 'pi pi-envelope';
      case 'social':
      case 'facebook':
      case 'twitter':
      case 'instagram':
        return 'pi pi-users';
      case 'server':
      case 'ssh':
        return 'pi pi-server';
      case 'admin':
      case 'administrator':
        return 'pi pi-shield';
      default:
        return 'pi pi-key';
    }
  };

  const getPasswordTypeColor = (type) => {
    // Si no hay tipo definido, usar color por defecto
    if (!type) return '#9E9E9E';

    switch (type.toLowerCase()) {
      case 'web':
      case 'website':
      case 'site':
        return '#4fc3f7';
      case 'dev':
      case 'development':
      case 'github':
      case 'gitlab':
      case 'bitbucket':
        return '#66bb6a';
      case 'cloud':
      case 'aws':
      case 'azure':
      case 'gcp':
        return '#ff7043';
      case 'db':
      case 'database':
      case 'mysql':
      case 'postgresql':
      case 'mongodb':
        return '#ab47bc';
      case 'email':
      case 'gmail':
      case 'outlook':
        return '#ff9800';
      case 'social':
      case 'facebook':
      case 'twitter':
      case 'instagram':
        return '#e91e63';
      case 'server':
      case 'ssh':
        return '#607d8b';
      case 'admin':
      case 'administrator':
        return '#795548';
      default:
        return '#9E9E9E';
    }
  };

  const copyToClipboard = async (text, fieldName) => {
    try {
      await clipboardWriteText(text);

      // Mostrar notificaci\u00F3n si est\u00E1 disponible
      if (window.toast?.current?.show) {
        window.toast.current.show({
          severity: 'success',
          summary: 'Copiado',
          detail: `${fieldName} copiado al portapapeles`,
          life: 1500
        });
      }
    } catch (err) {
      console.error('Error copiando al portapapeles:', err);
    }
  };

  const openPasswordTab = (passwordData) => {
    try {
      // Crear el evento para abrir la pesta\u00F1a de password
      const event = new CustomEvent('open-password-tab', {
        detail: {
          key: passwordData.id,
          label: passwordData.name,
          data: {
            username: passwordData.username,
            password: passwordData.password,
            url: passwordData.url,
            group: passwordData.group,
            notes: passwordData.notes,
            type: passwordData.type,
            icon: passwordData.icon
          }
        }
      });

      // Dispatch del evento
      window.dispatchEvent(event);
    } catch (err) {
      console.error('Error abriendo pesta\u00F1a de password:', err);
    }
  };

  // Helper para obtener un fondo con contraste basado en el brillo (ideal para temas planos como Nord)
  const getContrastBg = (color, opacity = 0.8) => {
    if (!color) return `rgba(255,255,255,${opacity * 0.1})`;

    // Si es un gradiente, intentar extraer el primer color o devolver un fallback
    if (color.includes('gradient')) {
      const match = color.match(/#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3}/);
      if (match) color = match[0];
      else return `rgba(255,255,255,0.1)`;
    }

    let r, g, b;
    if (color.startsWith('#')) {
      const hex = color.replace('#', '');
      if (hex.length === 3) {
        r = parseInt(hex[0] + hex[0], 16);
        g = parseInt(hex[1] + hex[1], 16);
        b = parseInt(hex[2] + hex[2], 16);
      } else {
        r = parseInt(hex.substring(0, 2), 16) || 0;
        g = parseInt(hex.substring(2, 4), 16) || 0;
        b = parseInt(hex.substring(4, 6), 16) || 0;
      }
    } else if (color.startsWith('rgba') || color.startsWith('rgb')) {
      const parts = color.match(/\d+/g);
      if (!parts || parts.length < 3) return adjustOpacity(color, opacity);
      r = parseInt(parts[0]);
      g = parseInt(parts[1]);
      b = parseInt(parts[2]);
    } else {
      // Intentar una aproximaci\u00F3n para colores con nombre o desconocidos
      return adjustOpacity(color, opacity);
    }

    // Calcular brillo (YIQ)
    const brightness = (r * 299 + g * 587 + b * 114) / 1000;

    // Si es oscuro, aclarar significativamente. Si es claro, oscurecer.
    if (brightness < 128) {
      // Modo oscuro: aclarar para resaltar
      return `rgba(${Math.min(r + 40, 255)}, ${Math.min(g + 40, 255)}, ${Math.min(b + 55, 255)}, ${opacity})`;
    } else {
      // Modo claro: oscurecer para resaltar
      return `rgba(${Math.max(r - 30, 0)}, ${Math.max(g - 30, 0)}, ${Math.max(b - 40, 0)}, ${opacity})`;
    }
  };

  // Obtener el color de fondo del tema actual
  const currentTheme = React.useMemo(() => {
    return themeManager.getCurrentTheme() || uiThemes['Light'];
  }, [themeVersion]);

  const dashboardBg = React.useMemo(() => {
    return currentTheme.colors?.sidebarBackground || currentTheme.colors?.contentBackground || '#fafafa';
  }, [currentTheme]);

  const { activeUrl: wallpaperUrl, state: wallpaperState } = useHomeWallpaper({ loadThumbs: false });
  const wallpaperDimOverlay = React.useMemo(() => {
    if (!wallpaperUrl) return null;
    return adjustOpacity(dashboardBg, (wallpaperState.dim || 0) / 100);
  }, [wallpaperUrl, wallpaperState.dim, dashboardBg]);

  // Colores del tema para elementos de la lista
  const themeColors = React.useMemo(() => {
    // Special handling for Nord theme to ensure visible hover effects
    const isNordTheme = currentTheme.name === 'Nord';

    return {
      textPrimary: currentTheme.colors?.sidebarText || currentTheme.colors?.tabText || '#ffffff',
      textSecondary: currentTheme.colors?.sidebarText || '#9E9E9E',
      borderColor: currentTheme.colors?.sidebarBorder || currentTheme.colors?.contentBorder || 'rgba(255,255,255,0.1)',
      hoverBackground: isNordTheme ? '#4c566a' : (currentTheme.colors?.sidebarHover || 'rgba(255,255,255,0.1)'),
      itemBackground: currentTheme.colors?.tabBackground || 'rgba(255,255,255,0.05)',
      cardBorder: currentTheme.colors?.dialogBorder || currentTheme.colors?.contentBorder || 'rgba(255,255,255,0.1)',
      cardBackground: currentTheme.colors?.dialogBackground || 'rgba(16, 20, 28, 0.6)',
      sidebarBackground: currentTheme.colors?.sidebarBackground && currentTheme.colors.sidebarBackground !== 'transparent'
        ? currentTheme.colors.sidebarBackground
        : (currentTheme.colors?.contentBackground || '#1e1e1e'),
      primaryColor: currentTheme.colors?.buttonPrimary || currentTheme.colors?.primaryColor || '#2196f3',
      // Colores espec\u00EDficos para el buscador para asegurar que resalte en todos los temas
      searchBackground: getContrastBg(currentTheme.colors?.contentBackground || '#1e1e1e', 0.85),
      searchBorder: adjustOpacity(currentTheme.colors?.primaryColor || '#2196f3', 0.5),
      searchFocusBorder: currentTheme.colors?.primaryColor || '#2196f3',
      heroGradientColor: (() => {
        const bg = currentTheme.colors?.contentBackground || '#1e1e1e';
        let r = 30, g = 30, b = 30;
        if (bg.startsWith('#')) {
          const hex = bg.replace('#', '');
          r = parseInt(hex.substring(0, 2), 16) || 0;
          g = parseInt(hex.substring(2, 4), 16) || 0;
          b = parseInt(hex.substring(4, 6), 16) || 0;
        }
        const brightness = (r * 299 + g * 587 + b * 114) / 1000;
        return brightness < 128
          ? adjustOpacity(currentTheme.colors?.primaryColor || '#2196f3', 0.15)
          : adjustOpacity(currentTheme.colors?.primaryColor || '#2196f3', 0.1);
      })()
    };
  }, [currentTheme]);

  const localTerminalBg = React.useMemo(() => homePanelSurface([
    themes[localLinuxTerminalTheme]?.theme?.background,
    themes[localPowerShellTheme]?.theme?.background,
    '#222'
  ], terminalOpacity), [localLinuxTerminalTheme, localPowerShellTheme, terminalOpacity]);

  const homeBackdropFilterValue = React.useMemo(
    () => homeBackdropFilter(homeBackdropBlur),
    [homeBackdropBlur, liteEffectsOn]
  );
  const homeBackdropFilterGlass = React.useMemo(
    () => homeBackdropFilter(homeBackdropBlur, 180),
    [homeBackdropBlur, liteEffectsOn]
  );

  const localTerminalTheme = React.useMemo(() => {
    const t = themes[localLinuxTerminalTheme]?.theme || themes[localPowerShellTheme]?.theme || {};
    return {
      background: t.background || '#0d1117',
      foreground: t.foreground || '#c9d1d9',
      green: t.green || t.brightGreen || '#3fb950',
      cyan: t.cyan || t.brightCyan || '#58a6ff',
      brightBlack: t.brightBlack || '#6e7681',
      selectionBackground: t.selectionBackground || 'rgba(255,255,255,0.08)',
    };
  }, [localLinuxTerminalTheme, localPowerShellTheme]);

  const handleConnectToHistory = (connection, options) => {
    if (connection?.type === 'sidebar-folder') {
      window.dispatchEvent(new CustomEvent('open-sidebar-folder-favorite', {
        detail: {
          id: connection.id,
          source: connection.source,
          nodeKey: connection.nodeKey
        }
      }));
      return;
    }
    if (connection && (connection.id || connection.connectionId) && !connection.host && !['group', 'password', 'secret', 'sidebar-folder'].includes(connection.type)) {
      const wanted = String(connection.connectionId || connection.id);
      const resolved = (getFavorites() || []).find((fav) => String(fav.id || fav.key) === wanted);
      if (resolved) connection = resolved;
    }
    if (options?.embedInHome && connection && typeof connection === 'object') {
      connection = { ...connection, embedInHome: true };
    }
    // console.log('Conectando a:', connection);
    if (connection.type === 'group') {
      // Manejar grupos - cargar todas las sesiones del grupo
      handleLoadGroup(connection);
    } else if (connection.type === 'rdp-guacamole' || connection.type === 'rdp') {
      // Manejar conexiones RDP-Guacamole y RDP
      handleCreateRdpConnection(connection);
    } else if (connection.type === 'vnc-guacamole' || connection.type === 'vnc') {
      // Manejar conexiones VNC-Guacamole y VNC
      handleCreateVncConnection(connection);
    } else if (connection.type === 'ssh-tunnel') {
      // Manejar t\u00FAneles SSH
      if (onOpenSSHTunnel) {
        onOpenSSHTunnel(connection);
      }
    } else if (['password', 'secret', 'crypto_wallet', 'api_key', 'secure_note'].includes(connection.type)) {
      // Manejar secretos (passwords)
      openPasswordTab(connection);
      try {
        recordRecentPassword(connection);
      } catch (err) {
        console.error('Error actualizando reciente de password:', err);
      }
    } else if (['document', 'quick-note'].includes(connection.type)) {
      window.dispatchEvent(new CustomEvent('open-document-tab', {
        detail: {
          key: connection.key || connection.id,
          label: connection.label || connection.name,
          data: connection
        }
      }));
    } else if (onCreateSSHConnection) {
      // Manejar conexiones SSH tradicionales
      onCreateSSHConnection(connection);
    }
  };

  const handleLoadGroup = (groupConnection) => {
    if (onLoadGroup) {
      onLoadGroup(groupConnection);
    }
  };

  const handleCreateRdpConnection = (connectionData) => {
    if (onCreateRdpConnection) {
      onCreateRdpConnection(connectionData);
    }
  };

  const handleCreateVncConnection = (connectionData) => {
    if (onCreateVncConnection) {
      onCreateVncConnection(connectionData);
    }
  };

  // Funciones para controlar el estado del terminal
  const handleMinimizeTerminal = React.useCallback(() => {
    setTerminalState(prevState => {
      return prevState === 'minimized' ? 'normal' : 'minimized';
    });
  }, []);

  const handleMaximizeTerminal = React.useCallback(() => {
    setTerminalState(prevState => {
      return prevState === 'maximized' ? 'normal' : 'maximized';
    });
  }, []);


  const handleCloseTerminal = () => {
    handleToggleMinimizePanel('terminal');
  };

  const handleToggleTerminalVisibility = () => {
    handleToggleMinimizePanel('terminal');
  };

  // Funci\u00F3n para toggle de la status bar
  const handleToggleStatusBar = () => {
    setStatusBarVisible(prev => {
      const newValue = !prev;
      // Guardar preferencia en localStorage
      try {
        persistHomeTabSetting(STORAGE_KEYS.HOME_TAB_STATUS_BAR_VISIBLE, newValue.toString());
      } catch (e) {
        console.error('Error guardando preferencia de status bar:', e);
      }
      window.dispatchEvent(new CustomEvent('statusbar-visibility-changed', {
        detail: { visible: newValue }
      }));
      return newValue;
    });
  };

  const handleToggleHomeCardVisibility = () => {
    setHomeCardVisible(prev => {
      const next = !prev;
      persistHomeTabSetting(STORAGE_KEYS.HOME_TAB_CARD_VISIBLE, next.toString());
      return next;
    });
  };



  // Escuchar cambios de storage para statusBarVisible desde SettingsDialog
  useEffect(() => {
    const handleStorageChange = (e) => {
      if (e.key === STORAGE_KEYS.HOME_TAB_STATUS_BAR_VISIBLE) {
        const newValue = e.newValue === 'true';
        setStatusBarVisible(newValue);
      }
    };
    const handleCustomEvent = (e) => {
      if (e.detail && typeof e.detail.visible === 'boolean') {
        setStatusBarVisible(e.detail.visible);
      }
    };
    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('statusbar-visibility-changed', handleCustomEvent);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('statusbar-visibility-changed', handleCustomEvent);
    };
  }, []);

  // Escuchar evento para a\u00F1adir terminal al TabbedTerminal desde la columna derecha
  useEffect(() => {
    const handleAddTerminal = (e) => {
      const { terminalType, distroInfo } = e?.detail || {};
      if (!terminalType) return;
      // Abrir siempre en el terminal integrado del HomeTab
      setTerminalView(true);
      try {
        persistHomeTabSetting(STORAGE_KEYS.HOME_TAB_LOCAL_TERMINAL_VISIBLE, 'true');
      } catch (err) {
        // Ignorar errores de persistencia
      }
      setTimeout(() => {
        try {
          if (showLocalTerminalTabs && embeddedTabbedTerminalRef.current?.addTerminalTab) {
            embeddedTabbedTerminalRef.current.addTerminalTab(terminalType, distroInfo);
          } else if (embeddedTabbedTerminalRef.current?.replaceActiveTabWithTerminal) {
            embeddedTabbedTerminalRef.current.replaceActiveTabWithTerminal(terminalType, distroInfo);
          }
        } catch (err) {
          console.warn('[HomeTab] addTerminalTab:', err);
        }
      }, 120);
    };
    window.addEventListener('home-tab-add-terminal', handleAddTerminal);
    return () => window.removeEventListener('home-tab-add-terminal', handleAddTerminal);
  }, [showLocalTerminalTabs]);

  // Callback para toggling del terminal embebido (llamado por ConnectionHistory via prop)
  const handleTerminalToggle = React.useCallback((show, terminalType, addNewTab = false) => {
    if (show) {
      setTerminalView(true);
      try {
        persistHomeTabSetting(STORAGE_KEYS.HOME_TAB_LOCAL_TERMINAL_VISIBLE, 'true');
      } catch (e) { }

      if (addNewTab && embeddedTabbedTerminalRef.current?.addTerminalTab) {
        embeddedTabbedTerminalRef.current.addTerminalTab(terminalType);
      } else if (!embeddedTerminalInitialized.current && terminalType) {
        embeddedTerminalInitialized.current = true;
        // Evitar duplicar la pestaña inicial; solo forzar resize tras mostrar la vista.
        setTimeout(() => {
          window.dispatchEvent(new Event('resize'));
        }, 150); // Dar algo m??s de tiempo para que se monte correctamente en el viewport antes de crear xterm
      } else {
        setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
      }
    } else {
      setTerminalView(false);
    }
  }, []);

  const handleToggleLocalTerminalMaximized = React.useCallback(() => {
    setLocalTerminalMaximized(prev => {
      const newVal = !prev;
      try {
        persistHomeTabSetting(STORAGE_KEYS.HOME_TAB_LOCAL_TERMINAL_MAXIMIZED, newVal ? 'true' : 'false');
      } catch (e) {}
      
      // Dispatch resize event to force xterm.js to fit
      setTimeout(() => {
        window.dispatchEvent(new Event('resize'));
      }, 100);
      
      return newVal;
    });
  }, []);

  // Panel superior: Nuevo layout con 3 columnas (basado en redesigned pero con ConnectionHistory)
  const topPanel = (
    <>
      {/* Estilos para la animaci\u00F3n del spinner */}
      <style>
        {`
          @keyframes spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
          }
          
          /* GNOME Style */
          .gnome-dot {
            width: 24px;
            height: 24px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            background: rgba(255,255,255,0.1);
            color: #fff;
            font-size: 10px;
            cursor: pointer;
            transition: background 0.2s;
          }
          .gnome-dot:hover { background: #e81123; }
          .gnome-controls { display: flex; align-items: center; }

          /* KDE Style */
          .kde-controls { display: flex; align-items: center; gap: 4px; }
          .kde-dot {
            width: 24px;
            height: 24px;
            display: flex;
            align-items: center;
            justify-content: center;
            color: ${themeColors?.textPrimary || '#fff'};
            cursor: pointer;
            border-radius: 4px;
            transition: background-color 0.2s, color 0.2s;
          }
          .kde-dot:hover { background: rgba(255,255,255,0.1); }
          .kde-dot.close:hover { background: #e81123; color: #fff !important; }

          /* Custom Thin Icons */
          .custom-icon {
            width: 10px;
            height: 10px;
            position: relative;
            display: flex;
            align-items: center;
            justify-content: center;
            opacity: 0.8;
          }
          .kde-dot:hover .custom-icon, .win-dot:hover .custom-icon { opacity: 1; }
          .icon-min::after {
            content: '';
            width: 10px;
            height: 1px;
            background: currentColor;
          }
          .icon-max::after {
            content: '';
            width: 8px;
            height: 8px;
            border: 1px solid currentColor;
          }
          .icon-restore::before,
          .icon-restore::after {
            content: '';
            position: absolute;
            width: 6px;
            height: 6px;
            border: 1px solid currentColor;
            box-sizing: border-box;
          }
          .icon-restore::before {
            top: 0;
            right: 0;
          }
          .icon-restore::after {
            bottom: 0;
            left: 0;
            background: var(--ui-chrome-header-bg, var(--ui-sidebar-bg, #1a1b26));
          }
          .icon-close::before, .icon-close::after {
            content: '';
            position: absolute;
            width: 11px;
            height: 1px;
            background: currentColor;
          }
          .icon-close::before { transform: rotate(45deg); }
          .icon-close::after { transform: rotate(-45deg); }

          /* Windows Style */
          .windows-controls { display: flex; align-items: center; }
          .win-dot {
            width: 32px;
            height: 24px;
            display: flex;
            align-items: center;
            justify-content: center;
            color: ${themeColors?.textPrimary || '#fff'};
            cursor: pointer;
            transition: background-color 0.15s, color 0.15s;
          }
          .win-dot:hover { background: rgba(255,255,255,0.1); }
          .win-dot.close:hover { background: #e81123; color: #fff !important; }

          /* Futuristic Style */
          .bottom-terminal-frame.futuristic {
            border: 1px solid #00f2ff !important;
            box-shadow: 0 0 20px rgba(0, 242, 255, 0.4) !important;
            clip-path: polygon(0 0, 98% 0, 100% 8%, 100% 100%, 8% 100%, 0 92%);
            background: rgba(10, 15, 25, 0.95) !important;
            padding: 1px;
          }
          .futuristic-controls { display: flex; gap: 10px; }
          .cyber-dot {
            width: 22px; height: 22px;
            border: 1px solid #00f2ff;
            display: flex; align-items: center; justify-content: center;
            font-size: 10px; color: #00f2ff; cursor: pointer;
            text-shadow: 0 0 5px #00f2ff;
            transform: skew(-15deg);
            transition: background-color 0.2s, color 0.2s, box-shadow 0.2s;
          }
          .cyber-dot:hover { background: #00f2ff; color: #000; box-shadow: 0 0 10px #00f2ff; }

          /* Modern Glass Style */
          .bottom-terminal-frame.modern {
            border: 1px solid rgba(255,255,255,0.2) !important;
            backdrop-filter: ${homeBackdropFilterGlass} !important;
            -webkit-backdrop-filter: ${homeBackdropFilterGlass} !important;
            background: rgba(255, 255, 255, 0.08) !important;
            border-radius: 20px !important;
            overflow: hidden;
          }
          .modern-controls { display: flex; gap: 8px; }
          .glass-dot {
            width: 30px; height: 30px;
            border-radius: 10px;
            display: flex; align-items: center; justify-content: center;
            background: rgba(255,255,255,0.08);
            border: 1px solid rgba(255,255,255,0.1);
            color: #fff; cursor: pointer;
            transition: background-color 0.3s cubic-bezier(0.4, 0, 0.2, 1), transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
          }
          .glass-dot:hover { background: rgba(255,255,255,0.2); transform: translateY(-1px); }

          /* Retro CRT Style */
          .bottom-terminal-frame.retro {
            border: 12px solid #333 !important;
            border-radius: 24px !important;
            box-shadow: inset 0 0 30px rgba(0,0,0,0.9), 0 10px 40px rgba(0,0,0,0.6) !important;
            background: #000 !important;
          }
          .retro-controls { display: flex; gap: 10px; }
          .retro-switch {
            width: 28px; height: 14px;
            background: #444; border: 2px solid #555;
            position: relative; cursor: pointer;
          }
          .retro-switch::after {
            content: ''; position: absolute; left: 2px; top: 2px;
            width: 10px; height: 6px; background: #666;
          }
          .retro-switch.on::after { left: auto; right: 2px; background: #0f0; box-shadow: 0 0 5px #0f0; }

          /* Removed WhiteSur as requested */

          /* Orchis Style */
          .bottom-terminal-frame.orchis {
            border-radius: 24px !important;
            border: 1px solid rgba(255,255,255,0.1) !important;
          }
          .orchis-controls { display: flex; gap: 6px; }
          .orchis-dot {
            width: 24px; height: 24px; border-radius: 50%;
            display: flex; align-items: center; justify-content: center;
            background: rgba(255,255,255,0.05); color: #fff;
            font-size: 10px; cursor: pointer; transition: background-color 0.2s;
          }
          .orchis-dot:hover { background: rgba(255,255,255,0.1); }

          /* Fluent Style */
          .bottom-terminal-frame.fluent {
            border-radius: 8px !important;
            backdrop-filter: ${homeBackdropFilterValue} !important;
            -webkit-backdrop-filter: ${homeBackdropFilterValue} !important;
            border: 1px solid rgba(255,255,255,0.1) !important;
          }
          .fluent-controls { display: flex; }
          .fluent-dot {
            width: 36px; height: 32px;
            display: flex; align-items: center; justify-content: center;
            color: #fff; font-size: 10px; cursor: pointer;
            transition: background 0.1s;
          }
          .fluent-dot:hover { background: rgba(255,255,255,0.1); }

          /* Matcha Style */
          .bottom-terminal-frame.matcha {
            border-top: 3px solid #2eb398 !important;
            border-radius: 4px !important;
          }
          .matcha-controls { display: flex; gap: 4px; }
          .matcha-dot {
            width: 26px; height: 26px;
            display: flex; align-items: center; justify-content: center;
            color: #aaa; cursor: pointer;
          }
          .matcha-dot:hover { color: #fff; background: rgba(255,255,255,0.1); }

          /* Force Opacity for all frame styles */
          .bottom-terminal-frame,
          .bottom-terminal-frame.macos, .bottom-terminal-frame.gnome,
          .bottom-terminal-frame.kde, .bottom-terminal-frame.windows,
          .bottom-terminal-frame.matcha, .bottom-terminal-frame.futuristic,
          .bottom-terminal-frame.modern, .bottom-terminal-frame.retro {
            background-color: ${localTerminalBg} !important;
            background: ${localTerminalBg} !important;
          }
          /* Premium Switch Styles */
          .premium-switch {
            position: relative;
            display: inline-block;
            width: 40px;
            height: 20px;
            flex-shrink: 0;
          }
          .premium-switch input {
            opacity: 0;
            width: 0;
            height: 0;
          }
          .premium-slider {
            position: absolute;
            cursor: pointer;
            top: 0; left: 0; right: 0; bottom: 0;
            background-color: rgba(120, 120, 120, 0.2);
            transition: .3s cubic-bezier(0.4, 0, 0.2, 1);
            border-radius: 20px;
            border: 1px solid rgba(255, 255, 255, 0.05);
          }
          .premium-slider:before {
            position: absolute;
            content: "";
            height: 14px;
            width: 14px;
            left: 2px;
            bottom: 2px;
            background-color: #fff;
            transition: .3s cubic-bezier(0.4, 0, 0.2, 1);
            border-radius: 50%;
            box-shadow: 0 2px 4px rgba(0,0,0,0.2);
          }
          input:checked + .premium-slider {
            background-color: ${themeColors.primaryColor || '#2196f3'};
          }
          input:checked + .premium-slider:before {
            transform: translateX(20px);
          }
          
          .menu-item-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            padding: 8px 12px;
            margin: 0 -8px;
            border-radius: 12px;
            transition: background-color 0.2s ease, transform 0.2s ease;
            cursor: pointer;
          }
          .menu-item-row:hover {
            background: rgba(255, 255, 255, 0.05);
          }
          .menu-item-row:active {
            transform: scale(0.98);
          }

          .theme-picker-overlay .p-overlaypanel-content {
            padding: 0;
          }
          .theme-picker-overlay *::-webkit-scrollbar {
            width: 8px;
          }
          .theme-picker-overlay *::-webkit-scrollbar-track {
            background: transparent;
          }
          .theme-picker-overlay *::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.15);
            border-radius: 4px;
            border: 2px solid transparent;
            background-clip: padding-box;
          }
          .theme-picker-overlay *::-webkit-scrollbar-thumb:hover {
            background: rgba(255, 255, 255, 0.3);
            border: 2px solid transparent;
            background-clip: padding-box;
          }
          /* Glassmorphism for OverlayPanel */
          .premium-overlay {
            backdrop-filter: ${homeBackdropFilterGlass} !important;
            -webkit-backdrop-filter: ${homeBackdropFilterGlass} !important;
            background: ${themeColors.cardBackground ? (themeColors.cardBackground.replace(')', ', 0.85)')) : 'rgba(30, 30, 30, 0.85)'} !important;
            border: 1px solid rgba(255, 255, 255, 0.1) !important;
            box-shadow: 0 15px 50px rgba(0,0,0,0.5) !important;
            border-radius: 18px !important;
            overflow: hidden !important;
          }
          .p-overlaypanel-content {
            padding: 0 !important;
          }

          /* Durante drag de splits/paneles: sin blur (más FPS en cualquier SO) */
          body.nodeterm-ui-dragging .bottom-terminal-frame.modern,
          body.nodeterm-ui-dragging .bottom-terminal-frame.fluent,
          body.nodeterm-ui-dragging .premium-overlay {
            backdrop-filter: none !important;
            -webkit-backdrop-filter: none !important;
          }
        `}
      </style>
      <div style={{
        height: '100%',
        overflow: 'hidden',
        background: wallpaperUrl ? 'transparent' : dashboardBg,
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        opacity: terminalState === 'maximized' ? 0 : 1,
        visibility: terminalState === 'maximized' ? 'hidden' : 'visible',
        transition: 'opacity 0.1s ease, visibility 0.1s ease',
        '--home-backdrop-filter': homeBackdropFilterValue,
        '--home-backdrop-filter-glass': homeBackdropFilterGlass
      }}>
        <HomeOptionsOverlay
          overlayRef={homeOptionsOverlayRef}
          themeColors={themeColors}
          themes={themes}
          localLinuxTerminalTheme={localLinuxTerminalTheme}
          terminalFrameStyleLabel={getTerminalFrameStyleLabel(terminalFrameStyle)}
          terminalOpacity={terminalOpacity}
          onTerminalOpacityChange={setTerminalOpacity}
          homeBackdropBlur={homeBackdropBlur}
          onHomeBackdropBlurChange={(value) => setHomeBackdropBlur(clampHomeBackdropBlur(value))}
          showLocalTerminalTabs={showLocalTerminalTabs}
          onToggleLocalTabs={() => setShowLocalTerminalTabs(prev => !prev)}
          statusBarVisible={statusBarVisible}
          onToggleStatusBar={handleToggleStatusBar}
          hideNonTerminalHeaders={hideNonTerminalHeaders}
          onToggleHideNonTerminalHeaders={() => setHideNonTerminalHeaders(prev => !prev)}
          onOpenLocalTheme={(e) => {
            e.stopPropagation();
            localThemeOverlayRef.current?.toggle(e);
          }}
          onOpenFrameStyle={(e) => {
            e.stopPropagation();
            frameStyleOverlayRef.current?.toggle(e);
          }}
          panelsLayout={panelsLayout}
          onTogglePanel={handleTogglePanelVisibility}
          onToggleMinimizePanel={handleToggleMinimizePanel}
          smartSnap={smartSnap}
          onToggleSmartSnap={handleToggleSmartSnap}
          onEqualizeBottomRow={handleEqualizeBottomRow}
          onAutoOrganizePanels={handleAutoOrganizePanels}
          onApplyBuiltinPreset={handleApplyBuiltinPreset}
          onApplySplitPreset={handleApplySplitPreset}
          onApplyTerminalMaxPreset={handleApplyTerminalMaxPreset}
          newPresetName={newPresetName}
          onNewPresetNameChange={setNewPresetName}
          onSaveCustomPreset={handleSaveCustomPreset}
          userPresets={userPresets}
          onApplyCustomPreset={handleApplyCustomPreset}
          onDeleteCustomPreset={handleDeleteCustomPreset}
          onResetLayout={handleResetLayout}
          titleBarCollapsed={titleBarCollapsed}
          tabBarCollapsed={tabBarCollapsed}
          isMinimalMode={isMinimalMode}
        />
        <OverlayPanel
          ref={localThemeOverlayRef}
          className="premium-overlay"
          style={{ width: '290px' }}
          appendTo={document.body}
        >
          <div style={{ maxHeight: '220px', overflowY: 'auto', padding: '8px' }}>
            {Object.keys(themes).map((themeKey) => {
              const preview = themes[themeKey]?.theme || {};
              const isSelected = themeKey === localLinuxTerminalTheme;
              return (
                <div
                  key={themeKey}
                  onClick={() => {
                    setLocalLinuxTerminalTheme?.(themeKey);
                    localThemeOverlayRef.current?.hide();
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '8px 9px',
                    cursor: 'pointer',
                    borderRadius: '8px',
                    marginBottom: '2px',
                    transition: 'background 0.2s ease, border-color 0.2s ease',
                    background: isSelected
                      ? `linear-gradient(90deg, ${(preview.background || '#111')}cc 0%, rgba(255,255,255,0.08) 100%)`
                      : 'transparent',
                    border: isSelected
                      ? `1px solid ${preview.cursor || preview.foreground || themeColors.primaryColor || '#2196f3'}66`
                      : '1px solid transparent'
                  }}
                >
                  <div
                    style={{
                      width: '18px',
                      height: '18px',
                      borderRadius: '5px',
                      background: `linear-gradient(135deg, ${preview.background || '#111'} 0%, ${preview.background || '#111'} 50%, ${preview.cursor || preview.green || preview.blue || preview.foreground || '#fff'} 100%)`,
                      border: `1px solid ${preview.cursor || preview.foreground || 'rgba(255,255,255,0.2)'}`,
                      boxShadow: '0 1px 4px rgba(0,0,0,0.35)'
                    }}
                  />
                  <span
                    style={{
                      color: themeColors.textPrimary || '#fff',
                      fontSize: '0.82rem',
                      fontWeight: isSelected ? 600 : 500,
                      flex: 1,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis'
                    }}
                  >
                    {themeKey}
                  </span>
                  {isSelected && (
                    <i
                      className="pi pi-check"
                      style={{
                        fontSize: '0.68rem',
                        color: preview.cursor || preview.foreground || themeColors.primaryColor || '#2196f3',
                        opacity: 0.95
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </OverlayPanel>
        <OverlayPanel
          ref={frameStyleOverlayRef}
          className="premium-overlay theme-picker-overlay"
          style={{ background: themeColors.cardBackground || '#1e1e1e', width: '240px' }}
          appendTo={document.body}
        >
          <div style={{ padding: '8px', maxHeight: 'min(70vh, 420px)', overflowY: 'auto', color: themeColors.textPrimary || '#fff' }}>
            <h4 style={{ margin: '0 0 10px 8px', color: themeColors.textPrimary || '#fff', fontSize: '0.9rem' }}>{tPalette('frameStyles.title')}</h4>
            {getLocalizedTerminalFrameStyleOptions().map((style) => (
              <TerminalFrameStyleOption
                key={style.id}
                style={style}
                selected={terminalFrameStyle === style.id}
                as="div"
                onSelect={(id) => {
                  persistHomeTabFrameStyle(id);
                  frameStyleOverlayRef.current?.hide();
                }}
              />
            ))}
          </div>
        </OverlayPanel>
        <div className="home-page-scroll" style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column', height: '100%' }}>
          {/* Layout principal: área central + columna derecha */}
          <div style={{
            display: 'flex',
            flexDirection: 'row',
            flex: 1,
            minHeight: 0,
            overflow: 'hidden',
            height: '100%'
          }}>
            {/* Áreas central */}
            <div ref={mainAreaRef} style={{ flex: 1, minWidth: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', height: '100%', position: 'relative' }}>
              <ConnectionHistory
                  onConnectToHistory={handleConnectToHistory}
                  recentConnections={recentConnections}
                  activeIds={activeIds}
                  onEdit={(conn) => {
                    if (conn?.type === 'sidebar-folder') {
                      handleConnectToHistory(conn);
                      return;
                    }
                    onEditConnection?.(conn);
                  }}
                  themeColors={themeColors}
                  sidebarNodes={sidebarNodes}
                  masterKey={masterKey}
                  secureStorage={secureStorage}
                  needsMasterKeySetup={needsMasterKeySetup}
                  onMasterKeySetupSuccess={onMasterKeySetupSuccess}
                  needsUnlock={needsUnlock}
                  onVaultUnlockSuccess={onVaultUnlockSuccess}
                  unlockHint={unlockHint}
                  isActiveTab={isActiveTab}
                  terminalView={terminalView}
                  onTerminalToggle={handleTerminalToggle}
                  terminalTheme={themes[localLinuxTerminalTheme]?.theme || themes['Nord']?.theme || {}}
                  localLinuxTerminalTheme={localLinuxTerminalTheme}
                  setLocalLinuxTerminalTheme={setLocalLinuxTerminalTheme}
                  terminalTitle={`/local \u00B7 ${terminalTitle}`}
                  onOpenSettings={onOpenSettings}
                  onToggleTerminalVisibility={handleToggleTerminalVisibility}
                  terminalFrameStyle={terminalFrameStyle}
                  terminalOpacity={terminalOpacity}
                  onTerminalOpacityChange={setTerminalOpacity}
                  homeBackdropBlur={homeBackdropBlur}
                   onOpenHomeOptions={(e) => homeOptionsOverlayRef.current?.toggle(e)}
                  homeCardVisible={homeCardVisible}
                  statusBarVisible={statusBarVisible}
                  localFontFamily={localFontFamily}
                  hideNonTerminalHeaders={hideNonTerminalHeaders}
                  localTerminalMaximized={localTerminalMaximized}
                  onToggleLocalTerminalMaximized={handleToggleLocalTerminalMaximized}
                  onLoadGroup={handleLoadGroup}
                  panelsLayout={panelsLayout}
                  onLayoutChange={handlePanelLayoutChange}
                  onBringToFront={handleBringToFront}
                  onClosePanel={handleClosePanel}
                  onToggleMaximizePanel={handleToggleMaximizePanel}
                  onToggleMinimizePanel={handleToggleMinimizePanel}
                  onTogglePanelVisibility={handleTogglePanelVisibility}
                  snapToGrid={snapToGrid}
                  smartSnap={smartSnap}
                  onPanelDragEnd={handlePanelDragEnd}
                  onPanelResizeEnd={handlePanelResizeEnd}
                  onSwitchTerminal={(type, info) => {
                    if (showLocalTerminalTabs && embeddedTabbedTerminalRef.current?.addTerminalTab) {
                      embeddedTabbedTerminalRef.current.addTerminalTab(type, info);
                    } else if (embeddedTabbedTerminalRef.current?.replaceActiveTabWithTerminal) {
                      embeddedTabbedTerminalRef.current.replaceActiveTabWithTerminal(type, info);
                    }
                  }}
                >
                  {/* Terminal body - always mounted to preserve state */}
                  <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column', background: 'transparent' }}>
                    <TabbedTerminal
                      ref={embeddedTabbedTerminalRef}
                      terminalState="normal"
                      localFontFamily={localFontFamily}
                      localFontSize={localFontSize}
                      localPowerShellTheme={localPowerShellTheme}
                      localLinuxTerminalTheme={localLinuxTerminalTheme}
                      hideStatusBar={true}
                      hideTabs={!showLocalTerminalTabs}
                      isIntegrated={true}
                      persistenceKey={STORAGE_KEYS.HOME_TAB_LOCAL_TERMINAL_WORKSPACE}
                      preferDefaultOnStartup={true}
                      onTabChange={(tab) => setTerminalTitle(tab.title)}
                      onContextMenu={onContextMenu}
                      parentTerminalRefs={terminalRefs}
                    />
                  </div>
                </ConnectionHistory>
            </div>
          </div>
        </div >
      </div >
    </>
  );

  return (
    <div
      ref={containerRef}
      className="home-shell"
      style={{
        background: dashboardBg,
        '--home-backdrop-filter': homeBackdropFilterValue,
        '--home-backdrop-filter-glass': homeBackdropFilterGlass
      }}>
      {wallpaperUrl ? (
        <>
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              backgroundImage: `url(${wallpaperUrl})`,
              backgroundSize: wallpaperState.fit || 'cover',
              backgroundPosition: 'center',
              backgroundRepeat: 'no-repeat',
              pointerEvents: 'none',
              zIndex: 0
            }}
          />
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              background: wallpaperDimOverlay,
              pointerEvents: 'none',
              zIndex: 0
            }}
          />
        </>
      ) : null}
      <div
        style={{
          height: (statusBarVisible && !terminalView && isActiveTab) ? 'calc(100% - var(--statusbar-height, 32px))' : '100%',
          width: '100%',
          position: 'relative',
          zIndex: 1,
          overflow: 'hidden'
        }}
        data-split-container-wrapper="true"
      >
        <div
            style={{
              height: '100%',
              width: '100%',
              position: 'relative',
              overflow: 'hidden'
            }}
          >
            {topPanel}
          </div>
      </div>
      <div className="home-shell-status" style={{ position: 'relative', zIndex: 1 }}>
        <StandaloneStatusBar visible={statusBarVisible && !terminalView && isActiveTab} fontFamily={localFontFamily} />
      </div>
    </div>
  );
};

export default HomeTab;
