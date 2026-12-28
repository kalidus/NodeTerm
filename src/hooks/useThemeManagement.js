import { useState, useEffect, useCallback } from 'react';
import { themes } from '../themes';
import { explorerFonts } from '../themes';
import { themeManager, applyUiFontColor, readPersistedUiFontColor } from '../utils/themeManager';
import { statusBarThemeManager } from '../utils/statusBarThemeManager';
import { STORAGE_KEYS } from '../utils/constants';
import { canonicalTreeTheme, loadTreeTheme, saveTreeTheme } from '../themes/tree-themes';
import { clearSidebarSectionAppearance } from '../utils/sidebarSectionAppearance';
import { getAvailableFonts, DEFAULT_UI_FONT } from '../utils/fontsList';
import { applyTabTheme } from '../utils/tabThemeLoader';
import { presetManager } from '../utils/presetManager';
import { ACTIVE_PRESET_STORAGE_KEY } from '../themes/presets/index';
import localStorageSyncService from '../services/LocalStorageSyncService';
import { applyUILayoutFromStorage } from '../utils/appearanceLayout';
import {
  applyAppTypography,
  buildAppFontStack,
  migrateStoredFont,
  clampUiFontSize,
  deriveUiIconSize,
  iconSizeToUiFontSize,
  UI_FONT_SIZE_DEFAULT
} from '../utils/sidebarFontStack';
import { persistSyncedSetting } from '../utils/persistSyncedSetting';
import {
  ICON_COLOR_MODES,
  persistIconColorSetting,
  readIconColorMode,
  readIconCustomColor,
  bumpIconColorSnapshot,
  migrateRemovedIconThemeSettings,
  resolveRemovedIconThemeId
} from '../utils/iconThemeColor';
import { resolveTerminalFontFamily } from '../utils/resolveTerminalFontFamily';


