import React, { useState, useEffect, useRef, useCallback } from 'react';
import ReactDOM from 'react-dom';
import appIcon from '../assets/app-icon.png';
import { ensureIconTheme } from '../themes/icon-themes';
import { useTranslation } from '../i18n/hooks/useTranslation';
import { themeManager } from '../utils/themeManager';
import { appConfirm } from './ui/AppConfirm';
import Icon from './ui/Icon';
import TitleBarUpdateButton from './TitleBarUpdateButton';
import TitleBarSearch from './TitleBarSearch';
import VaultSelector from './vault/VaultSelector';
import {
  getLocalizedUiLayoutOptions,
  getCurrentUILayoutId,
  setUILayout,
} from '../utils/appearanceLayout';
import { getCurrentTerminalFrameStyle } from '../utils/terminalFrameStyle';
import { STORAGE_KEYS } from '../utils/constants';
import { getPlatformDefaultTerminalType } from '../utils/defaultLocalTerminal';
import { presetManager } from '../utils/presetManager';
import { requestAppExit } from '../utils/appMenuUtils';
import UiLayoutStyleOption from './UiLayoutStyleOption';
import PresetStyleOption from './PresetStyleOption';

const TitleBarIconButton = ({
  title,
  onClick,
  active = false,
  danger = false,
  className = '',
  children,
}) => (
  <button
    type="button"
    title={title}
    aria-label={title}
    aria-pressed={active || undefined}
    className={`title-bar-icon-btn${active ? ' is-active' : ''}${danger ? ' is-danger' : ''}${className ? ` ${className}` : ''}`}
    onClick={onClick}
  >
    {children}
  </button>
);

/* Layout Cursor-like / VS Code / Antigravity: trazo fino y limpio */
const LAYOUT_STROKE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.1,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
};

const IconSidebarLeft = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <rect x="2" y="2" width="12" height="12" rx="1.5" {...LAYOUT_STROKE} />
    <path d="M5.5 2v12" {...LAYOUT_STROKE} />
    <rect x="2" y="2" width="3.5" height="12" rx="1.5" fill="currentColor" stroke="none" opacity="0.6" />
  </svg>
);

const IconSidebarRight = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <rect x="2" y="2" width="12" height="12" rx="1.5" {...LAYOUT_STROKE} />
    <path d="M10.5 2v12" {...LAYOUT_STROKE} />
    <rect x="10.5" y="2" width="3.5" height="12" rx="1.5" fill="currentColor" stroke="none" opacity="0.6" />
  </svg>
);

const IconPanel = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <rect x="2" y="2" width="12" height="12" rx="1.5" {...LAYOUT_STROKE} />
    <path d="M2 10.5h12" {...LAYOUT_STROKE} />
    <rect x="2" y="10.5" width="12" height="3.5" rx="1.5" fill="currentColor" stroke="none" opacity="0.6" />
  </svg>
);

const IconSearch = () => (
  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="6.5" cy="6.5" r="4.25" />
    <path d="M9.8 9.8L13.8 13.8" />
  </svg>
);

const IconQuickNote = () => (
  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 2.2h6.1L12 5.1V7" />
    <path d="M9.1 2.2V5.1H12" />
    <path d="M3 2.2A.8.8 0 0 0 2.2 3v10a.8.8 0 0 0 .8.8H7.6" />
    <path d="M4.8 7.2h4.4M4.8 9.6h2.6" />
    <path d="M9 13.9 13.2 9.7l1.35 1.35-4.2 4.2H9v-1.35z" />
  </svg>
);

const IconQuickShell = () => (
  <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
    <rect x="1.5" y="2" width="13" height="12" rx="1.5" {...LAYOUT_STROKE} strokeWidth={1.25} />
    <path d="M4.2 6.1 6.6 8 4.2 9.9" {...LAYOUT_STROKE} strokeWidth={1.35} />
    <path d="M7.6 10h4.2" {...LAYOUT_STROKE} strokeWidth={1.35} />
  </svg>
);

const IconMinimal = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <rect x="2" y="2" width="12" height="12" rx="1.5" {...LAYOUT_STROKE} />
    <rect x="4.5" y="4.5" width="7" height="7" rx="1" fill="currentColor" stroke="none" opacity="0.55" />
  </svg>
);

