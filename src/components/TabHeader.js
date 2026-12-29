import React, { useState, useEffect, useMemo } from 'react';
import { Button } from 'primereact/button';
import { FaWindows, FaUbuntu, FaLinux, FaRedhat, FaCentos, FaFedora } from 'react-icons/fa';
import { SiDebian, SiDocker } from 'react-icons/si';
import DistroIcon from './DistroIcon';
import AIClientBrandIcon from './AIClientBrandIcon';
import {
  DefaultHomeTabIcon,
  DEFAULT_HOME_TAB_ICON_KEY,
  getHomeTabIconKey,
  loadHomeTabIconCatalog
} from '../themes/homeTabIconSelection';
import { iconThemes, ensureIconTheme, onIconThemeLoaded } from '../themes/icon-themes';
import { resolveRemovedIconThemeId } from '../utils/iconThemeColor';
import { SSHIconRenderer, SSHIconPresets } from './SSHIconSelector';
import { themeManager } from '../utils/themeManager';
import { uiThemes } from '../themes/ui-themes';
import { isHomeButtonLocked as readHomeButtonLocked } from '../utils/homeTabDefaults';
import { getUiFontSizePx } from '../utils/sidebarFontStack';
import { isSecretEntry } from '../services/terminalAgentState';
import NodeTermAppIcon from './NodeTermAppIcon';
import { useTranslation } from '../i18n/hooks/useTranslation';

/** tabIds SSH de una pestaña terminal o de las hojas de un split */
function collectTabTerminalIds(tab) {
  if (!tab) return [];
  if (tab.type === 'terminal') return tab.key ? [tab.key] : [];
  if (tab.type !== 'split') return [];

  const walk = (node) => {
    if (!node) return [];
    if (node.key && !node.first && !node.second) return [node.key];
    const ids = [];
    if (node.first) ids.push(...walk(node.first));
    if (node.second) ids.push(...walk(node.second));
    if (Array.isArray(node.terminals)) {
      ids.push(...node.terminals.map((t) => t && t.key).filter(Boolean));
    }
    if (node.leftTerminal && node.leftTerminal.key) ids.push(node.leftTerminal.key);
    if (node.rightTerminal && node.rightTerminal.key) ids.push(node.rightTerminal.key);
    return ids;
  };
  return walk(tab);
}

