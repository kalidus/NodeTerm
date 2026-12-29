// Polyfill para runtime de webpack / dependencias que esperan `global` en el renderer
if (typeof globalThis !== 'undefined' && typeof globalThis.global === 'undefined') {
  globalThis.global = globalThis;
}

import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './components/App';
import TabHostApp from './components/TabHostApp';
import DetachedShell from './components/DetachedShell';
import { markStartup } from './utils/startup-renderer-profiler';
import { applyFirstRunHomeTabDefaults, migrateMainFrameHeaderCollapsed } from './utils/homeTabDefaults';
import { applyUILayoutFromStorage } from './utils/appearanceLayout';
import { applySidebarTypographyCssVariables, migratePersistedFonts } from './utils/sidebarFontStack';
import { applyUiFontColor, readPersistedUiFontColor } from './utils/themeManager';
import { applyLiteEffectsFromStorage, bindWindowHiddenAnimationPause } from './utils/uiLiteEffects';

markStartup('index.js evaluado');

import { ensureStartupAppearanceCss } from './utils/deferredAppStyles';
import { uiThemes } from './themes/ui-themes';

const loadPrimeFlex = () => import('primeflex/primeflex.css').catch(() => {});
const loadLocalFonts = () => import('./styles/fonts.css').catch(() => {});
const warmSettingsUi = () => Promise.all([
  import('./styles/components/ui/settings-page.css'),
  import('./components/SettingsSidebar')
]).catch(() => {});
const warmFrameSkins = () => import('./styles/components/terminal-frame-skins.css').catch(() => {});
// Prime sync: trees (conexiones/notas/pass/tools) need it on first paint — no FOUC gate
import 'primereact/resources/themes/lara-light-indigo/theme.css';
import 'primereact/resources/primereact.min.css';
import 'primeicons/primeicons.css';
import './styles/base/base.css'; // Importamos la nueva base de estilos
import './styles/tokens/tokens.css'; // Design tokens (--nt-*) — sistema de diseño común
import PrimeReact from 'primereact/api';

// Configuración global de PrimeReact para evitar errores de overlays
if (typeof window !== 'undefined') {
  // Asegurar que PrimeReact esté definido
  if (!window.PrimeReact) {
    window.PrimeReact = {};
  }

  // Configuración para evitar errores de overlays
  window.PrimeReact = {
    ...window.PrimeReact,
    hideOverlaysOnDocumentScrolling: true,
    autoZIndex: true,
    zIndex: {
      modal: 1100,
      overlay: 1000,
      menu: 1000,
      tooltip: 1100
    },
    // Configuraciones adicionales para evitar errores
    ripple: false,
    inputStyle: 'outlined',
    locale: (typeof navigator !== 'undefined' && String(navigator.language || '').toLowerCase().startsWith('es')) ? 'es' : 'en'
  };

  // Configuración adicional para overlays
  window.PrimeReact.overlayOptions = {
    hideOverlaysOnDocumentScrolling: true,
    autoZIndex: true
  };
}

// Custom styles — shell sync. Los paneles secundarios cargan su CSS al abrirse.
import './styles/shell.css';
import './styles/layout/layouts.css';
// Arranque: Inter, Plus Jakarta Sans, JetBrains Mono, Fira Code y Victor Mono. El resto entra en idle.
import './styles/fonts-core.css';
// El ❯ del prompt tiene que estar registrado antes de abrir un terminal.
import './styles/terminal-prompt-font.css';
import { preloadPromptFont } from './utils/resolveTerminalFontFamily';