const IconFrameHeader = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <rect x="2" y="2" width="12" height="12" rx="1.5" {...LAYOUT_STROKE} />
    <path d="M2 5.5h12" {...LAYOUT_STROKE} />
    <rect x="2" y="2" width="12" height="3.5" rx="1.5" fill="currentColor" stroke="none" opacity="0.6" />
  </svg>
);

const IconStatusBar = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <rect x="2" y="2" width="12" height="12" rx="1.5" {...LAYOUT_STROKE} />
    <path d="M2 12.5h12" {...LAYOUT_STROKE} />
    <rect x="2" y="12.5" width="12" height="1.5" rx="0" fill="currentColor" stroke="none" opacity="0.8" />
  </svg>
);

const IconTitleBar = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <rect x="2" y="2" width="12" height="12" rx="1.5" {...LAYOUT_STROKE} />
    <path d="M2 5h12" {...LAYOUT_STROKE} />
    <rect x="2" y="2" width="12" height="3" rx="1.5" fill="currentColor" stroke="none" opacity="0.6" />
  </svg>
);

const IconLayout = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <rect x="1.5" y="1.5" width="5" height="13" rx="1.2" {...LAYOUT_STROKE} />
    <rect x="8.5" y="1.5" width="6" height="5.5" rx="1.2" {...LAYOUT_STROKE} />
    <rect x="8.5" y="9" width="6" height="5.5" rx="1.2" {...LAYOUT_STROKE} />
  </svg>
);

const IconEye = ({ off = false }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M1.6 8s2.3-3.6 6.4-3.6S14.4 8 14.4 8s-2.3 3.6-6.4 3.6S1.6 8 1.6 8z" {...LAYOUT_STROKE} />
    <circle cx="8" cy="8" r="1.6" {...LAYOUT_STROKE} />
    {off ? <path d="M3.2 12.8 L12.8 3.2" {...LAYOUT_STROKE} /> : null}
  </svg>
);

const LayoutViewRow = ({ icon, label, shortcut, visible, onClick }) => (
  <button
    type="button"
    role="menuitemcheckbox"
    aria-checked={visible}
    className={`title-bar-views-item${visible ? '' : ' is-off'}`}
    onClick={onClick}
  >
    <span className="title-bar-views-leading">
      {icon}
      <span className="title-bar-views-label">{label}</span>
    </span>
    <span className="title-bar-views-shortcut">{shortcut || ''}</span>
    <span className={`title-bar-views-eye${visible ? '' : ' is-off'}`} aria-hidden="true">
      <IconEye off={!visible} />
    </span>
  </button>
);