const TabHeader = React.memo(({
  // Props básicas de PrimeReact
  className,
  onClick,
  onKeyDown,
  leftIcon,
  rightIcon,
  style,
  selected,

  // Props específicas de la pestaña
  tab,
  idx,
  groupColor,
  groupName,

  // Estados de drag & drop
  isDragging,
  isDragOver,
  dragStartTimer,
  draggedTabIndex,

  // Props de iconos
  tabDistros,

  // Event handlers
  onTabClick,
  onTabDragStart,
  onTabDragOver,
  onTabDragLeave,
  onTabDrop,
  onTabDragEnd,
  onTabContextMenu,
  onTabClose,
  isDraggable = false
}) => {
  const { t } = useTranslation('session');
  const isHomeTab = tab.type === 'home';
  const isPtyTab = tab && (tab.type === 'terminal' || tab.type === 'local-terminal' || tab.type === 'docker');
  const [homeIconVersion, setHomeIconVersion] = useState(0);
  const [homeIconNode, setHomeIconNode] = useState(() => <DefaultHomeTabIcon size={22} />);
  const [themeVersion, setThemeVersion] = useState(0);
  const [sidebarIconThemeVersion, setSidebarIconThemeVersion] = useState(0);
  const [currentTabLayout, setCurrentTabLayout] = useState(() =>
    document.documentElement.getAttribute('data-tab-layout') || localStorage.getItem('nodeterm_tab_layout') || 'default'
  );
  // Verificar si el botón de inicio está bloqueado
  const [isHomeButtonLocked, setIsHomeButtonLocked] = useState(readHomeButtonLocked);
  const [secretEntryActive, setSecretEntryActive] = useState(false);
  const isTermiusLayout = currentTabLayout === 'termius';

  // Escuchar cambios en el icono de inicio y bloqueo
  useEffect(() => {
    const handleHomeIconChange = () => {
      setHomeIconVersion(v => v + 1);
    };

    const handleSettingsUpdate = () => {
      setIsHomeButtonLocked(readHomeButtonLocked());
    };

    const handleTabLayoutChange = (e) => {
      const next = e?.detail || document.documentElement.getAttribute('data-tab-layout') || 'default';
      setCurrentTabLayout(next);
    };

    window.addEventListener('home-icon-changed', handleHomeIconChange);
    // Escuchar tanto evento de sync como evento nativo de storage
    window.addEventListener('settings-updated', handleSettingsUpdate);
    window.addEventListener('storage', handleSettingsUpdate);
    window.addEventListener('tab-layout-changed', handleTabLayoutChange);

    return () => {
      window.removeEventListener('home-icon-changed', handleHomeIconChange);
      window.removeEventListener('settings-updated', handleSettingsUpdate);
      window.removeEventListener('storage', handleSettingsUpdate);
      window.removeEventListener('tab-layout-changed', handleTabLayoutChange);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const key = getHomeTabIconKey();
    if (key === DEFAULT_HOME_TAB_ICON_KEY) {
      setHomeIconNode(<DefaultHomeTabIcon size={22} />);
      return undefined;
    }
    loadHomeTabIconCatalog()
      .then(({ homeTabIcons }) => {
        if (cancelled) return;
        const iconData = homeTabIcons[key] || homeTabIcons[DEFAULT_HOME_TAB_ICON_KEY];
        setHomeIconNode(iconData ? iconData.icon(22) : <DefaultHomeTabIcon size={22} />);
      })
      .catch(() => {
        if (!cancelled) setHomeIconNode(<DefaultHomeTabIcon size={22} />);
      });
    return () => {
      cancelled = true;
    };
  }, [homeIconVersion]);

  // Candado: modo contraseña en terminal simple o en cualquier hoja de un split
  useEffect(() => {
    if (!tab || (tab.type !== 'terminal' && tab.type !== 'split')) {
      setSecretEntryActive(false);
      return undefined;
    }
    const ids = new Set(collectTabTerminalIds(tab));
    if (ids.size === 0) {
      setSecretEntryActive(false);
      return undefined;
    }

    const activeSecrets = new Set();
    ids.forEach((id) => {
      if (isSecretEntry(id)) activeSecrets.add(id);
    });
    setSecretEntryActive(activeSecrets.size > 0);

    const onAgentState = (e) => {
      const { terminalId, state } = e.detail || {};
      if (!ids.has(terminalId)) return;
      if (state && state.secretEntry) activeSecrets.add(terminalId);
      else activeSecrets.delete(terminalId);
      setSecretEntryActive(activeSecrets.size > 0);
    };
    window.addEventListener('nodeterm-agent-terminal-state', onAgentState);
    return () => window.removeEventListener('nodeterm-agent-terminal-state', onAgentState);
  }, [tab]);

  // Escuchar cambios en el tema
  useEffect(() => {
    const handleThemeChange = () => {
      setThemeVersion(v => v + 1);
    };
    window.addEventListener('theme-changed', handleThemeChange);
    return () => window.removeEventListener('theme-changed', handleThemeChange);
  }, []);

  // Escuchar cambios del tema de iconos de la sidebar (+ carga lazy del pack SVG)
  useEffect(() => {
    const handleSidebarIconThemeUpdate = () => {
      try {
        ensureIconTheme(resolveRemovedIconThemeId(localStorage.getItem('iconThemeSidebar') || 'nord', 'sidebar'));
      } catch (_) {
        ensureIconTheme('nord');
      }
      setSidebarIconThemeVersion(v => v + 1);
    };

    handleSidebarIconThemeUpdate();
    const unsub = onIconThemeLoaded(() => setSidebarIconThemeVersion((v) => v + 1));
    window.addEventListener('settings-updated', handleSidebarIconThemeUpdate);
    window.addEventListener('storage', handleSidebarIconThemeUpdate);

    return () => {
      unsub();
      window.removeEventListener('settings-updated', handleSidebarIconThemeUpdate);
      window.removeEventListener('storage', handleSidebarIconThemeUpdate);
    };
  }, []);

  // Obtener datos del tema actual
  const { primaryColor, isDarkTheme, currentTheme } = useMemo(() => {
    const theme = themeManager.getCurrentTheme() || uiThemes['Light'];
    const primary =
      theme.colors?.buttonPrimary ||
      theme.colors?.primaryColor ||
      '#2196f3';

    const bg = theme.colors?.contentBackground || theme.colors?.sidebarBackground || '#1e1e1e';
    const isDark =
      theme.type === 'dark' ||
      (theme.name && /dark|nord|dracula|one dark|midnight|matrix/i.test(theme.name)) ||
      (() => {
        // Heurística simple de brillo para detectar temas oscuros
        if (!bg.startsWith('#')) return true;
        const hex = bg.replace('#', '');
        const r = parseInt(hex.substring(0, 2), 16) || 0;
        const g = parseInt(hex.substring(2, 4), 16) || 0;
        const b = parseInt(hex.substring(4, 6), 16) || 0;
        const brightness = (r * 299 + g * 587 + b * 114) / 1000;
        return brightness < 140;
      })();

    return {
      primaryColor: primary,
      isDarkTheme: isDark,
      currentTheme: theme
    };
  }, [themeVersion]);

  // Estilos de bordes estables para evitar advertencias de React sobre propiedades en conflicto
  const borderStyles = useMemo(() => {
    if (isDragOver) {
      return {
        borderTop: 'none',
        borderRight: 'none',
        borderBottom: 'none',
        borderLeft: '3px solid var(--primary-color)'
      };
    }
    if (isHomeTab && !selected) {
      return {
        borderTop: '1px solid transparent',
        borderRight: '1px solid transparent',
        borderBottom: '1px solid transparent',
        borderLeft: '1px solid transparent'
      };
    }
    return {
      borderTop: 'none',
      borderRight: 'none',
      borderBottom: 'none',
      borderLeft: 'none'
    };
  }, [isDragOver, isHomeTab, selected]);

  // Estilos especiales para la pestaña Home
  const homeTabStyles = useMemo(() => {
    if (!isHomeTab || isTermiusLayout) return {};

    if (selected) {
      // Dejar que el CSS maneje el estilo activo para que sea idéntico a las otras pestañas
      return {};
    }

    // En temas oscuros usamos un fondo algo más claro para que el botón Home
    // siempre tenga contraste suficiente con la barra.
    const idleBackground = isDarkTheme
      ? 'rgba(255,255,255,0.10)'
      : 'rgba(0,0,0,0.03)';

    const idleColor = currentTheme.colors?.tabText || (isDarkTheme ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.65)');

    return {
      background: idleBackground,
      color: idleColor,
      borderRadius: 999,
      boxShadow: 'none'
    };
  }, [isHomeTab, isTermiusLayout, selected, isDarkTheme, currentTheme]);

  // Función para obtener colores según la categoría (igual que en NodeTermStatus)
  const getColorForCategory = (category) => {
    const colorMap = {
      'ubuntu': '#E95420',
      'debian': '#A81D33',
      'kali': '#557C94',
      'alpine': '#0D597F',
      'opensuse': '#73BA25',
      'fedora': '#294172',
      'centos': '#262577',
      'default': '#8ae234'
    };
    return colorMap[category] || colorMap.default;
  };

  // Función para obtener el icono de terminal local (igual que en NodeTermStatus)
  const getLocalTerminalIcon = (tab) => {
    const terminalType = tab.terminalType || '';
    const distroInfo = tab.distroInfo;
    const label = (tab.label || '').toLowerCase();

    const baseIconSize = getUiFontSizePx(14);

    // Si hay distroInfo, usar su categoría
    const category = distroInfo?.category || '';

    // PowerShell
    if (terminalType === 'powershell') {
      return <FaWindows style={{ fontSize: `${baseIconSize}px`, marginRight: '6px', color: '#0078D4', flexShrink: 0 }} />;
    }

    // AI CLIs (Claude, Codex, OpenCode)
    if (terminalType === 'claude') {
      return <AIClientBrandIcon tabType="claude" size={baseIconSize} style={{ marginRight: '6px', flexShrink: 0 }} />;
    }
    if (terminalType === 'codexcli') {
      return <AIClientBrandIcon tabType="codexcli" size={baseIconSize} style={{ marginRight: '6px', flexShrink: 0 }} />;
    }
    if (terminalType === 'antigravitycli') {
      return <AIClientBrandIcon tabType="antigravitycli" size={baseIconSize} style={{ marginRight: '6px', flexShrink: 0 }} />;
    }
    if (terminalType === 'hermescli') {
      return <AIClientBrandIcon tabType="hermescli" size={baseIconSize} style={{ marginRight: '6px', flexShrink: 0 }} />;
    }
    if (terminalType === 'opencode') {
      return <AIClientBrandIcon tabType="opencode" size={baseIconSize + 2} style={{ marginRight: '6px', flexShrink: 0 }} />;
    }

    // WSL genérico (sin distribución específica) - debe ser exactamente 'wsl' sin distroInfo
    // Usar el color primario del tema
    if (terminalType === 'wsl' && !distroInfo) {
      return <FaLinux style={{ fontSize: `${baseIconSize}px`, marginRight: '6px', color: primaryColor, flexShrink: 0 }} />;
    }

    // Ubuntu (por categoría, terminalType o nombre)
    if (category === 'ubuntu' || terminalType === 'ubuntu' || label.includes('ubuntu') || (terminalType.includes('ubuntu') && !terminalType.includes('kubuntu'))) {
      const isBasicUbuntu = !label.includes('24.04') && !label.includes('22.04') && !label.includes('20.04');
      const ubuntuColor = isBasicUbuntu ? '#FFFFFF' : (distroInfo?.color || getColorForCategory('ubuntu'));
      return <FaUbuntu style={{ fontSize: `${baseIconSize}px`, marginRight: '6px', color: ubuntuColor, flexShrink: 0 }} />;
    }

    // Debian
    if (category === 'debian' || label.includes('debian') || terminalType.includes('debian')) {
      return <SiDebian style={{ fontSize: `${baseIconSize}px`, marginRight: '6px', color: distroInfo?.color || getColorForCategory('debian'), flexShrink: 0 }} />;
    }

    // Kali Linux
    if (category === 'kali' || label.includes('kali') || terminalType.includes('kali')) {
      const kaliColor = distroInfo?.color || getColorForCategory('kali');
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width={baseIconSize}
          height={baseIconSize}
          viewBox="0 0 48 48"
          style={{
            display: 'inline-block',
            verticalAlign: 'middle',
            marginRight: '6px',
            flexShrink: 0
          }}
        >
          <path fill={kaliColor} d="M46.125,38.868c-0.192-0.815-0.481-1.618-0.919-2.346c-0.871-1.466-2.199-2.585-3.594-3.489 c-1.409-0.901-2.916-1.624-4.458-2.219c-2.953-1.141-2.81-1.103-4.803-1.814c-4.416-1.574-6.868-3.914-7.022-6.452 c-0.074-1.229,1.126-5.234,6.074-4.282c1.175,0.226,2.287,0.543,3.382,1.037c1.009,0.456,3.954,1.884,4.986,3.917v0 c0.078,0.897,0.394,1.244,1.656,1.84c0.949,0.448,1.907,0.935,1.993,2.039c0.005,0.06,0.051,0.109,0.131,0.121 c0.052,0,0.1-0.031,0.121-0.081c0.182-0.439,0.915-0.989,1.461-0.839c0.063,0.016,0.119-0.009,0.148-0.061 c0.03-0.052,0.02-0.116-0.021-0.158l-0.863-0.854c-0.311-0.31-0.651-0.721-0.939-1.249c-0.078-0.142-0.145-0.282-0.204-0.417 c-0.038-0.094-0.076-0.187-0.114-0.281c-0.724-1.895-2.073-3.925-3.465-5.24c-0.756-0.727-1.588-1.367-2.475-1.913 c-0.891-0.538-1.819-1.016-2.833-1.302l-0.074,0.256c0.947,0.327,1.833,0.849,2.662,1.419c0.828,0.579,1.593,1.243,2.273,1.979 c0.971,1.032,1.736,2.23,2.282,3.512l-1.993-2.477l0.055,0.858l-1.633-1.841l0.101,0.862l-1.586-1.279l0.136,0.584 c-0.357-0.236-3.525-1.496-5.106-2.09s-4.705-3.524-3.804-7.232c0,0-1.477-0.574-2.535-0.965c-1.043-0.376-2.09-0.717-3.14-1.046 c-2.1-0.658-4.212-1.258-6.335-1.818c-2.123-0.557-4.26-1.062-6.409-1.508c-2.15-0.441-4.312-0.834-6.5-1.053L2.722,3.319 C4.875,3.65,7,4.152,9.109,4.701c2.108,0.555,4.202,1.166,6.279,1.829c2.076,0.665,4.139,1.37,6.177,2.128 c1.018,0.379,2.033,0.769,3.027,1.188c0.211,0.088,0.426,0.18,0.641,0.272c-1.224-0.241-2.448-0.432-3.673-0.591 c-2.211-0.281-4.424-0.458-6.639-0.558c-2.214-0.1-4.43-0.116-6.642-0.034C6.068,9.021,3.856,9.194,1.674,9.568l0.043,0.304 c2.18-0.224,4.375-0.246,6.563-0.183c2.189,0.067,4.374,0.231,6.547,0.477c2.172,0.246,4.335,0.567,6.469,0.986 c1.316,0.261,2.624,0.564,3.903,0.921c-1.011-0.101-2.017-0.127-3.014-0.115c-1.977,0.03-3.926,0.247-5.848,0.574 c-1.922,0.33-3.818,0.773-5.675,1.346c-1.851,0.579-3.681,1.267-5.361,2.249l0.116,0.208c1.72-0.828,3.568-1.358,5.426-1.779 c1.862-0.414,3.751-0.698,5.644-0.868c1.891-0.168,3.792-0.224,5.663-0.101c1.664,0.11,3.317,0.363,4.83,0.849c0,0,0,0,0,0 c0.065,0.445,0.366,1.346,0.511,1.796c0,0,0,0,0,0c-4.255,1.957-4.794,5.477-4.446,7.365c0.409,2.214,2.011,3.902,3.904,4.995 c1.567,0.891,3.168,1.459,4.726,2.047c1.555,0.583,3.095,1.143,4.467,1.918c1.352,0.747,2.476,1.901,3.391,3.21 c1.837,2.638,2.572,5.964,2.792,9.245l0.365-0.01c0.008-3.323-0.47-6.802-2.252-9.812c-0.588-0.986-1.314-1.921-2.171-2.733 c0.992,0.384,1.961,0.818,2.887,1.333c1.373,0.779,2.667,1.749,3.548,3.051c0.444,0.647,0.755,1.375,0.983,2.133 c0.202,0.767,0.295,1.565,0.329,2.371h0.312C46.337,40.522,46.291,39.69,46.125,38.868z"></path>
        </svg>
      );
    }

    // Alpine, openSUSE - usar FaLinux
    if (category === 'alpine' || category === 'opensuse' || label.includes('alpine') || label.includes('opensuse') || label.includes('suse')) {
      return <FaLinux style={{ fontSize: `${baseIconSize}px`, marginRight: '6px', color: distroInfo?.color || getColorForCategory(category), flexShrink: 0 }} />;
    }

    // Fedora
    if (category === 'fedora' || label.includes('fedora')) {
      return <FaFedora style={{ fontSize: `${baseIconSize}px`, marginRight: '6px', color: distroInfo?.color || getColorForCategory('fedora'), flexShrink: 0 }} />;
    }

    // CentOS
    if (category === 'centos' || label.includes('centos')) {
      return <FaCentos style={{ fontSize: `${baseIconSize}px`, marginRight: '6px', color: distroInfo?.color || getColorForCategory('centos'), flexShrink: 0 }} />;
    }

    // RedHat
    if (category === 'redhat' || category === 'rhel' || label.includes('redhat') || label.includes('rhel')) {
      return <FaRedhat style={{ fontSize: `${baseIconSize}px`, marginRight: '6px', color: distroInfo?.color || getColorForCategory('redhat'), flexShrink: 0 }} />;
    }

    // NodeTerm (cygwin) — icono de la aplicación
    if (terminalType === 'cygwin' || label.includes('cygwin') || label.includes('nodeterm')) {
      return <NodeTermAppIcon size={baseIconSize} style={{ marginRight: '6px' }} />;
    }

    // Docker
    if (terminalType === 'docker' || label.includes('docker') || tab.type === 'docker') {
      return <SiDocker style={{ fontSize: `${baseIconSize}px`, marginRight: '6px', color: '#0db7ed', flexShrink: 0 }} />;
    }

    // Linux terminal genérico
    if (terminalType === 'linux-terminal') {
      return <FaLinux style={{ fontSize: `${baseIconSize}px`, marginRight: '6px', color: '#4fc3f7', flexShrink: 0 }} />;
    }

    // WSL con distribución específica (wsl-*)
    if (terminalType?.startsWith('wsl-')) {
      return <FaLinux style={{ fontSize: `${baseIconSize}px`, marginRight: '6px', color: primaryColor, flexShrink: 0 }} />;
    }

    // Fallback: icono genérico
    return <i className="pi pi-desktop" style={{ fontSize: `${baseIconSize}px`, marginRight: '6px', color: '#4fc3f7', flexShrink: 0 }}></i>;
  };

  const connectionTabIconSize = 19;
  const tabIconCommonStyle = {
    marginRight: '6px',
    flexShrink: 0,
    width: `${connectionTabIconSize}px`,
    height: `${connectionTabIconSize}px`,
    display: 'block'
  };

  const getSidebarThemeKey = () => {
    try {
      return resolveRemovedIconThemeId(localStorage.getItem('iconThemeSidebar') || 'nord', 'sidebar').toLowerCase();
    } catch {
      return 'nord';
    }
  };

  const getSidebarConnectionIcon = (connectionType) => {
    void sidebarIconThemeVersion;
    const sidebarThemeKey = getSidebarThemeKey();
    const themeIcons = iconThemes[sidebarThemeKey]?.icons || iconThemes['nord']?.icons || {};
    const SCALES = {
      material: 1.12,
      nord: 1.05,
      cyberpunk: 1.04,
      dracula: 1.08,
      solarized: 1.08,
      monokai: 1.08,
      onedark: 1.08,
      gruvbox: 1.06,
      atom: 1.05,
      vscode: 1.05,
      linea: 1.06,
      fluent: 1.0
    };

    const customIconId = tab?.customIcon;
    if (customIconId && customIconId !== 'default' && SSHIconPresets[customIconId.toUpperCase()]) {
      return (
        <SSHIconRenderer
          preset={SSHIconPresets[customIconId.toUpperCase()]}
          pixelSize={connectionTabIconSize}
        />
      );
    }

    const iconByType = {
      explorer: themeIcons.sftp || themeIcons.folderOpen || themeIcons.folder,
      rdp: themeIcons.rdp,
      'rdp-guacamole': themeIcons.rdp,
      vnc: themeIcons.vnc || themeIcons.rdp,
      'vnc-guacamole': themeIcons.vnc || themeIcons.rdp
    };

    const themedIcon = iconByType[connectionType];
    if (themedIcon) {
      const scale = SCALES[sidebarThemeKey] || 1.0;
      const finalSize = Math.round(connectionTabIconSize * scale);
      return React.cloneElement(themedIcon, {
        width: finalSize,
        height: finalSize,
        style: {
          ...(themedIcon.props?.style || {}),
          ...tabIconCommonStyle,
          width: `${finalSize}px`,
          height: `${finalSize}px`
        }
      });
    }

    return null;
  };

  return (
    <div
      className={`${className} ${isDragging ? 'tab-dragging' : ''} ${isDragOver ? 'tab-drop-zone' : ''}`}
      data-tab-type={tab.type}
      style={{
        ...style,
        ...(groupColor ? { '--tab-group-color': groupColor } : {}),
        display: 'flex',
        alignItems: 'center',
        justifyContent: (isHomeTab && !isTermiusLayout) ? 'center' : 'flex-start',
        maxWidth: (isHomeTab && !isTermiusLayout) ? '100%' : 'inherit',
        minWidth: (isHomeTab && !isTermiusLayout) ? '100%' : 'inherit',
        width: (isHomeTab && !isTermiusLayout) ? '100%' : 'inherit',
        opacity: isDragging ? 0.5 : 1,
        transition: 'opacity 0.2s, border-left 0.2s, box-shadow 0.2s, background 0.2s, border 0.2s',
        cursor: isDragging ? 'grabbing' : 'grab',
        WebkitAppRegion: isDraggable ? 'no-drag' : 'inherit',
        ...borderStyles,
        ...(homeTabStyles || {})
      }}
      onClick={(e) => {
        // Prevenir click si está en proceso de drag o hay un timer activo
        if (draggedTabIndex !== null || dragStartTimer !== null) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (onTabClick) {
          onTabClick(e);
        } else {
          onClick(e);
        }
      }}
      onKeyDown={onKeyDown}
      tabIndex={0}
      aria-selected={selected}
      role="tab"
      draggable="true"
      onDragStart={(e) => onTabDragStart && onTabDragStart(e, idx)}
      onDragOver={(e) => onTabDragOver && onTabDragOver(e, idx)}
      onDragLeave={onTabDragLeave}
      onDrop={(e) => onTabDrop && onTabDrop(e, idx)}
      onDragEnd={onTabDragEnd}
      onContextMenu={(e) => onTabContextMenu && onTabContextMenu(e, tab.key)}
      title={groupName ? t('terminal.tabGroupHint', { label: tab.label, group: groupName }) : t('terminal.tabDragHint')}
    >
      {leftIcon}

      {/* Icono específico para pestaña de inicio */}
      {tab.type === 'home' && (
        isTermiusLayout ? (
          <span className="termius-home-pill-content">
            <svg
              className="termius-workspace-icon"
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <rect x="2" y="2" width="5" height="5" rx="1.2" fill="currentColor" />
              <rect x="9" y="2" width="5" height="5" rx="1.2" fill="currentColor" opacity="0.85" />
              <rect x="2" y="9" width="5" height="5" rx="1.2" fill="currentColor" opacity="0.85" />
              <rect x="9" y="9" width="5" height="5" rx="2.5" fill="currentColor" />
            </svg>
            <span className="termius-home-label">Workspace</span>
          </span>
        ) : (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '100%',
              height: '100%',
              filter: isDarkTheme ? 'drop-shadow(0 0 4px rgba(0,0,0,0.85))' : 'none'
            }}
          >
            {homeIconNode}
          </span>
        )
      )}

      {!isHomeTab && (
        <span className="tab-header-icon-slot" style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>
          {/* Mostrar icono de distribución si está disponible para pestañas de terminal */}
          {tab.type === 'terminal' && tabDistros && tabDistros[tab.key] && (
            <span style={{ flexShrink: 0, display: 'flex', alignItems: 'center' }}>
              <DistroIcon distro={tabDistros[tab.key]} size={14} />
            </span>
          )}

          {/* Modo contraseña: prompt de secreto activo (terminal o cualquier panel del split) */}
          {(tab.type === 'terminal' || tab.type === 'split') && secretEntryActive && (
            <i
              className="pi pi-lock"
              title={t('terminal.passwordMode')}
              style={{
                fontSize: 'var(--ui-font-size, 12px)',
                marginRight: '4px',
                color: '#f59e0b',
                flexShrink: 0
              }}
            />
          )}

          {/* Icono específico para configuración */}
          {tab.type === 'settings' && (
            <i className="pi pi-cog" style={{ fontSize: 'var(--ui-font-size, 14px)', marginRight: '6px', color: primaryColor, flexShrink: 0 }}></i>
          )}

          {(tab.type === 'tools-hub' || tab.type === 'TOOLS_HUB') && (
            <i className="pi pi-wrench" style={{ fontSize: 'var(--ui-font-size, 14px)', marginRight: '6px', color: primaryColor, flexShrink: 0 }}></i>
          )}

          {/* Icono específico para splits */}
          {tab.type === 'split' && (
            <i className="pi pi-window-maximize" style={{ fontSize: 'var(--ui-font-size, 14px)', marginRight: '6px', color: '#007ad9', flexShrink: 0 }}></i>
          )}

          {/* Icono específico para exploradores */}
          {(tab.type === 'explorer' || tab.isExplorerInSSH) && (
            getSidebarConnectionIcon('explorer') ||
            <i className="pi pi-folder-open" style={{ fontSize: 'var(--ui-font-size, 14px)', marginRight: '6px', flexShrink: 0 }}></i>
          )}

          {/* Icono específico para pestañas RDP */}
          {tab.type === 'rdp' && (
            getSidebarConnectionIcon('rdp') ||
            <i className="pi pi-desktop" style={{ fontSize: 'var(--ui-font-size, 14px)', marginRight: '6px', color: '#007ad9', flexShrink: 0 }}></i>
          )}

          {/* Icono específico para pestañas RDP-Guacamole */}
          {tab.type === 'rdp-guacamole' && (
            getSidebarConnectionIcon('rdp-guacamole') ||
            <i className="pi pi-desktop" style={{ fontSize: 'var(--ui-font-size, 14px)', marginRight: '6px', color: '#ff6b35', flexShrink: 0 }}></i>
          )}

          {/* Icono específico para pestañas VNC-Guacamole */}
          {tab.type === 'vnc-guacamole' && (
            getSidebarConnectionIcon('vnc-guacamole') ||
            <i className="pi pi-desktop" style={{ fontSize: 'var(--ui-font-size, 14px)', marginRight: '6px', color: '#ff6b35', flexShrink: 0 }}></i>
          )}

          {/* Icono específico para pestañas Guacamole */}
          {tab.type === 'guacamole' && (
            <i className="pi pi-globe" style={{ fontSize: 'var(--ui-font-size, 14px)', marginRight: '6px', color: '#00C851', flexShrink: 0 }}></i>
          )}

          {/* Icono específico para terminales locales - usar misma lógica que NodeTermStatus */}
          {(tab.type === 'local-terminal' || tab.type === 'docker') && getLocalTerminalIcon(tab)}

          {/* Iconos de marca: clientes embebidos (logos oficiales) */}
          {tab.type === 'anything-llm' && (
            <AIClientBrandIcon tabType="anything-llm" size={getUiFontSizePx(14)} style={{ marginRight: '6px', flexShrink: 0 }} />
          )}
          {tab.type === 'openwebui' && (
            <AIClientBrandIcon tabType="openwebui" size={getUiFontSizePx(14)} style={{ marginRight: '6px', flexShrink: 0 }} />
          )}
          {tab.type === 'librechat' && (
            <AIClientBrandIcon tabType="librechat" size={getUiFontSizePx(14)} style={{ marginRight: '6px', flexShrink: 0 }} />
          )}
          {tab.type === 'agentzero' && (
            <AIClientBrandIcon tabType="agentzero" size={getUiFontSizePx(14)} style={{ marginRight: '6px', flexShrink: 0 }} />
          )}
          {tab.type === 'openclaw' && (
            <AIClientBrandIcon tabType="openclaw" size={getUiFontSizePx(14)} style={{ marginRight: '6px', flexShrink: 0 }} />
          )}
          {tab.type === 'open-notebook' && (
            <AIClientBrandIcon tabType="open-notebook" size={getUiFontSizePx(14)} style={{ marginRight: '6px', flexShrink: 0 }} />
          )}

          {tab.type === 'forensics' && (
            <i className="pi pi-search" style={{ fontSize: 'var(--ui-font-size, 14px)', marginRight: '6px', color: '#ef4444', flexShrink: 0 }}></i>
          )}

          {/* Icono específico para herramientas de red */}
          {tab.type === 'network-tool' && (() => {
            const toolsMap = {
              'ping': { icon: 'pi pi-clock', color: '#22c55e' },
              'traceroute': { icon: 'pi pi-sitemap', color: '#22c55e' },
              'port-scan': { icon: 'pi pi-th-large', color: '#f59e0b' },
              'network-scan': { icon: 'pi pi-globe', color: '#f59e0b' },
              'dns-lookup': { icon: 'pi pi-search-plus', color: '#3b82f6' },
              'reverse-dns': { icon: 'pi pi-replay', color: '#3b82f6' },
              'ssl-check': { icon: 'pi pi-lock', color: '#ef4444' },
              'http-headers': { icon: 'pi pi-file', color: '#ef4444' },
              'host-vuln-scan': { icon: 'pi pi-exclamation-triangle', color: '#ef4444' },
              'web-security-scan': { icon: 'pi pi-globe', color: '#ef4444' },
              'cvss-calculator': { icon: 'pi pi-chart-bar', color: '#ef4444' },
              'recent-vulns': { icon: 'pi pi-shield', color: '#ef4444' },
              'whois': { icon: 'pi pi-id-card', color: '#8b5cf6' },
              'subnet-calc': { icon: 'pi pi-calculator', color: '#8b5cf6' },
              'wake-on-lan': { icon: 'pi pi-power-off', color: '#8b5cf6' }
            };
            const tool = toolsMap[tab.toolId];
            const icon = tool ? tool.icon : 'pi pi-cog';
            const color = tool ? tool.color : '#8b5cf6';
            return <i className={icon} style={{ fontSize: 'var(--ui-font-size, 14px)', marginRight: '6px', color: color, flexShrink: 0 }}></i>;
          })()}
        </span>
      )}

      {/* Mostrar label solo si NO es pestaña de inicio (las pestañas de inicio nunca muestran texto) */}
      {!isHomeTab && (
        <span
          className="tab-header-label-slot"
          style={{ 
            flex: '1 1 auto', 
            overflow: 'hidden', 
            textOverflow: 'ellipsis', 
            whiteSpace: 'nowrap',
            minWidth: 0, /* Crucial para que el label se encoja antes que los iconos */
            marginRight: '4px',
            fontStyle: 'normal'
          }}
        >
          {tab.label}
        </span>
      )}


      {/* Mostrar botón de cierre solo si NO es una pestaña de inicio (las pestañas de inicio nunca se pueden cerrar) */}
      {tab.type !== 'home' && (
        <Button
          icon="pi pi-times"
          className="p-button-rounded p-button-text p-button-sm ml-2 close-tab-btn"
          style={{ 
            marginLeft: 'auto', 
            minWidth: 16, 
            minHeight: 16, 
            width: 16, 
            height: 16,
            flexShrink: 0 /* No permitir que el botón de cerrar desaparezca */
          }}
          onClick={(e) => {
            e.stopPropagation();
            if (onTabClose) {
              onTabClose(tab, idx, isHomeTab);
            }
          }}
        />
      )}

      {rightIcon}
    </div>
  );
});

export default TabHeader;