// Aplicar tema mínimo lo antes posible: evita destello blanco
const applyEarlyBootTheme = () => {
  try {
    const saved = localStorage.getItem('ui_theme');
    // Detectar preferencia oscura del sistema
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;

    // Lista de temas claros conocidos (sincronizada con ThemeManager)
    const lightThemes = ['Light', 'Solarized Light', 'Silver'];

    // Determinar si es tema claro
    let isLight = false;
    if (saved) {
      isLight = lightThemes.includes(saved);
    } else {
      isLight = !prefersDark;
    }

    const root = document.documentElement;
    // Asignar atributos de velocidad para animaciones antes del render
    const ANIM_SPEED_KEY = 'nodeterm_ui_anim_speed';
    const animSpeed = localStorage.getItem(ANIM_SPEED_KEY) || 'normal';
    root.setAttribute('data-ui-anim-speed', animSpeed);
    root.setAttribute('data-tab-anim-speed', localStorage.getItem('nodeterm_tab_anim_speed') || animSpeed);
    const tabMotion = localStorage.getItem('nodeterm_tab_reduced_motion');
    if (tabMotion === 'true' || tabMotion === 'false') {
      root.setAttribute('data-tab-reduced-motion', tabMotion);
    }
    applyLiteEffectsFromStorage();
    bindWindowHiddenAnimationPause();

    // Fondo base acorde para evitar flash (blanco o oscuro)
    // Esto debe coincidir con el color de fondo del tema para ser imperceptible
    document.body.style.backgroundColor = isLight ? '#ffffff' : '#0e1116';

    applyUILayoutFromStorage();
    const savedTheme = uiThemes[localStorage.getItem('ui_theme')];
    ensureStartupAppearanceCss({
      layoutId: localStorage.getItem('ui_layout') || 'unified',
      theme: savedTheme,
      tabLayoutId: localStorage.getItem('nodeterm_tab_layout') || 'default',
      frameStyle: localStorage.getItem('nodeterm_terminal_frame_style') || 'default',
      homeFrameStyle: localStorage.getItem('nodeterm_home_frame_style') || ''
    }).catch((err) => {
      console.warn('[Index] CSS de apariencia de arranque:', err);
    });

    try {
      migratePersistedFonts();
      const uiFont = localStorage.getItem('uiFont');
      const uiFontSize = localStorage.getItem('uiFontSize');
      const sidebarFont = localStorage.getItem('sidebarFont');
      const sidebarFontSize = localStorage.getItem('sidebarFontSize');
      const explorerFont = localStorage.getItem('explorerFont');
      const explorerFontSize = localStorage.getItem('explorerFontSize');
      applySidebarTypographyCssVariables({
        uiFont: uiFont || sidebarFont || explorerFont || undefined,
        uiFontSize: uiFontSize ? parseFloat(uiFontSize) : undefined,
        sidebarFont: sidebarFont || undefined,
        sidebarFontSize: sidebarFontSize ? parseFloat(sidebarFontSize) : undefined,
        explorerFont: explorerFont || undefined,
        explorerFontSize: explorerFontSize ? parseFloat(explorerFontSize) : undefined
      });
      applyUiFontColor(readPersistedUiFontColor());
    } catch { /* ignore */ }
  } catch { }
};
applyEarlyBootTheme();

// Habilitar el modo "ripple" para los componentes de PrimeReact
PrimeReact.ripple = true;

// Claves mínimas en arranque (defaults solo si faltan, sin importar presets pesados)
const initializeGlobalThemes = () => {
  try {
    const hasUITheme = localStorage.getItem('ui_theme');
    const hasStatusBarTheme = localStorage.getItem('basicapp_statusbar_theme');
    const hasTabTheme = localStorage.getItem('nodeterm_tab_theme');
    const hasTerminalTheme = localStorage.getItem('basicapp_terminal_theme');
    const hasIconTheme = localStorage.getItem('iconTheme');
    const hasIconThemeSidebar = localStorage.getItem('iconThemeSidebar');
    const hasPowerShellTheme = localStorage.getItem('localPowerShellTheme');
    const hasPowerShellStatusBarTheme = localStorage.getItem('localPowerShellStatusBarTheme');
    const hasLinuxTerminalTheme = localStorage.getItem('localLinuxTerminalTheme');

    const isSecondaryInstance =
      typeof window !== 'undefined' && window.electron?.isSecondaryInstance === true;

    // Antes de React: presets antiguos no deben reabrir el marco superior
    migrateMainFrameHeaderCollapsed();
    import('./utils/iconThemeColor').then(({ migrateRemovedIconThemeSettings }) => {
      migrateRemovedIconThemeSettings();
    }).catch(() => {});

    if (!hasUITheme && !isSecondaryInstance) {
      applyFirstRunHomeTabDefaults();
      // Primer arranque: preset completo en idle (no bloquear root.render)
      const applyFirstRunPreset = () => {
        import('./utils/presetManager').then(({ presetManager }) => {
          import('./themes/presets/index').then(({ builtinPresets }) => {
            const proOcean = builtinPresets.find(p => p.id === 'pro-ocean');
            if (proOcean) {
              presetManager.applyPreset(proOcean);
            } else {
              localStorage.setItem('ui_theme', 'Pro Ocean');
            }
            markStartup('preset Pro Ocean aplicado (idle)');
          });
        }).catch((err) => {
          console.warn('[THEME] Error aplicando preset inicial:', err);
          localStorage.setItem('ui_theme', 'Pro Ocean');
        });
      };
      if (typeof requestIdleCallback === 'function') {
        requestIdleCallback(applyFirstRunPreset, { timeout: 2000 });
      } else {
        setTimeout(applyFirstRunPreset, 0);
      }
    } else {
      // Solo aplicar defaults individuales si ya existe un tema (no es el primer arranque)
      // pero faltan algunas claves específicas.
      if (!hasStatusBarTheme) {
        console.log('[THEME] Aplicando tema status bar por defecto...');
        localStorage.setItem('basicapp_statusbar_theme', 'Night Owl');
      }

      if (!hasTabTheme) {
        console.log('[THEME] Aplicando tema tabs por defecto...');
        localStorage.setItem('nodeterm_tab_theme', 'nord');
      }

      if (!hasTerminalTheme) {
        console.log('[THEME] Aplicando tema terminal por defecto...');
        localStorage.setItem('basicapp_terminal_theme', 'Night Owl');
      }

      if (!hasIconTheme) {
        console.log('[THEME] Aplicando tema iconos por defecto...');
        localStorage.setItem('iconTheme', 'nord');
      }

      if (!hasIconThemeSidebar) {
        console.log('[THEME] Aplicando tema iconos sidebar por defecto...');
        localStorage.setItem('iconThemeSidebar', 'nord');
      }

      if (!hasPowerShellTheme) {
        console.log('[THEME] Aplicando tema PowerShell por defecto...');
        localStorage.setItem('localPowerShellTheme', 'Night Owl');
      }

      if (!hasPowerShellStatusBarTheme) {
        console.log('[THEME] Aplicando tema PowerShell Status Bar por defecto...');
        localStorage.setItem('localPowerShellStatusBarTheme', 'Night Owl');
      }

      if (!hasLinuxTerminalTheme) {
        console.log('[THEME] Aplicando tema Linux Terminal por defecto...');
        localStorage.setItem('localLinuxTerminalTheme', 'Night Owl');
      }
    }


    // Inicializar velocidad de animaciones globalmente
    const ANIM_SPEED_KEY = 'nodeterm_ui_anim_speed';
    const hasAnimSpeed = localStorage.getItem(ANIM_SPEED_KEY);
    if (!hasAnimSpeed) {
      console.log('[THEME] Aplicando velocidad de animaciones por defecto...');
      localStorage.setItem(ANIM_SPEED_KEY, 'normal');
    }

    // Establecer velocidad de animaciones en el DOM inmediatamente
    const animSpeed = localStorage.getItem(ANIM_SPEED_KEY) || 'normal';
    document.documentElement.setAttribute('data-ui-anim-speed', animSpeed);

  } catch (error) {
    console.error('[THEME] Error en inicialización global:', error);
  }
};