const TitleBar = ({
  sidebarFilter,
  setSidebarFilter,
  allNodes,
  onOpenSSHConnection,
  onOpenRdpConnection,
  onOpenVncConnection,
  onShowImportDialog,
  onShowExportDialog,
  onShowImportExportDialog,
  onShowImportWizard,
  onOpenImportWithSource,
  onQuickImportFromSource,
  iconTheme = 'material',
  openEditSSHDialog,
  openEditRdpDialog,
  expandedKeys,
  masterKey,
  needsUnlock = false,
  needsMasterKeySetup = false,
  secureStorage,
  onToggleTitleBar,
  sidebarCollapsed = false,
  sidebarVisible = true,
  isMinimalMode = false,
  tabBarCollapsed = false,
  sidebarCallbacksRef,
  visibleVaultIds,
  onToggleVault,
  onRequestUnlockVault,
  onRequestCreateVault,
  hasOpenSessions = false,
}) => {
  // Hook de internacionalización
  const { t } = useTranslation('common');
  const { t: tHome } = useTranslation('home');

  const [isMaximized, setIsMaximized] = useState(false);
  const layoutBtnRef = useRef(null);
  const [layoutPopoverOpen, setLayoutPopoverOpen] = useState(false);
  const [layoutPopoverTab, setLayoutPopoverTab] = useState('views');
  const [currentUiLayout, setCurrentUiLayout] = useState(() => getCurrentUILayoutId());
  const [currentFrameStyle, setCurrentFrameStyle] = useState(() => getCurrentTerminalFrameStyle());
  const [activePresetId, setActivePresetId] = useState(() => presetManager.getActivePresetId());
  const [layoutPresets, setLayoutPresets] = useState(() => presetManager.getAllPresets());

  const [mainFrameHeaderCollapsed, setMainFrameHeaderCollapsed] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.MAIN_FRAME_HEADER_START_COLLAPSED);
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  const [statusBarVisible, setStatusBarVisible] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.HOME_TAB_STATUS_BAR_VISIBLE) !== 'false';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const handleHeader = (e) => {
      if (typeof e.detail?.collapsed === 'boolean') {
        setMainFrameHeaderCollapsed(e.detail.collapsed);
      }
    };
    window.addEventListener('main-frame-header-visibility-changed', handleHeader);
    return () => window.removeEventListener('main-frame-header-visibility-changed', handleHeader);
  }, []);

  useEffect(() => {
    const handleStatusbar = (e) => {
      if (typeof e.detail?.visible === 'boolean') {
        setStatusBarVisible(e.detail.visible);
      }
    };
    const handleStorage = (e) => {
      if (e.key === STORAGE_KEYS.HOME_TAB_STATUS_BAR_VISIBLE) {
        setStatusBarVisible(e.newValue !== 'false');
      }
    };
    window.addEventListener('statusbar-visibility-changed', handleStatusbar);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('statusbar-visibility-changed', handleStatusbar);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const handleToggleStatusBar = useCallback(() => {
    const next = !statusBarVisible;
    setStatusBarVisible(next);
    try {
      localStorage.setItem(STORAGE_KEYS.HOME_TAB_STATUS_BAR_VISIBLE, String(next));
    } catch {}
    window.dispatchEvent(new CustomEvent('statusbar-visibility-changed', { detail: { visible: next } }));
  }, [statusBarVisible]);

  useEffect(() => {
    const syncLayout = () => setCurrentUiLayout(getCurrentUILayoutId());
    window.addEventListener('settings-updated', syncLayout);
    return () => window.removeEventListener('settings-updated', syncLayout);
  }, []);

  const handleSelectUiLayout = useCallback((layoutId) => {
    setUILayout(layoutId);
    setCurrentUiLayout(layoutId);
    setLayoutPopoverOpen(false);
  }, []);

  useEffect(() => {
    const syncFrame = (e) => {
      const style = e?.detail?.style || getCurrentTerminalFrameStyle();
      setCurrentFrameStyle(style);
    };
    window.addEventListener('terminal-frame-style-changed', syncFrame);
    window.addEventListener('settings-updated', syncFrame);
    return () => {
      window.removeEventListener('terminal-frame-style-changed', syncFrame);
      window.removeEventListener('settings-updated', syncFrame);
    };
  }, []);

  useEffect(() => {
    const refreshPresets = () => {
      setActivePresetId(presetManager.getActivePresetId());
      setLayoutPresets(presetManager.getAllPresets());
    };
    return presetManager.subscribe(refreshPresets);
  }, []);

  useEffect(() => {
    if (!layoutPopoverOpen) return;
    const onDown = (e) => {
      if (layoutBtnRef.current?.contains(e.target)) return;
      if (e.target?.closest?.('.title-bar-layout-popover')) return;
      setLayoutPopoverOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setLayoutPopoverOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [layoutPopoverOpen]);

  const handleSelectPreset = useCallback((preset) => {
    presetManager.applyPreset(preset);
    setActivePresetId(preset.id);
    setLayoutPopoverOpen(false);
  }, []);

  useEffect(() => {
    ensureIconTheme(iconTheme);
  }, [iconTheme]);



  // Banner para detectar cambios en fuentes vinculadas (usuario inicia revalidación bajo demanda)
  const [importBanner, setImportBanner] = useState(null);

  // Sincronizar titlebar al montar y tras cambio de tema o estilo de apariencia
  useEffect(() => {
    const syncTitlebarColors = () => themeManager.refreshTitlebarForCurrentLayout();
    syncTitlebarColors();
    window.addEventListener('theme-changed', syncTitlebarColors);
    window.addEventListener('layout-changed', syncTitlebarColors);
    return () => {
      window.removeEventListener('theme-changed', syncTitlebarColors);
      window.removeEventListener('layout-changed', syncTitlebarColors);
    };
  }, []);

  // Sincronizar el estado de maximizado de la ventana al redimensionar (con debounce para evitar inundación de IPC)
  useEffect(() => {
    let debounceTimeout = null;
    const handleResize = () => {
      if (debounceTimeout) clearTimeout(debounceTimeout);
      debounceTimeout = setTimeout(() => {
        if (window.electronAPI?.isMaximized) {
          window.electronAPI.isMaximized().then(maximized => {
            setIsMaximized(maximized);
          });
        }
      }, 150);
    };
    window.addEventListener('resize', handleResize);
    
    // Verificar estado inicial inmediatamente
    if (window.electronAPI?.isMaximized) {
      window.electronAPI.isMaximized().then(maximized => {
        setIsMaximized(maximized);
      });
    }
    
    return () => {
      window.removeEventListener('resize', handleResize);
      if (debounceTimeout) clearTimeout(debounceTimeout);
    };
  }, []);

  // Efecto para crear copos de nieve dinámicamente para el tema Winter Snowfall
  useEffect(() => {
    const titleBar = document.querySelector('.title-bar');
    if (!titleBar) return;

    // Verificar si el tema es winter-snowfall
    const checkAnimation = () => {
      const animation = titleBar.getAttribute('data-animation');
      return animation === 'winter-snowfall';
    };

    // Crear copos de nieve si el tema está activo
    if (checkAnimation()) {
      const snowflakes = [];

      // Crear 6 copos de nieve adicionales
      for (let i = 1; i <= 6; i++) {
        const snowflake = document.createElement('div');
        snowflake.className = `snowflake-${i}`;
        snowflake.textContent = '❄';
        titleBar.appendChild(snowflake);
        snowflakes.push(snowflake);
      }

      // Cleanup: remover copos cuando el componente se desmonte o cambie el tema
      return () => {
        snowflakes.forEach(snowflake => {
          if (snowflake.parentNode) {
            snowflake.parentNode.removeChild(snowflake);
          }
        });
      };
    }
  }, []);

  // Observer para detectar cambios en data-animation
  useEffect(() => {
    const titleBar = document.querySelector('.title-bar');
    if (!titleBar) return;

    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.type === 'attributes' && mutation.attributeName === 'data-animation') {
          const animation = titleBar.getAttribute('data-animation');

          // Limpiar elementos animados existentes
          const existingSnowflakes = titleBar.querySelectorAll('[class^="snowflake-"]');
          const existingRaindrops = titleBar.querySelectorAll('[class^="raindrop-"]');
          const existingLightning = titleBar.querySelectorAll('[class^="lightning-"]');
          const existingSand = titleBar.querySelectorAll('[class^="sand-"]');
          existingSnowflakes.forEach(el => el.remove());
          existingRaindrops.forEach(el => el.remove());
          existingLightning.forEach(el => el.remove());
          existingSand.forEach(el => el.remove());

          // Crear nuevos copos si es winter-snowfall
          if (animation === 'winter-snowfall') {
            // Verificar velocidad de animación
            const animSpeed = document.documentElement.getAttribute('data-ui-anim-speed') || 'normal';
            const maxSnowflakes = animSpeed === 'slow' ? 2 : (animSpeed === 'normal' ? 8 : 6); // Más copos en normal

            for (let i = 1; i <= maxSnowflakes; i++) {
              const snowflake = document.createElement('div');
              snowflake.className = `snowflake-${i}`;
              snowflake.textContent = '❄';
              titleBar.appendChild(snowflake);
            }
          }

          // Crear gotas de lluvia y relámpagos si es thunderstorm
          if (animation === 'thunderstorm') {
            // Verificar velocidad de animación
            const animSpeed = document.documentElement.getAttribute('data-ui-anim-speed') || 'normal';
            const maxRaindrops = animSpeed === 'slow' ? 4 : (animSpeed === 'normal' ? 16 : 12); // Más gotas en normal
            const maxLightning = animSpeed === 'slow' ? 1 : (animSpeed === 'normal' ? 3 : 2); // Más rayos en normal

            // Crear gotas de lluvia
            for (let i = 1; i <= maxRaindrops; i++) {
              const raindrop = document.createElement('div');
              raindrop.className = `raindrop-${i}`;
              raindrop.textContent = '💧';
              titleBar.appendChild(raindrop);
            }

            // Crear rayos visibles
            for (let i = 1; i <= maxLightning; i++) {
              const lightning = document.createElement('div');
              lightning.className = `lightning-${i}`;
              lightning.textContent = '⚡';
              titleBar.appendChild(lightning);
            }
          }

          // Crear partículas de arena si es desert-storm
          if (animation === 'desert-storm') {
            // Verificar velocidad de animación
            const animSpeed = document.documentElement.getAttribute('data-ui-anim-speed') || 'normal';
            const maxSand = animSpeed === 'slow' ? 5 : (animSpeed === 'normal' ? 20 : 15); // Más partículas en normal

            for (let i = 1; i <= maxSand; i++) {
              const sand = document.createElement('div');
              sand.className = `sand-${i}`;
              sand.textContent = '•';
              titleBar.appendChild(sand);
            }
          }
        }
      });
    });

    observer.observe(titleBar, {
      attributes: true,
      attributeFilter: ['data-animation']
    });

    return () => observer.disconnect();
  }, []);
  const [bannerTime, setBannerTime] = useState(null);
  useEffect(() => {
    const handler = (e) => {
      const { source, hasChange } = e.detail || {};
      if (!source) return;
      // Mostrar banner solo si hay cambio confirmado
      if (hasChange === true) {
        setImportBanner({ fileName: source?.fileName, source });
        setBannerTime(new Date());
      }
    };
    window.addEventListener('import-source:poll', handler);
    return () => window.removeEventListener('import-source:poll', handler);
  }, []);

  const handleRecheckImportSource = async (source) => {
    try {
      // Intento directo: si tenemos ruta guardada, comparar hash y ofrecer actualizar
      const filePath = source?.filePath;
      if (!filePath) {
        window.dispatchEvent(new CustomEvent('open-settings-tab', { detail: { mainTab: 'importar-exportar' } }));
        setImportBanner(null);
        return;
      }
      const info = await window.electron?.import?.getFileInfo?.(filePath);
      if (!info?.ok) {
        window.dispatchEvent(new CustomEvent('open-settings-tab', { detail: { mainTab: 'importar-exportar' } }));
        setImportBanner(null);
        return;
      }
      const hashRes = await window.electron?.import?.getFileHash?.(filePath);
      if (!hashRes?.ok) {
        window.dispatchEvent(new CustomEvent('open-settings-tab', { detail: { mainTab: 'importar-exportar' } }));
        setImportBanner(null);
        return;
      }
      const changed = hashRes.hash && source.fileHash && hashRes.hash !== source.fileHash;
      if (changed) {
        // Abrir Configuracion -> Importar/Exportar para aplicar con opciones
        window.dispatchEvent(new CustomEvent('open-settings-tab', { detail: { mainTab: 'importar-exportar' } }));
      } else {
        window.toast?.current?.show?.({
          severity: 'info',
          summary: tHome('titleBar.noChanges'),
          detail: tHome('titleBar.noChangesDetail'),
          life: 2600
        });
      }
      setImportBanner(null);
    } catch (err) {
      console.error('Error revalidando fuente de importación:', err);
    }
  };

  const handleMinimize = () => {
    window.electronAPI?.minimize && window.electronAPI.minimize();
  };
  const handleMaximizeRestore = () => {
    if (isMaximized) {
      window.electronAPI?.unmaximize && window.electronAPI.unmaximize();
      setIsMaximized(false);
    } else {
      window.electronAPI?.maximize && window.electronAPI.maximize();
      setIsMaximized(true);
    }
  };
  const handleClose = () => {
    if (hasOpenSessions) {
      requestAppExit(t);
      return;
    }
    window.electronAPI?.close && window.electronAPI.close();
  };

  const frameStyleClass = String(currentFrameStyle || 'default').replace(/[^a-z0-9-]/g, '') || 'default';

  return (
    <div
      className={`title-bar title-bar-frame title-bar-frame-${frameStyleClass}`}
      style={{
        height: 36,
        minHeight: 36,
        maxHeight: 36,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        background: 'var(--ui-titlebar-accent, #1976d2)',
        boxShadow: 'none',
        padding: '0 6px',
        userSelect: 'none',
        WebkitAppRegion: 'drag',
        zIndex: 1000,
        position: 'relative',
        border: '1px solid var(--ui-titlebar-border, rgba(255,255,255,0.14))',
        borderBottom: 'none',
        boxSizing: 'border-box',
        borderRadius: 10,
        margin: '8px 6px 0 6px',
        overflow: 'hidden'
      }}
    >
      {importBanner && (
        <div style={{
          position: 'absolute',
          top: 34,
          left: '50%',
          transform: 'translateX(-50%)',
          background: 'var(--surface-card, #2b2f33)',
          border: '1px solid var(--surface-border, #3a3f44)',
          color: 'var(--text-color, #e0e0e0)',
          padding: '6px 10px',
          borderRadius: 6,
          fontSize: 12,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          zIndex: 2000
        }}>
          <span>Detectado cambio en “{importBanner.fileName}”. {bannerTime ? `(${bannerTime.toLocaleTimeString()})` : ''}</span>
          <button
            onClick={() => { if (onQuickImportFromSource) onQuickImportFromSource(importBanner.source); setImportBanner(null); }}
            style={{
              background: 'var(--primary-color, #1976d2)',
              color: 'var(--primary-color-text, #fff)',
              border: 'none',
              padding: '4px 8px',
              borderRadius: 4,
              cursor: 'pointer',
              fontSize: 12
            }}
          >{t('appMenu.updateNow')}</button>
          <button
            onClick={() => {
              if (onOpenImportWithSource) onOpenImportWithSource(importBanner.source);
              setImportBanner(null);
            }}
            style={{
              background: 'transparent',
              color: 'var(--primary-color, #1976d2)',
              border: '1px solid var(--primary-color, #1976d2)',
              padding: '3px 8px',
              borderRadius: 4,
              cursor: 'pointer',
              fontSize: 12
            }}
          >Revisar</button>
          <button
            onClick={() => setImportBanner(null)}
            style={{
              background: 'transparent',
              color: 'var(--text-color-secondary, #a0a0a0)',
              border: 'none',
              padding: '2px 6px',
              borderRadius: 4,
              cursor: 'pointer',
              fontSize: 12
            }}
          >Ignorar</button>
        </div>
      )}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          height: '100%',
          gap: 6,
          WebkitAppRegion: 'no-drag',
          flexShrink: 0,
          zIndex: 2
        }}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          style={{
            width: 18,
            height: 18,
            marginRight: 6,
            marginLeft: 8,
            display: 'flex',
            alignItems: 'center'
          }}
        >
          <g fill="var(--ui-titlebar-text, #fff)">
            {/* Símbolo > de prompt */}
            <path d="M7 8 L11 12 L7 16" stroke="var(--ui-titlebar-text, #fff)" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            {/* Línea de comando _ */}
            <rect x="13" y="15" width="5" height="1.5" rx="0.75" className="title-cursor-blink" />
          </g>
        </svg>
        <span style={{ fontWeight: 600, fontSize: 12, color: 'var(--ui-titlebar-text, #fff)', letterSpacing: 0.1, lineHeight: '18px', display: 'flex', alignItems: 'center', height: 18, marginTop: '2px' }}>NodeTerm</span>
      </div>
      {/* Centrado óptico respecto a la ventana, no al hueco entre left/right */}
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: 0,
          bottom: 0,
          transform: 'translateX(-50%)',
          display: 'flex',
          alignItems: 'center',
          WebkitAppRegion: 'no-drag',
          zIndex: 1,
          pointerEvents: 'none'
        }}
      >
        <div style={{ pointerEvents: 'auto' }}>
          <TitleBarSearch
            sidebarFilter={sidebarFilter}
            setSidebarFilter={setSidebarFilter}
            allNodes={allNodes}
            masterKey={masterKey}
            secureStorage={secureStorage}
            onOpenSSHConnection={onOpenSSHConnection}
            onOpenRdpConnection={onOpenRdpConnection}
            onOpenVncConnection={onOpenVncConnection}
            openEditSSHDialog={openEditSSHDialog}
            openEditRdpDialog={openEditRdpDialog}
            sidebarCallbacksRef={sidebarCallbacksRef}
          />
        </div>
      </div>
      <div style={{ flex: 1, minWidth: 0 }} aria-hidden="true" />
      <div className="title-bar-actions">
        <div className="title-bar-action-group">
          <TitleBarIconButton
            title={t('quickNotes.newNote', 'Nueva nota rápida')}
            onClick={() => {
              window.dispatchEvent(new CustomEvent('documents-sidebar:new-quick-note'));
            }}
          >
            <IconQuickNote />
          </TitleBarIconButton>
          <TitleBarIconButton
            title={t('quickShell.newTerminal', 'Nueva shell local')}
            onClick={() => {
              const terminalType = localStorage.getItem(STORAGE_KEYS.DEFAULT_LOCAL_TERMINAL)
                || getPlatformDefaultTerminalType();
              window.dispatchEvent(new CustomEvent('create-local-terminal', {
                detail: { terminalType, openAsTab: true }
              }));
            }}
          >
            <IconQuickShell />
          </TitleBarIconButton>
        </div>

        <div className="title-bar-action-sep" aria-hidden="true" />

        <VaultSelector
          visibleVaultIds={visibleVaultIds}
          onToggleVault={onToggleVault}
          onRequestUnlock={onRequestUnlockVault}
          onRequestCreate={onRequestCreateVault}
          masterKey={masterKey}
          needsUnlock={needsUnlock}
          needsMasterKeySetup={needsMasterKeySetup}
        />

        <div className="title-bar-action-group">
          <div ref={layoutBtnRef} style={{ display: 'inline-flex' }}>
            <TitleBarIconButton
              title={tHome('titleBar.customizeLayout')}
              active={layoutPopoverOpen}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setLayoutPopoverOpen((open) => {
                  if (!open) setLayoutPopoverTab('views');
                  return !open;
                });
              }}
            >
              <IconLayout />
            </TitleBarIconButton>
          </div>

          <TitleBarIconButton
            title={sidebarCollapsed ? tHome('titleBar.expandSidebar') : tHome('titleBar.collapseSidebar')}
            active={sidebarCollapsed}
            onClick={() => {
              if (!sidebarVisible) {
                window.dispatchEvent(new CustomEvent('expand-sidebar'));
                return;
              }
              window.dispatchEvent(new CustomEvent('toggle-sidebar-collapse'));
            }}
          >
            <IconSidebarLeft />
          </TitleBarIconButton>

          <TitleBarIconButton
            title={tabBarCollapsed ? tHome('titleBar.showTabBar') : tHome('titleBar.hideTabBar')}
            active={tabBarCollapsed}
            onClick={() => {
              window.dispatchEvent(new CustomEvent('toggle-tabbar'));
            }}
          >
            <IconFrameHeader />
          </TitleBarIconButton>

          <TitleBarIconButton
            title={!sidebarVisible ? tHome('titleBar.showSidebar') : tHome('titleBar.hideSidebar')}
            active={!sidebarVisible}
            onClick={() => {
              window.dispatchEvent(new CustomEvent('toggle-sidebar'));
            }}
          >
            <IconSidebarRight />
          </TitleBarIconButton>

          <TitleBarIconButton
            title={tHome('titleBar.search')}
            onClick={() => {
              window.dispatchEvent(new CustomEvent('open-command-palette'));
            }}
          >
            <IconSearch />
          </TitleBarIconButton>

          {layoutPopoverOpen && layoutBtnRef.current && ReactDOM.createPortal(
            (() => {
              const rect = layoutBtnRef.current.getBoundingClientRect();
              const isViewsTab = layoutPopoverTab === 'views';
              const isLayoutTab = layoutPopoverTab === 'layout';
              const isPresetsTab = layoutPopoverTab === 'presets';
              const POPOVER_HEIGHT = isViewsTab ? 420 : Math.min(window.innerHeight * 0.7, 420) + 44;
              const openUp = window.innerHeight - rect.bottom < POPOVER_HEIGHT;
              return (
                <div
                  className={`title-bar-layout-popover${isViewsTab ? ' is-views' : isLayoutTab ? ' is-layout' : ' is-presets'}`}
                  style={{
                    top: openUp ? Math.max(8, rect.top - POPOVER_HEIGHT - 4) : rect.bottom + 4,
                    right: Math.max(8, window.innerWidth - rect.right),
                  }}
                  role="menu"
                >
                  <div className="title-bar-layout-popover-tabs" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isViewsTab}
                      className={`title-bar-layout-popover-tab${isViewsTab ? ' is-active' : ''}`}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setLayoutPopoverTab('views');
                      }}
                    >
                      {tHome('titleBar.views')}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isLayoutTab}
                      className={`title-bar-layout-popover-tab${isLayoutTab ? ' is-active' : ''}`}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setLayoutPopoverTab('layout');
                      }}
                    >
                      {tHome('titleBar.styles')}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isPresetsTab}
                      className={`title-bar-layout-popover-tab${isPresetsTab ? ' is-active' : ''}`}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setLayoutPopoverTab('presets');
                      }}
                    >
                      {tHome('titleBar.presets')}
                    </button>
                  </div>
                  {isPresetsTab ? (
                    <div className="title-bar-layout-popover-list" role="none">
                      {layoutPresets.map((preset) => (
                        <PresetStyleOption
                          key={preset.id}
                          preset={preset}
                          selected={activePresetId === preset.id}
                          onSelect={handleSelectPreset}
                        />
                      ))}
                    </div>
                  ) : isLayoutTab ? (
                    <div className="title-bar-layout-popover-list" role="none">
                      {getLocalizedUiLayoutOptions().map((opt) => (
                        <UiLayoutStyleOption
                          key={opt.id}
                          option={opt}
                          selected={currentUiLayout === opt.id}
                          onSelect={handleSelectUiLayout}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="title-bar-views-menu" role="none">
                      <div className="title-bar-views-section-label">{tHome('titleBar.visibility')}</div>
                      <LayoutViewRow
                        icon={<IconSidebarLeft />}
                        label={tHome('titleBar.mainSidebar')}
                        shortcut="Ctrl+B"
                        visible={sidebarVisible}
                        onClick={() => {
                          window.dispatchEvent(new CustomEvent('toggle-sidebar'));
                        }}
                      />
                      <LayoutViewRow
                        icon={<IconSidebarRight />}
                        label={tHome('titleBar.iconOnlySidebar')}
                        visible={sidebarVisible && sidebarCollapsed}
                        onClick={() => {
                          if (!sidebarVisible) {
                            window.dispatchEvent(new CustomEvent('expand-sidebar'));
                          } else {
                            window.dispatchEvent(new CustomEvent('toggle-sidebar-collapse'));
                          }
                        }}
                      />
                      <LayoutViewRow
                        icon={<IconPanel />}
                        label={tHome('titleBar.tabBar')}
                        visible={!tabBarCollapsed}
                        onClick={() => {
                          window.dispatchEvent(new CustomEvent('toggle-tabbar'));
                        }}
                      />
                      <LayoutViewRow
                        icon={<IconFrameHeader />}
                        label={tHome('titleBar.terminalFrameHeader')}
                        visible={!mainFrameHeaderCollapsed}
                        onClick={() => {
                          window.dispatchEvent(new CustomEvent('toggle-main-frame-header'));
                        }}
                      />
                      <LayoutViewRow
                        icon={<IconStatusBar />}
                        label={tHome('titleBar.statusBar')}
                        visible={statusBarVisible}
                        onClick={handleToggleStatusBar}
                      />
                      <LayoutViewRow
                        icon={<IconTitleBar />}
                        label={tHome('titleBar.titleBar')}
                        visible
                        onClick={() => {
                          if (typeof onToggleTitleBar === 'function') {
                            onToggleTitleBar();
                          } else {
                            window.dispatchEvent(new CustomEvent('toggle-titlebar'));
                          }
                          setLayoutPopoverOpen(false);
                        }}
                      />
                      <LayoutViewRow
                        icon={<IconMinimal />}
                        label={tHome('titleBar.minimalMode')}
                        shortcut="Ctrl+Shift+M"
                        visible={isMinimalMode}
                        onClick={() => {
                          window.dispatchEvent(new CustomEvent('toggle-minimal-mode'));
                        }}
                      />
                    </div>
                  )}
                </div>
              );
            })(),
            document.body
          )}
        </div>

        <div className="title-bar-action-sep" aria-hidden="true" />

        <div className="title-bar-action-group">
          <TitleBarIconButton
            title={tHome('titleBar.themeAndTabs')}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              const anchor = event.currentTarget;
              window.dispatchEvent(new CustomEvent('open-appearance-quick-panel', {
                detail: { anchor }
              }));
            }}
          >
            <i className="pi pi-cog" />
          </TitleBarIconButton>
        </div>

        <TitleBarUpdateButton />

        <div className="title-bar-action-sep" aria-hidden="true" />

        <div className="title-bar-action-group">
          <TitleBarIconButton title={tHome('titleBar.minimize')} onClick={handleMinimize}>
            <svg width="12" height="12" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
              <rect x="3" y="6.5" width="8" height="1.7" rx="0.85" />
            </svg>
          </TitleBarIconButton>
          <TitleBarIconButton
            title={isMaximized ? tHome('titleBar.restore') : tHome('titleBar.maximize')}
            onClick={handleMaximizeRestore}
          >
            {isMaximized ? (
              <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true">
                <path d="M4.5 4.5v-2h7v7h-2M2.5 4.5h7v7h-7z" fill="none" stroke="currentColor" strokeWidth="1.2" />
              </svg>
            ) : (
              <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true">
                <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.2" />
              </svg>
            )}
          </TitleBarIconButton>
          <TitleBarIconButton title={tHome('titleBar.close')} danger onClick={handleClose}>
            <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true">
              <line x1="4" y1="4" x2="10" y2="10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              <line x1="10" y1="4" x2="4" y2="10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </TitleBarIconButton>
        </div>
      </div>
    </div>
  );
};

export default TitleBar; 