export const useThemeManagement = () => {
  migrateRemovedIconThemeSettings();
  // Storage keys
  const FONT_FAMILY_STORAGE_KEY = 'basicapp_font_family';
  const FONT_SIZE_STORAGE_KEY = 'basicapp_font_size';
  const THEME_STORAGE_KEY = 'basicapp_terminal_theme';
  const STATUSBAR_THEME_STORAGE_KEY = 'basicapp_statusbar_theme';
  const LOCAL_FONT_FAMILY_STORAGE_KEY = 'basicapp_local_terminal_font_family';
  const LOCAL_FONT_SIZE_STORAGE_KEY = 'basicapp_local_terminal_font_size';
  const LOCAL_TERMINAL_THEME_STORAGE_KEY = 'basicapp_local_terminal_theme';
  const LOCAL_POWERSHELL_THEME_STORAGE_KEY = 'localPowerShellTheme';
  const LOCAL_LINUX_TERMINAL_THEME_STORAGE_KEY = 'localLinuxTerminalTheme';

  // Available fonts - Lista completa y unificada de todas las fuentes monoespaciadas
  // Generada desde la lista maestra para garantizar sincronización
  const availableFonts = getAvailableFonts();

  // Terminal themes
  const availableThemes = themes ? Object.keys(themes) : [];

  // Font states
  const [fontFamily, setFontFamily] = useState(() =>
    migrateStoredFont(
      localStorage.getItem(FONT_FAMILY_STORAGE_KEY)
      || localStorage.getItem('basicapp_terminal_font_family')
      || availableFonts[0].value
    )
  );

  const [fontSize, setFontSize] = useState(() => {
    const savedSize = localStorage.getItem(FONT_SIZE_STORAGE_KEY) || localStorage.getItem('basicapp_terminal_font_size');
    return savedSize ? parseInt(savedSize, 10) : 14;
  });

  const [localFontFamily, setLocalFontFamily] = useState(() =>
    migrateStoredFont(localStorage.getItem(LOCAL_FONT_FAMILY_STORAGE_KEY) || '"FiraCode Nerd Font", monospace')
  );

  const [localFontSize, setLocalFontSize] = useState(() => {
    const saved = localStorage.getItem(LOCAL_FONT_SIZE_STORAGE_KEY);
    return saved ? parseInt(saved, 10) : 14;
  });

  // Terminal theme states
  const [terminalTheme, setTerminalTheme] = useState(() => {
    const savedThemeName = localStorage.getItem(THEME_STORAGE_KEY) || 'Default Dark';
    return themes && themes[savedThemeName] ? themes[savedThemeName] : {};
  });

  const [statusBarTheme, setStatusBarTheme] = useState(() =>
    localStorage.getItem(STATUSBAR_THEME_STORAGE_KEY) || 'Default Dark'
  );

  const [localPowerShellTheme, setLocalPowerShellTheme] = useState(() =>
    localStorage.getItem(LOCAL_POWERSHELL_THEME_STORAGE_KEY) || 'Dark'
  );

  const [localLinuxTerminalTheme, setLocalLinuxTerminalTheme] = useState(() =>
    localStorage.getItem(LOCAL_LINUX_TERMINAL_THEME_STORAGE_KEY) || 'Dark'
  );

  const [localDockerTerminalTheme, setLocalDockerTerminalTheme] = useState(() =>
    localStorage.getItem('localDockerTerminalTheme') || 'Default Dark'
  );

  const [dockerFontFamily, setDockerFontFamily] = useState(() =>
    localStorage.getItem('nodeterm_docker_font_family') || 'Consolas'
  );

  const [dockerFontSize, setDockerFontSize] = useState(() => {
    const saved = localStorage.getItem('nodeterm_docker_font_size');
    return saved ? parseInt(saved, 10) : 14;
  });

  const [uiTheme, setUiTheme] = useState(() =>
    localStorage.getItem('ui_theme') || 'Light'
  );

  // Escuchar cambios en el tema de interfaz
  useEffect(() => {
    const handleThemeChange = () => {
      const currentTheme = localStorage.getItem('ui_theme') || 'Light';
      setUiTheme(currentTheme);
    };

    // Escuchar el evento global de cambio de tema
    window.addEventListener('theme-changed', handleThemeChange);

    return () => {
      window.removeEventListener('theme-changed', handleThemeChange);
    };
  }, []);

  // Escuchar cambio de tema desde menú rápido (SSH = tema terminal SSH, sin terminalType = Linux/WSL)
  useEffect(() => {
    const handleTerminalThemeChanged = (e) => {
      const themeName = e.detail?.theme;
      const terminalType = e.detail?.terminalType;
      if (!themeName) return;
      if (terminalType === 'ssh') {
        const themeObj = themes && themes[themeName] ? themes[themeName] : { name: themeName, theme: {} };
        setTerminalTheme(themeObj);
      } else {
        setLocalLinuxTerminalTheme(themeName);
      }
    };
    window.addEventListener('terminal-theme-changed', handleTerminalThemeChanged);
    return () => window.removeEventListener('terminal-theme-changed', handleTerminalThemeChanged);
  }, []);

  // Escuchar cambio de tipografía/tamaño (menú rápido o presets)
  useEffect(() => {
    const handleTerminalFontChanged = (e) => {
      const terminalType = e.detail?.terminalType || 'ssh';
      const nextFont = e.detail?.fontFamily;
      const nextSize = e.detail?.fontSize;
      if (terminalType === 'ssh') {
        if (nextFont) setFontFamily(nextFont);
        if (nextSize != null && !Number.isNaN(Number(nextSize))) {
          setFontSize(Number(nextSize));
        }
        return;
      }
      if (terminalType === 'docker') {
        if (nextFont) setDockerFontFamily(nextFont);
        if (nextSize != null && !Number.isNaN(Number(nextSize))) {
          setDockerFontSize(Number(nextSize));
        }
        return;
      }
      // local / powershell / linux / cygwin
      if (nextFont) setLocalFontFamily(nextFont);
      if (nextSize != null && !Number.isNaN(Number(nextSize))) {
        setLocalFontSize(Number(nextSize));
      }
    };
    window.addEventListener('terminal-font-changed', handleTerminalFontChanged);
    return () => window.removeEventListener('terminal-font-changed', handleTerminalFontChanged);
  }, []);

  // Icon and explorer theme states
  const [iconTheme, setIconTheme] = useState(() => {
    try {
      return resolveRemovedIconThemeId(localStorage.getItem('iconTheme') || 'nord', 'file');
    } catch {
      return 'nord';
    }
  });

  const [iconThemeSidebar, setIconThemeSidebar] = useState(() => {
    try {
      return resolveRemovedIconThemeId(localStorage.getItem('iconThemeSidebar') || 'nord', 'sidebar');
    } catch {
      return 'nord';
    }
  });

  // Forzar actualización de temas de iconos después de la inicialización global
  useEffect(() => {
    const checkAndUpdateIconThemes = () => {
      migrateRemovedIconThemeSettings();
      const storedIconTheme = resolveRemovedIconThemeId(localStorage.getItem('iconTheme'), 'file');
      const storedIconThemeSidebar = resolveRemovedIconThemeId(localStorage.getItem('iconThemeSidebar'), 'sidebar');

      if (storedIconTheme && storedIconTheme !== iconTheme) {
        console.log('[THEME] Actualizando iconTheme desde localStorage:', storedIconTheme);
        setIconTheme(storedIconTheme);
      }

      if (storedIconThemeSidebar && storedIconThemeSidebar !== iconThemeSidebar) {
        console.log('[THEME] Actualizando iconThemeSidebar desde localStorage:', storedIconThemeSidebar);
        setIconThemeSidebar(storedIconThemeSidebar);
      }
    };

    // Verificar inmediatamente
    checkAndUpdateIconThemes();

    // Verificar después de un pequeño delay para asegurar que initializeGlobalThemes se haya ejecutado
    const timeoutId = setTimeout(checkAndUpdateIconThemes, 100);

    return () => clearTimeout(timeoutId);
  }, []);

  const [explorerFont, setExplorerFontState] = useState(() => {
    try {
      return migrateStoredFont(localStorage.getItem('uiFont') || localStorage.getItem('explorerFont') || DEFAULT_UI_FONT);
    } catch {
      return DEFAULT_UI_FONT;
    }
  });

  const [explorerFontSize, setExplorerFontSizeState] = useState(() => {
    try {
      const saved = localStorage.getItem('uiFontSize') || localStorage.getItem('explorerFontSize') || localStorage.getItem('sidebarFontSize');
      return saved ? clampUiFontSize(saved) : UI_FONT_SIZE_DEFAULT;
    } catch {
      return UI_FONT_SIZE_DEFAULT;
    }
  });

  const [explorerColorTheme, setExplorerColorTheme] = useState(() => {
    try {
      return localStorage.getItem('explorerColorTheme') || 'Light';
    } catch {
      return 'Light';
    }
  });

  const [sidebarFont, setSidebarFontState] = useState(() => {
    try {
      return migrateStoredFont(localStorage.getItem('sidebarFont') || DEFAULT_UI_FONT);
    } catch {
      return DEFAULT_UI_FONT;
    }
  });

  const [uiFont, setUiFontState] = useState(() => {
    try {
      return migrateStoredFont(localStorage.getItem('uiFont') || localStorage.getItem('sidebarFont') || DEFAULT_UI_FONT);
    } catch {
      return DEFAULT_UI_FONT;
    }
  });

  const [uiFontSize, setUiFontSizeState] = useState(() => {
    try {
      const saved = localStorage.getItem('uiFontSize') || localStorage.getItem('sidebarFontSize') || localStorage.getItem('explorerFontSize');
      return saved ? clampUiFontSize(saved) : UI_FONT_SIZE_DEFAULT;
    } catch {
      return UI_FONT_SIZE_DEFAULT;
    }
  });

  const [sidebarFontSize, setSidebarFontSizeState] = useState(() => {
    try {
      const saved = localStorage.getItem('uiFontSize') || localStorage.getItem('sidebarFontSize') || localStorage.getItem('explorerFontSize');
      return saved ? clampUiFontSize(saved) : UI_FONT_SIZE_DEFAULT;
    } catch {
      return UI_FONT_SIZE_DEFAULT;
    }
  });

  const persistUiIconSize = useCallback((fontSize) => {
    const iconPx = deriveUiIconSize(fontSize);
    const iconStr = String(iconPx);
    persistSyncedSetting('iconSize', iconStr);
    persistSyncedSetting('folderIconSize', iconStr);
    persistSyncedSetting('connectionIconSize', iconStr);
    persistSyncedSetting('sidebarIconSize', iconStr);
    return iconPx;
  }, []);

  const setUiFont = useCallback((newFont) => {
    if (!newFont) return;
    setUiFontState(newFont);
    setSidebarFontState(newFont);
    setExplorerFontState(newFont);
    try {
      persistSyncedSetting('uiFont', newFont);
      persistSyncedSetting('sidebarFont', newFont);
      persistSyncedSetting('explorerFont', newFont);
      persistSyncedSetting('homeTabFont', newFont);
      window.dispatchEvent(new CustomEvent('ui-font-changed', { detail: { font: newFont } }));
      window.dispatchEvent(new Event('settings-updated'));
    } catch { }
  }, []);

  const setUiFontSize = useCallback((newSize) => {
    if (!newSize && newSize !== 0) return;
    const numSize = clampUiFontSize(newSize);
    const strSize = numSize.toString();
    setUiFontSizeState(numSize);
    setSidebarFontSizeState(numSize);
    setExplorerFontSizeState(numSize);
    try {
      persistSyncedSetting('uiFontSize', strSize);
      persistSyncedSetting('sidebarFontSize', strSize);
      persistSyncedSetting('explorerFontSize', strSize);
      persistSyncedSetting('homeTabFontSize', strSize);
      persistUiIconSize(numSize);
      window.dispatchEvent(new CustomEvent('ui-font-size-changed', { detail: { size: numSize } }));
      window.dispatchEvent(new Event('settings-updated'));
    } catch { }
  }, [persistUiIconSize]);

  const setSidebarFont = setUiFont;
  const setExplorerFont = setUiFont;
  const setSidebarFontSize = setUiFontSize;
  const setExplorerFontSize = setUiFontSize;

  const iconSize = deriveUiIconSize(uiFontSize);
  const sidebarIconSize = iconSize;
  const folderIconSize = iconSize;
  const connectionIconSize = iconSize;
  const setIconSize = useCallback((iconPx) => {
    setUiFontSize(iconSizeToUiFontSize(iconPx));
  }, [setUiFontSize]);
  const setFolderIconSize = setIconSize;
  const setConnectionIconSize = setIconSize;
  const setSidebarIconSize = setIconSize;

  const [sidebarFontColor, setSidebarFontColorState] = useState(() => {
    try {
      return readPersistedUiFontColor();
    } catch {
      return '';
    }
  });

  const setSidebarFontColor = useCallback((newColor, options = {}) => {
    const value = typeof newColor === 'string' ? newColor : '';
    const source = options.source || 'user';
    try {
      if (value) {
        localStorage.setItem('uiFontColor', value);
        localStorage.setItem('sidebarFontColor', value);
      } else {
        localStorage.removeItem('uiFontColor');
        localStorage.removeItem('sidebarFontColor');
      }
      if (source === 'user' || source === 'preset') {
        if (value) localStorage.setItem('sidebarFontColorSource', source);
        else localStorage.removeItem('sidebarFontColorSource');
      }
    } catch { }
    applyUiFontColor(value);
    setSidebarFontColorState(value);
    try {
      themeManager.refreshTitlebarForCurrentLayout();
    } catch { /* ignore */ }
  }, []);

  // Tree theme state
  const [treeTheme, setTreeThemeState] = useState(loadTreeTheme);
  // Un ID de una versión más nueva puede necesitar un fallback visual. No
  // persistir ese fallback al montar ni al recargar preferencias sincronizadas.
  const setTreeTheme = useCallback((value) => {
    const id = canonicalTreeTheme(value);
    if (!id) return;
    saveTreeTheme(id);
    setTreeThemeState(id);
  }, []);

  // Session action icons theme state
  const [sessionActionIconTheme, setSessionActionIconTheme] = useState(() => {
    try {
      return resolveRemovedIconThemeId(localStorage.getItem('sessionActionIconTheme') || 'classic', 'action');
    } catch {
      return 'classic';
    }
  });

  const [iconThemeSidebarColorMode, setIconThemeSidebarColorModeState] = useState(() => readIconColorMode('sidebar'));
  const [iconThemeSidebarColor, setIconThemeSidebarColorState] = useState(() => readIconCustomColor('sidebar'));
  const [iconThemeColorMode, setIconThemeColorModeState] = useState(() => readIconColorMode('file'));
  const [iconThemeColor, setIconThemeColorState] = useState(() => readIconCustomColor('file'));
  const [sessionActionIconColorMode, setSessionActionIconColorModeState] = useState(() => readIconColorMode('action'));
  const [sessionActionIconColor, setSessionActionIconColorState] = useState(() => readIconCustomColor('action'));

  const setIconThemeSidebarColorMode = useCallback((value) => {
    const mode = ICON_COLOR_MODES.includes(value) ? value : 'pack';
    setIconThemeSidebarColorModeState(mode);
    persistIconColorSetting('iconThemeSidebarColorMode', mode);
  }, []);
  const setIconThemeSidebarColor = useCallback((value) => {
    setIconThemeSidebarColorState(value || '');
    persistIconColorSetting('iconThemeSidebarColor', value || null);
  }, []);
  const setIconThemeColorMode = useCallback((value) => {
    const mode = ICON_COLOR_MODES.includes(value) ? value : 'pack';
    setIconThemeColorModeState(mode);
    persistIconColorSetting('iconThemeColorMode', mode);
  }, []);
  const setIconThemeColor = useCallback((value) => {
    setIconThemeColorState(value || '');
    persistIconColorSetting('iconThemeColor', value || null);
  }, []);
  const setSessionActionIconColorMode = useCallback((value) => {
    const mode = ICON_COLOR_MODES.includes(value) ? value : 'pack';
    setSessionActionIconColorModeState(mode);
    persistIconColorSetting('sessionActionIconColorMode', mode);
  }, []);
  const setSessionActionIconColor = useCallback((value) => {
    setSessionActionIconColorState(value || '');
    persistIconColorSetting('sessionActionIconColor', value || null);
  }, []);

  // Auto-save effects
  useEffect(() => {
    localStorage.setItem(FONT_FAMILY_STORAGE_KEY, fontFamily);
    localStorage.setItem('basicapp_terminal_font_family', fontFamily);
    try {
      document.documentElement.style.setProperty('--terminal-font-family', resolveTerminalFontFamily(fontFamily));
    } catch { /* ignore */ }
    localStorageSyncService.debouncedSync({
      [FONT_FAMILY_STORAGE_KEY]: fontFamily,
      basicapp_terminal_font_family: fontFamily
    });
  }, [fontFamily]);

  useEffect(() => {
    const size = String(fontSize);
    localStorage.setItem(FONT_SIZE_STORAGE_KEY, size);
    localStorage.setItem('basicapp_terminal_font_size', size);
    localStorageSyncService.debouncedSync({
      [FONT_SIZE_STORAGE_KEY]: size,
      basicapp_terminal_font_size: size
    });
  }, [fontSize]);

  useEffect(() => {
    localStorage.setItem(LOCAL_FONT_FAMILY_STORAGE_KEY, localFontFamily);
    localStorageSyncService.debouncedSync({
      [LOCAL_FONT_FAMILY_STORAGE_KEY]: localFontFamily
    });
  }, [localFontFamily]);

  useEffect(() => {
    const size = String(localFontSize);
    localStorage.setItem(LOCAL_FONT_SIZE_STORAGE_KEY, size);
    localStorageSyncService.debouncedSync({
      [LOCAL_FONT_SIZE_STORAGE_KEY]: size
    });
  }, [localFontSize]);

  useEffect(() => {
    localStorage.setItem(THEME_STORAGE_KEY, terminalTheme.name);
    localStorageSyncService.debouncedSync({ [THEME_STORAGE_KEY]: terminalTheme.name });
  }, [terminalTheme]);

  useEffect(() => {
    localStorage.setItem(STATUSBAR_THEME_STORAGE_KEY, statusBarTheme);
    statusBarThemeManager.applyTheme(statusBarTheme);
    localStorageSyncService.debouncedSync({ [STATUSBAR_THEME_STORAGE_KEY]: statusBarTheme });
  }, [statusBarTheme]);

  useEffect(() => {
    localStorage.setItem(LOCAL_POWERSHELL_THEME_STORAGE_KEY, localPowerShellTheme);
    localStorageSyncService.debouncedSync({ [LOCAL_POWERSHELL_THEME_STORAGE_KEY]: localPowerShellTheme });
  }, [localPowerShellTheme]);

  useEffect(() => {
    localStorage.setItem(LOCAL_LINUX_TERMINAL_THEME_STORAGE_KEY, localLinuxTerminalTheme);
    localStorageSyncService.debouncedSync({ [LOCAL_LINUX_TERMINAL_THEME_STORAGE_KEY]: localLinuxTerminalTheme });
  }, [localLinuxTerminalTheme]);

  useEffect(() => {
    localStorage.setItem('localDockerTerminalTheme', localDockerTerminalTheme);
    localStorageSyncService.debouncedSync({ 'localDockerTerminalTheme': localDockerTerminalTheme });
  }, [localDockerTerminalTheme]);

  useEffect(() => {
    localStorage.setItem('nodeterm_docker_font_family', dockerFontFamily);
    localStorageSyncService.debouncedSync({ 'nodeterm_docker_font_family': dockerFontFamily });
  }, [dockerFontFamily]);

  useEffect(() => {
    localStorage.setItem('nodeterm_docker_font_size', dockerFontSize.toString());
    localStorageSyncService.debouncedSync({ 'nodeterm_docker_font_size': dockerFontSize.toString() });
  }, [dockerFontSize]);

  useEffect(() => {
    try {
      localStorage.setItem('iconTheme', iconTheme);
      window.dispatchEvent(new Event('icon-theme-changed'));
    } catch { }
  }, [iconTheme]);

  useEffect(() => {
    try {
      localStorage.setItem('iconThemeSidebar', iconThemeSidebar);
      // Notificar a los componentes que el tema de iconos cambió
      window.dispatchEvent(new Event('icon-theme-changed'));
    } catch { }
  }, [iconThemeSidebar]);

  useEffect(() => {
    try {
      localStorage.setItem('iconSize', iconSize.toString());
    } catch { }
  }, [iconSize]);

  // Persistir el tamaño de iconos en ambas claves para retrocompatibilidad total
  useEffect(() => {
    try {
      localStorage.setItem('folderIconSize', sidebarIconSize.toString());
      localStorage.setItem('connectionIconSize', sidebarIconSize.toString());
    } catch { }
  }, [sidebarIconSize]);

  useEffect(() => {
    try {
      localStorage.setItem('explorerFont', explorerFont);
    } catch { }
  }, [explorerFont]);

  useEffect(() => {
    try {
      localStorage.setItem('explorerFontSize', explorerFontSize.toString());
    } catch { }
  }, [explorerFontSize]);

  useEffect(() => {
    try {
      localStorage.setItem('explorerColorTheme', explorerColorTheme);
    } catch { }
  }, [explorerColorTheme]);

  useEffect(() => {
    try {
      localStorage.setItem('sidebarFont', sidebarFont);
      window.dispatchEvent(new Event('settings-updated'));
    } catch { }
  }, [sidebarFont]);

  useEffect(() => {
    try {
      localStorage.setItem('sidebarFontSize', sidebarFontSize.toString());
      window.dispatchEvent(new Event('settings-updated'));
    } catch { }
  }, [sidebarFontSize]);

  useEffect(() => {
    try {
      if (sidebarFontColor) {
        localStorage.setItem('uiFontColor', sidebarFontColor);
        localStorage.setItem('sidebarFontColor', sidebarFontColor);
      } else {
        localStorage.removeItem('uiFontColor');
        localStorage.removeItem('sidebarFontColor');
      }
      applyUiFontColor(sidebarFontColor);
      window.dispatchEvent(new Event('settings-updated'));
    } catch { }
  }, [sidebarFontColor]);

  useEffect(() => {
    const effectiveUiFont = uiFont || sidebarFont || explorerFont;
    applyAppTypography({
      uiFont: effectiveUiFont,
      uiFontSize,
      sidebarFont: effectiveUiFont,
      sidebarFontSize: uiFontSize || sidebarFontSize,
      explorerFont: effectiveUiFont,
      explorerFontSize: uiFontSize || explorerFontSize
    });
  }, [uiFont, uiFontSize, sidebarFont, sidebarFontSize, explorerFont, explorerFontSize]);

  useEffect(() => {
    try {
      localStorage.setItem('iconSize', iconSize.toString());
    } catch { }
  }, [iconSize]);

  useEffect(() => {
    try {
      localStorage.setItem('sessionActionIconTheme', sessionActionIconTheme);
    } catch { }
  }, [sessionActionIconTheme]);

  useEffect(() => {
    bumpIconColorSnapshot();
  }, [uiTheme]);

  // Initial theme loading effect
  useEffect(() => {
    // Función para inicializar temas de forma robusta
    const initializeThemes = () => {
      try {
        // Inicializando temas

        // Cargar tema UI guardado (Preferir compartido)
        if (themeManager.loadSharedTheme) {
          themeManager.loadSharedTheme({ skipTransition: true });
        } else {
          themeManager.loadSavedTheme();
        }

        // Cargar tema de status bar guardado
        if (statusBarThemeManager.loadSharedTheme) {
          statusBarThemeManager.loadSharedTheme();
        } else {
          statusBarThemeManager.loadSavedTheme();
        }

        // Verificar que los temas se aplicaron correctamente
        setTimeout(() => {
          const rootStyles = getComputedStyle(document.documentElement);
          const dialogBg = rootStyles.getPropertyValue('--ui-dialog-bg');
          const sidebarBg = rootStyles.getPropertyValue('--ui-sidebar-bg');

          // Si los temas no se aplicaron, forzar aplicación
          if (!dialogBg || dialogBg === 'initial' || dialogBg === '' ||
            !sidebarBg || sidebarBg === 'initial' || sidebarBg === '') {
            themeManager.applyTheme('Nord', { preserveSidebarFontColor: true, skipTransition: true });
            statusBarThemeManager.applyTheme('Night Owl');
          }
        }, 100);

      } catch (error) {
        console.error('[THEME] Error en useThemeManagement:', error);
      }
    };

    // Ejecutar inicialización
    initializeThemes();
  }, []);

  // Active preset state
  const [activePresetId, setActivePresetId] = useState(() =>
    localStorage.getItem(ACTIVE_PRESET_STORAGE_KEY) || null
  );

  // Función para actualizar temas desde sincronización
  const updateThemesFromSync = (options = {}) => {
    const updatedStatusBarTheme = localStorage.getItem(STATUSBAR_THEME_STORAGE_KEY) || 'Default Dark';
    const updatedLocalFontFamily = migrateStoredFont(localStorage.getItem(LOCAL_FONT_FAMILY_STORAGE_KEY) || '"FiraCode Nerd Font", monospace');
    const updatedLocalFontSize = localStorage.getItem(LOCAL_FONT_SIZE_STORAGE_KEY);
    const updatedLocalTerminalTheme = localStorage.getItem(LOCAL_TERMINAL_THEME_STORAGE_KEY) || 'Default Dark';
    const updatedLocalPowerShellTheme = localStorage.getItem(LOCAL_POWERSHELL_THEME_STORAGE_KEY) || 'Dark';
    const updatedLocalLinuxTerminalTheme = localStorage.getItem(LOCAL_LINUX_TERMINAL_THEME_STORAGE_KEY) || 'Dark';
    const updatedLocalDockerTerminalTheme = localStorage.getItem('localDockerTerminalTheme') || 'Default Dark';
    const updatedDockerFontFamily = migrateStoredFont(
      localStorage.getItem('nodeterm_docker_font_family') || updatedLocalFontFamily || 'Consolas'
    );
    const updatedDockerFontSize = localStorage.getItem('nodeterm_docker_font_size');

    // UI Fonts
    const updatedFontFamily = migrateStoredFont(
      localStorage.getItem(FONT_FAMILY_STORAGE_KEY)
      || localStorage.getItem('basicapp_terminal_font_family')
      || availableFonts[0].value
    );
    const updatedFontSize = localStorage.getItem(FONT_SIZE_STORAGE_KEY) || localStorage.getItem('basicapp_terminal_font_size');

    const updatedUiFont = migrateStoredFont(localStorage.getItem('uiFont') || localStorage.getItem('sidebarFont') || explorerFonts[0]);
    const updatedUiFontSize = localStorage.getItem('uiFontSize') || localStorage.getItem('sidebarFontSize') || localStorage.getItem('explorerFontSize');
    const updatedExplorerColorTheme = localStorage.getItem('explorerColorTheme') || 'Light';
    const updatedSidebarFontColor = readPersistedUiFontColor();
    migrateRemovedIconThemeSettings();
    const updatedIconTheme = resolveRemovedIconThemeId(localStorage.getItem('iconTheme') || 'nord', 'file');
    const updatedIconThemeSidebar = resolveRemovedIconThemeId(localStorage.getItem('iconThemeSidebar') || 'nord', 'sidebar');
    const updatedTreeTheme = loadTreeTheme();
    const updatedSessionActionIconTheme = resolveRemovedIconThemeId(localStorage.getItem('sessionActionIconTheme') || 'classic', 'action');
    const updatedUiTheme = localStorage.getItem('ui_theme') || 'Light';
    const updatedIconThemeSidebarColorMode = readIconColorMode('sidebar');
    const updatedIconThemeSidebarColor = readIconCustomColor('sidebar');
    const updatedIconThemeColorMode = readIconColorMode('file');
    const updatedIconThemeColor = readIconCustomColor('file');
    const updatedSessionActionIconColorMode = readIconColorMode('action');
    const updatedSessionActionIconColor = readIconCustomColor('action');

    // Actualizar estados
    setUiTheme(updatedUiTheme);
    setStatusBarTheme(updatedStatusBarTheme);
    setLocalFontFamily(updatedLocalFontFamily);
    if (updatedLocalFontSize) setLocalFontSize(parseInt(updatedLocalFontSize, 10));
    setLocalPowerShellTheme(updatedLocalPowerShellTheme);
    setLocalLinuxTerminalTheme(updatedLocalLinuxTerminalTheme);
    setLocalDockerTerminalTheme(updatedLocalDockerTerminalTheme);
    setDockerFontFamily(updatedDockerFontFamily);
    if (updatedDockerFontSize) setDockerFontSize(parseInt(updatedDockerFontSize, 10));

    // Terminal Font State Update
    setFontFamily(updatedFontFamily);
    if (updatedFontSize) setFontSize(parseInt(updatedFontSize, 10));

    // UI Font State Update
    setUiFontState(updatedUiFont);
    if (updatedUiFontSize) {
      const syncedSize = clampUiFontSize(updatedUiFontSize);
      setUiFontSizeState(syncedSize);
      setSidebarFontSizeState(syncedSize);
      setExplorerFontSizeState(syncedSize);
    }
    setExplorerFontState(updatedUiFont);
    setExplorerColorTheme(updatedExplorerColorTheme);
    setSidebarFontState(updatedUiFont);
    setSidebarFontColor(updatedSidebarFontColor, { source: 'sync' });
    setIconTheme(updatedIconTheme);
    setIconThemeSidebar(updatedIconThemeSidebar);
    setTreeThemeState(updatedTreeTheme);
    setSessionActionIconTheme(updatedSessionActionIconTheme);
    setIconThemeSidebarColorModeState(updatedIconThemeSidebarColorMode);
    setIconThemeSidebarColorState(updatedIconThemeSidebarColor);
    setIconThemeColorModeState(updatedIconThemeColorMode);
    setIconThemeColorState(updatedIconThemeColor);
    setSessionActionIconColorModeState(updatedSessionActionIconColorMode);
    setSessionActionIconColorState(updatedSessionActionIconColor);

    // Actualizar tema de terminal SSH
    // FIX: Usar THEME_STORAGE_KEY para SSH, no LOCAL_TERMINAL_THEME_STORAGE_KEY
    const updatedTerminalThemeName = localStorage.getItem(THEME_STORAGE_KEY) || 'Default Dark';
    const updatedTerminalThemeObj = themes && themes[updatedTerminalThemeName] ? themes[updatedTerminalThemeName] : {};
    setTerminalTheme(updatedTerminalThemeObj);

    // 🚀 FORZAR APLICACIÓN VISUAL
    // Actualizar variables CSS inmediatamente
    try {
      const root = document.documentElement;
      // Fuentes
      root.style.setProperty('--ui-font-family', buildAppFontStack(updatedUiFont));
      root.style.setProperty('--terminal-font-family', resolveTerminalFontFamily(updatedFontFamily));
      if (updatedFontSize) root.style.setProperty('--terminal-font-size', `${updatedFontSize}px`);

      applyAppTypography({
        uiFont: updatedUiFont,
        uiFontSize: updatedUiFontSize ? parseFloat(updatedUiFontSize) : undefined,
        sidebarFont: updatedUiFont,
        sidebarFontSize: updatedUiFontSize ? parseFloat(updatedUiFontSize) : undefined,
        explorerFont: updatedUiFont,
        explorerFontSize: updatedUiFontSize ? parseFloat(updatedUiFontSize) : undefined
      });
      applyUiFontColor(updatedSidebarFontColor);

      // Temas
      statusBarThemeManager.applyTheme(updatedStatusBarTheme);
      const themeSource = options.source || 'sync';
      applyUILayoutFromStorage();
      if (themeManager && updatedUiTheme) {
        themeManager._applyThemeInternal(updatedUiTheme, false, {
          preserveSidebarFontColor: true,
          source: themeSource,
          skipTransition: themeSource === 'preset' || themeManager._suppressThemeTransition === true
        });
      }
      themeManager?.refreshTitlebarForCurrentLayout?.();
      // Aplicar tema de iconos si cambió
      window.dispatchEvent(new Event('icon-theme-changed'));

      // Aplicar tema de pestañas DESPUÉS del UI theme para que no lo pise
      const updatedTabTheme = localStorage.getItem('nodeterm_tab_theme');
      if (updatedTabTheme) {
        applyTabTheme(updatedTabTheme);
        window.dispatchEvent(new CustomEvent('tab-theme-changed', { detail: updatedTabTheme }));
      }
      window.dispatchEvent(new Event('layout-changed'));
    } catch (e) {
      console.error('[THEME] Error aplicando estilos forzados:', e);
    }
  };

  /**
   * Apply a preset object and update all React states immediately.
   */
  const applyPreset = (preset) => {
    clearSidebarSectionAppearance();
    return Promise.resolve(presetManager.applyPreset(preset)).then(() => {
      setActivePresetId(preset.id);
      updateThemesFromSync({ source: 'preset' });
    });
  };

  /**
   * Snapshot all current appearance settings into a named user preset.
   */
  const saveCurrentAsPreset = (name, icon = '⭐') =>
    presetManager.saveCurrentAsPreset(name, icon);

  // Listener para actualizaciones de configuración desde sincronización
  useEffect(() => {
    const handleSettingsUpdate = (event) => {
      const source = event?.detail?.source || 'sync';
      updateThemesFromSync({ source });
      const newPresetId = localStorage.getItem(ACTIVE_PRESET_STORAGE_KEY) || null;
      setActivePresetId(newPresetId);
    };

    window.addEventListener('settings-updated', handleSettingsUpdate);
    window.addEventListener('localstorage-sync-ready', handleSettingsUpdate);
    window.addEventListener('storage', handleSettingsUpdate);

    return () => {
      window.removeEventListener('settings-updated', handleSettingsUpdate);
      window.removeEventListener('localstorage-sync-ready', handleSettingsUpdate);
      window.removeEventListener('storage', handleSettingsUpdate);
    };
  }, []);

  useEffect(() => {
    const onCatalog = (event) => {
      const { key, value } = event.detail || {};
      if (!key || value == null) return;
      switch (key) {
        case 'terminal-ssh': {
          const themeObj = themes && themes[value] ? themes[value] : { name: value, theme: {} };
          setTerminalTheme(themeObj);
          break;
        }
        case 'terminal-powershell':
          setLocalPowerShellTheme(value);
          break;
        case 'terminal-linux':
          setLocalLinuxTerminalTheme(value);
          break;
        case 'terminal-docker':
          setLocalDockerTerminalTheme(value);
          break;
        case 'font-ssh':
          setFontFamily(value);
          break;
        case 'font-powershell':
          setLocalFontFamily(value);
          break;
        case 'font-docker':
          setDockerFontFamily(value);
          break;
        case 'fontSize-ssh':
          setFontSize(Number(value));
          break;
        case 'fontSize-powershell':
          setLocalFontSize(Number(value));
          break;
        case 'fontSize-docker':
          setDockerFontSize(Number(value));
          break;
        case 'statusbar-theme':
          setStatusBarTheme(value);
          break;
        case 'tree-theme':
          setTreeTheme(value);
          break;
        case 'icon-theme':
          setIconTheme(value);
          break;
        case 'icon-theme-sidebar':
          setIconThemeSidebar(value);
          break;
        case 'explorer-color':
          setExplorerColorTheme(value);
          break;
        case 'session-action-icons':
          setSessionActionIconTheme(value);
          break;
        default:
          break;
      }
    };
    window.addEventListener('appearance-catalog-changed', onCatalog);
    return () => window.removeEventListener('appearance-catalog-changed', onCatalog);
  }, []);

  return {
    // Font states and setters
    fontFamily,
    setFontFamily,
    fontSize,
    setFontSize,
    localFontFamily,
    setLocalFontFamily,
    localFontSize,
    setLocalFontSize,
    availableFonts,

    // Terminal theme states and setters
    terminalTheme,
    setTerminalTheme,
    statusBarTheme,
    setStatusBarTheme,
    localPowerShellTheme,
    setLocalPowerShellTheme,
    localLinuxTerminalTheme,
    setLocalLinuxTerminalTheme,
    localDockerTerminalTheme,
    setLocalDockerTerminalTheme,
    dockerFontFamily,
    setDockerFontFamily,
    dockerFontSize,
    setDockerFontSize,
    uiTheme,
    setUiTheme,
    availableThemes,

    // Icon and explorer theme states and setters
    iconTheme,
    setIconTheme,
    iconThemeSidebar,
    setIconThemeSidebar,
    iconSize,
    setIconSize,
    // Estado unificado
    sidebarIconSize,
    setSidebarIconSize,
    // Aliases de compatibilidad (apuntan al mismo valor unificado)
    folderIconSize,
    setFolderIconSize,
    connectionIconSize,
    setConnectionIconSize,
    // UI Unified Font & Size
    uiFont,
    setUiFont,
    uiFontSize,
    setUiFontSize,

    explorerFont,
    setExplorerFont,
    explorerFontSize,
    setExplorerFontSize,
    explorerColorTheme,
    setExplorerColorTheme,
    sidebarFont,
    setSidebarFont,
    sidebarFontSize,
    setSidebarFontSize,
    sidebarFontColor,
    setSidebarFontColor,

    // Tree theme
    treeTheme,
    setTreeTheme,

    // Session action icons theme
    sessionActionIconTheme,
    setSessionActionIconTheme,
    iconThemeSidebarColorMode,
    setIconThemeSidebarColorMode,
    iconThemeSidebarColor,
    setIconThemeSidebarColor,
    iconThemeColorMode,
    setIconThemeColorMode,
    iconThemeColor,
    setIconThemeColor,
    sessionActionIconColorMode,
    setSessionActionIconColorMode,
    sessionActionIconColor,
    setSessionActionIconColor,

    // Utility functions
    reloadThemes: updateThemesFromSync,
    updateThemesFromSync,

    // Preset management
    activePresetId,
    applyPreset,
    saveCurrentAsPreset
  };
};
