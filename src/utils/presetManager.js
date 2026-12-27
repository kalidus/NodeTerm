import { themeManager } from './themeManager';
import { normalizeTreeSettings } from '../themes/tree-themes';
import { statusBarThemeManager } from './statusBarThemeManager';
import { applyTabTheme, applyTabLayout } from './tabThemeLoader';
import {
  PRESET_STORAGE_KEY,
  ACTIVE_PRESET_STORAGE_KEY,
  PRESET_SETTINGS_KEYS,
  builtinPresets
} from '../themes/presets/index';
import localStorageSyncService from '../services/LocalStorageSyncService';
import { applyAppTypography, deriveUiIconSize } from './sidebarFontStack';
import { applyUILayoutFromStorage } from './appearanceLayout';
import { clearSidebarSectionAppearance } from './sidebarSectionAppearance';
import { STORAGE_KEYS } from './constants';
import { readyBundledFontFamily, readyTerminalFontFamily } from './resolveTerminalFontFamily';
import { uiThemes } from '../themes/ui-themes';
import {
  loadAnimatedThemesCss,
  loadLayoutCss,
  loadTabLayoutCss,
  loadTreeThemeCss,
  themeNeedsAnimationCss
} from './deferredAppStyles';

const MAIN_FRAME_HEADER_KEY = STORAGE_KEYS.MAIN_FRAME_HEADER_START_COLLAPSED;

function preloadPresetAppearance(settings) {
  if (!settings || typeof settings !== 'object') return Promise.resolve();
  const tasks = [];
  if (settings.ui_layout) tasks.push(loadLayoutCss(settings.ui_layout));
  tasks.push(loadTabLayoutCss(settings.nodeterm_tab_layout || 'default'));
  if (settings.nodeterm_tree_theme) tasks.push(loadTreeThemeCss(settings.nodeterm_tree_theme));
  const theme = settings.ui_theme ? uiThemes[settings.ui_theme] : null;
  if (themeNeedsAnimationCss(theme)) {
    tasks.push(
      loadAnimatedThemesCss(theme.colors.animationType).then(() => {
        themeManager.markAnimationCssReady(theme.colors.animationType);
      })
    );
  }
  return Promise.all(tasks);
}

/** Los presets siempre ocultan el marco superior; el toggle manual en General sigue existiendo. */
function forceMainFrameHeaderCollapsed(settings) {
  if (!settings || typeof settings !== 'object') return;
  settings[MAIN_FRAME_HEADER_KEY] = 'true';
}

function unifyPresetTypography(settings) {
  if (!settings) return;
  const uiFontName = settings.uiFont || settings.sidebarFont || settings.explorerFont || settings.homeTabFont;
  if (uiFontName) {
    settings.uiFont = uiFontName;
    settings.sidebarFont = uiFontName;
    settings.explorerFont = uiFontName;
    settings.homeTabFont = uiFontName;
  }
  const uiSize = settings.uiFontSize || settings.sidebarFontSize || settings.explorerFontSize || settings.homeTabFontSize;
  if (uiSize) {
    const size = String(uiSize);
    settings.uiFontSize = size;
    settings.sidebarFontSize = size;
    settings.explorerFontSize = size;
    settings.homeTabFontSize = size;
    const icon = String(deriveUiIconSize(size));
    settings.iconSize = icon;
    settings.folderIconSize = icon;
    settings.connectionIconSize = icon;
  }
  const sshFamily = settings.basicapp_terminal_font_family || settings.basicapp_font_family;
  const sshSize = settings.basicapp_terminal_font_size || settings.basicapp_font_size;
  if (sshFamily) {
    settings.basicapp_terminal_font_family = sshFamily;
    settings.basicapp_font_family = sshFamily;
  }
  if (sshSize) {
    const size = String(sshSize);
    settings.basicapp_terminal_font_size = size;
    settings.basicapp_font_size = size;
  }
}

/**
 * PresetManager handles saving, loading, and applying appearance presets.
 * A preset captures every localStorage key related to appearance and restores
 * them all at once, then fires the necessary events so React and DOM update.
 */
class PresetManager {
  constructor() {
    this._listeners = [];
  }

  // ─── Read ───────────────────────────────────────────────────────────────────