import localStorageSyncService from './services/LocalStorageSyncService';

const container = document.getElementById('root');
const root = createRoot(container);

const readHostRole = () => {
  try {
    const from = (raw) => new URLSearchParams(String(raw || '').replace(/^[?#]/, ''));
    const search = from(window.location.search);
    const hash = from(window.location.hash);
    return {
      role: search.get('nodetermRole') || hash.get('nodetermRole'),
      tabKey: search.get('tabKey') || hash.get('tabKey')
    };
  } catch (_) {
    return { role: null, tabKey: null };
  }
};

const hideBootSplash = () => {
  const splash = document.getElementById('boot-splash');
  if (splash) splash.style.display = 'none';
};

const paintApp = () => {
  applyEarlyBootTheme();
  initializeGlobalThemes();
  const { role, tabKey } = readHostRole();
  if (role === 'tab' && tabKey) {
    hideBootSplash();
    root.render(<TabHostApp tabKey={tabKey} />);
  } else if (role === 'shell') {
    hideBootSplash();
    root.render(<DetachedShell />);
  } else root.render(<App />);
  markStartup('React root.render');
  preloadPromptFont();

  // La ventana sigue oculta. app:renderer-ready sale de App cuando el shell real está pintado.
  requestAnimationFrame(() => {
    if (window.electron && window.electron.platform) {
      document.documentElement.classList.add(`platform-${window.electron.platform}`);
    }
    const idleCss = (fn, timeout) => {
      if (typeof requestIdleCallback === 'function') {
        requestIdleCallback(fn, { timeout });
        return;
      }
      setTimeout(fn, 0);
    };
    idleCss(warmSettingsUi, 0);
    idleCss(warmFrameSkins, 1500);
    idleCss(loadPrimeFlex, 3000);
    idleCss(loadLocalFonts, 3500);
  });
};

const scheduleIdle = (fn) => {
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(fn, { timeout: 2500 });
    return;
  }
  setTimeout(fn, 0);
};

const initAndRender = async () => {
  markStartup('initAndRender inicio');
  const { role } = readHostRole();
  if (role === 'tab' || role === 'shell') {
    try {
      const { whenLayoutCssReady } = await import('./utils/appearanceLayout');
      await whenLayoutCssReady();
    } catch (err) {
      console.warn('[Index] CSS de distribución en ventana secundaria:', err);
    }
    paintApp();
    return;
  }
  const isSecondary = window.electron?.isSecondaryInstance === true;

  if (isSecondary) {
    try {
      await localStorageSyncService.initialize();
    } catch (err) {
      console.warn('[Index] Error en sincronizacion inicial:', err);
    }
    paintApp();
    return;
  }

  paintApp();
  scheduleIdle(() => {
    localStorageSyncService.initialize().catch((err) => {
      console.warn('[Index] Error en sincronizacion diferida:', err);
    });
  });
};

initAndRender();