  /**
   * Returns all user-defined presets from localStorage.
   * @returns {Array}
   */
  getUserPresets() {
    try {
      const raw = localStorage.getItem(PRESET_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  /**
   * Returns builtin + user presets combined.
   * @returns {Array}
   */
  getAllPresets() {
    return [...builtinPresets, ...this.getUserPresets()];
  }

  /**
   * Returns the ID of the currently active preset, or null.
   * @returns {string|null}
   */
  getActivePresetId() {
    return localStorage.getItem(ACTIVE_PRESET_STORAGE_KEY) || null;
  }

  // ─── Save / Delete ───────────────────────────────────────────────────────────

  /**
   * Reads ALL relevant localStorage keys and returns them as a preset object.
   * @param {string} name  - Preset display name
   * @param {string} [icon] - Emoji icon (optional)
   * @returns {Object}
   */
  captureCurrentSettings(name, icon = '⭐') {
    const settings = {};
    PRESET_SETTINGS_KEYS.forEach(key => {
      const value = localStorage.getItem(key);
      if (value !== null) {
        settings[key] = value;
      }
    });
    forceMainFrameHeaderCollapsed(settings);

    return {
      id: `user-${Date.now()}`,
      name,
      icon,
      description: `Preset guardado el ${new Date().toLocaleDateString('es-ES')}`,
      isBuiltin: false,
      settings,
    };
  }

  /**
   * Saves a new user preset, then persists to localStorage.
   * @param {string} name
   * @param {string} [icon]
   * @returns {Object} The saved preset
   */
  saveCurrentAsPreset(name, icon = '⭐') {
    const preset = this.captureCurrentSettings(name, icon);
    const userPresets = this.getUserPresets();
    userPresets.push(preset);
    this._saveUserPresets(userPresets);
    this._notifyChange();
    return preset;
  }

  /**
   * Deletes a user preset by id. Built-in presets cannot be deleted.
   * @param {string} id
   */
  deleteUserPreset(id) {
    const userPresets = this.getUserPresets().filter(p => p.id !== id);
    this._saveUserPresets(userPresets);
    if (this.getActivePresetId() === id) {
      localStorage.removeItem(ACTIVE_PRESET_STORAGE_KEY);
    }
    this._notifyChange();
  }

  /**
   * Renames a user preset.
   * @param {string} id
   * @param {string} newName
   */
  renameUserPreset(id, newName) {
    const userPresets = this.getUserPresets().map(p =>
      p.id === id ? { ...p, name: newName } : p
    );
    this._saveUserPresets(userPresets);
    this._notifyChange();
  }

  /**
   * Overwrites the settings of an existing user preset with the current
   * localStorage values, keeping its name, icon and id intact.
   * @param {string} id
   */
  updateUserPreset(id) {
    const userPresets = this.getUserPresets();
    const index = userPresets.findIndex(p => p.id === id);
    if (index === -1) return;

    const existing = userPresets[index];
    const freshSettings = this.captureCurrentSettings(existing.name, existing.icon);

    userPresets[index] = {
      ...existing,
      settings: freshSettings.settings,
      description: `Actualizado el ${new Date().toLocaleDateString('es-ES')}`,
    };

    this._saveUserPresets(userPresets);
    this._notifyChange();
  }

  // ─── Apply ───────────────────────────────────────────────────────────────────

  /**
   * Applies all settings from a preset: writes to localStorage and fires all
   * necessary DOM events so React state, CSS variables, and xterm all update.
   * @param {Object} preset
   */
  applyPreset(preset) {
    if (!preset || !preset.settings) return Promise.resolve();

    const seq = (this._applySeq = (this._applySeq || 0) + 1);
    return preloadPresetAppearance(preset.settings)
      .catch(() => undefined)
      .then(() => {
        if (seq !== this._applySeq) return;
        this._commitPreset(preset);
      });
  }

  _commitPreset(preset) {
    themeManager.suppressThemeTransitions();
    clearSidebarSectionAppearance();
    unifyPresetTypography(preset.settings);
    forceMainFrameHeaderCollapsed(preset.settings);

    // 1. Reset ALL managed keys first, then apply the preset values.
    // Ensure uiFont and homeTabFont are synchronized if missing from preset
    if (preset.settings['sidebarFont'] && !preset.settings['uiFont']) {
      preset.settings['uiFont'] = preset.settings['sidebarFont'];
    }
    if (preset.settings['sidebarFont'] && !preset.settings['homeTabFont']) {
      preset.settings['homeTabFont'] = preset.settings['sidebarFont'];
    }

    // This ensures that keys present in a previous preset but absent in the new
    // one are cleared from localStorage (instead of staying from the old preset).
    PRESET_SETTINGS_KEYS.forEach(key => {
      // El estilo de ventana solo cambia si el preset lo declara.
      if (key === 'ui_layout' && !(key in preset.settings)) return;
      if (!(key in preset.settings)) {
        localStorage.removeItem(key);
      }
    });

    Object.entries(normalizeTreeSettings(preset.settings)).forEach(([key, value]) => {
      if (value !== null && value !== undefined && value !== '') {
        localStorage.setItem(key, value);
      } else {
        localStorage.removeItem(key);
      }
    });

    // Track whether UI font color comes from a preset vs user custom.
    // Preset-sourced overrides should NOT stick when the user changes UI theme manually.
    try {
      const presetSidebarColor = preset.settings['uiFontColor'] || preset.settings['sidebarFontColor'];
      if (presetSidebarColor) {
        localStorage.setItem('uiFontColor', presetSidebarColor);
        localStorage.setItem('sidebarFontColor', presetSidebarColor);
        localStorage.setItem('sidebarFontColorSource', 'preset');
      } else {
        localStorage.removeItem('uiFontColor');
        localStorage.removeItem('sidebarFontColorSource');
      }
    } catch { }

    // 2. Mark this preset as active
    localStorage.setItem(ACTIVE_PRESET_STORAGE_KEY, preset.id);

    // 3. Confirmar layout antes del tema: la titlebar no debe pintar vars nuevas
    // con la clase del estilo anterior.
    const windowLayout = preset.settings['ui_layout'];
    if (windowLayout) {
      applyUILayoutFromStorage();
    }

    // 4. Apply UI theme via ThemeManager (handles CSS custom properties + animations)
    const uiTheme = preset.settings['ui_theme'];
    if (uiTheme && themeManager) {
      themeManager.applyTheme(uiTheme, {
        source: 'preset',
        preserveSidebarFontColor: true,
        skipTransition: true
      });
      localStorage.setItem('ui_theme', uiTheme);
    }

    // 5. Apply status bar theme via StatusBarThemeManager
    const statusBarTheme = preset.settings['basicapp_statusbar_theme'];
    if (statusBarTheme && statusBarThemeManager) {
      statusBarThemeManager.applyTheme(statusBarTheme);
    }

    // 6. Apply tab theme and layout (también se reaplica al final tras theme-changed)
    const tabTheme = preset.settings['nodeterm_tab_theme'];
    const tabLayout = preset.settings['nodeterm_tab_layout'];
    if (tabTheme) {
      applyTabTheme(tabTheme);
    }
    if (tabLayout) {
      applyTabLayout(tabLayout);
    }

    if (windowLayout) {
      themeManager.refreshTitlebarForCurrentLayout();
      // applyUILayoutFromStorage ya confirmó la clase si el CSS estaba listo.
      window.dispatchEvent(new Event('layout-changed'));
    }

    // 7. Fire global events so all React components re-read from localStorage

    // General settings-updated event (triggers useThemeManagement.updateThemesFromSync)
    window.dispatchEvent(new CustomEvent('settings-updated', {
      detail: { source: 'preset' }
    }));

    // UI theme change (updates uiTheme state in useThemeManagement)
    window.dispatchEvent(new CustomEvent('theme-changed', {
      detail: { source: 'preset', themeName: uiTheme }
    }));

    // Icon theme change
    window.dispatchEvent(new Event('icon-theme-changed'));

    // Tab theme change
    if (tabTheme) {
      window.dispatchEvent(new CustomEvent('tab-theme-changed', { detail: tabTheme }));
    }

    // Tab layout change
    if (tabLayout) {
      window.dispatchEvent(new CustomEvent('tab-layout-changed', { detail: tabLayout }));
    }

    // Action bar icon theme change (iconos superiores de la sidebar)
    const actionBarIconTheme = preset.settings['actionBarIconTheme'];
    if (actionBarIconTheme) {
      window.dispatchEvent(new CustomEvent('action-bar-icon-theme-changed', {
        detail: { theme: actionBarIconTheme }
      }));
    }

    // Terminal theme change (SSH)
    const terminalTheme = preset.settings['basicapp_terminal_theme'];
    if (terminalTheme) {
      window.dispatchEvent(new CustomEvent('terminal-theme-changed', {
        detail: { theme: terminalTheme, terminalType: 'ssh' }
      }));
    }

    // UI Typography change (sidebar / titlebar / chrome)
    const effectiveUiFont = preset.settings['uiFont'] || preset.settings['sidebarFont'];
    const effectiveUiSize = preset.settings['uiFontSize'] || preset.settings['sidebarFontSize'];
    if (effectiveUiFont) {
      applyAppTypography({
        uiFont: effectiveUiFont,
        uiFontSize: effectiveUiSize,
        sidebarFont: preset.settings['sidebarFont'],
        sidebarFontSize: preset.settings['sidebarFontSize'],
        explorerFont: preset.settings['explorerFont'],
        explorerFontSize: preset.settings['explorerFontSize']
      });
      readyBundledFontFamily(effectiveUiFont, effectiveUiSize || 14)
        .catch(() => undefined)
        .finally(() => {
          window.dispatchEvent(new CustomEvent('ui-font-changed', { detail: { font: effectiveUiFont } }));
        });
    }

    // Terminal fonts: esperar a que la cara esté lista y notificar SSH/local/Docker
    const sshFont = preset.settings.basicapp_terminal_font_family || preset.settings.basicapp_font_family;
    const localFont = preset.settings.basicapp_local_terminal_font_family || sshFont;
    const dockerFont = preset.settings.nodeterm_docker_font_family || localFont;
    const sshSize = preset.settings.basicapp_terminal_font_size || preset.settings.basicapp_font_size;
    const localSize = preset.settings.basicapp_local_terminal_font_size || sshSize;
    const dockerSize = preset.settings.nodeterm_docker_font_size || localSize;
    const notifyTerminalFonts = () => {
      if (sshFont) {
        window.dispatchEvent(new CustomEvent('terminal-font-changed', {
          detail: {
            fontFamily: sshFont,
            fontSize: sshSize != null ? Number(sshSize) : undefined,
            terminalType: 'ssh'
          }
        }));
      }
      if (localFont) {
        window.dispatchEvent(new CustomEvent('terminal-font-changed', {
          detail: {
            fontFamily: localFont,
            fontSize: localSize != null ? Number(localSize) : undefined,
            terminalType: 'local'
          }
        }));
      }
      if (dockerFont) {
        window.dispatchEvent(new CustomEvent('terminal-font-changed', {
          detail: {
            fontFamily: dockerFont,
            fontSize: dockerSize != null ? Number(dockerSize) : undefined,
            terminalType: 'docker'
          }
        }));
      }
    };
    readyTerminalFontFamily(localFont || sshFont, localSize || sshSize || 14)
      .catch(() => undefined)
      .finally(notifyTerminalFonts);

    this._notifyChange();

    // 7. Reaplicar tema/layout de pestañas al final: theme-changed / settings-updated
    // pueden haber vuelto a inyectar vars del tema UI encima.
    if (tabTheme) {
      localStorage.setItem('nodeterm_tab_theme', tabTheme);
      applyTabTheme(tabTheme);
      window.dispatchEvent(new CustomEvent('tab-theme-changed', { detail: tabTheme }));
    }
    if (tabLayout) {
      localStorage.setItem('nodeterm_tab_layout', tabLayout);
      applyTabLayout(tabLayout);
      window.dispatchEvent(new CustomEvent('tab-layout-changed', { detail: tabLayout }));
    }
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        if (tabTheme) applyTabTheme(tabTheme);
        if (tabLayout) applyTabLayout(tabLayout);
      });
    }

    // 8. Force an immediate sync to app-data.json so that any deleted keys
    // (e.g. sidebarFontColor cleared when switching presets) are persisted
    // before the user can restart the app. The debounced sync (2s) is too slow.
    // forceSync() resets the change-detection snapshot to guarantee the write.
    try {
      localStorageSyncService.forceSync();
    } catch { }
  }

  // ─── Listeners ───────────────────────────────────────────────────────────────

  /**
   * Subscribe to preset list changes (add/delete/apply).
   * @param {Function} fn
   * @returns {Function} Unsubscribe function
   */
  subscribe(fn) {
    this._listeners.push(fn);
    return () => {
      this._listeners = this._listeners.filter(l => l !== fn);
    };
  }

  // ─── Private ─────────────────────────────────────────────────────────────────

  _saveUserPresets(presets) {
    try {
      localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(presets));
    } catch (e) {
      console.error('[PresetManager] Error saving user presets:', e);
    }
  }

  _notifyChange() {
    this._listeners.forEach(fn => {
      try { fn(); } catch { }
    });
  }
}

export const presetManager = new PresetManager();
