import React, { useState, useMemo, useCallback } from 'react';
import { Dropdown } from 'primereact/dropdown';
import { Slider } from 'primereact/slider';
import { statusBarThemes } from '../themes/status-bar-themes';
import { statusBarIconThemes } from '../themes/statusbar-icon-themes';
import { useTranslation } from '../i18n/hooks/useTranslation';
import {
  STATUSBAR_CONFIGURABLE_ITEMS,
  getVisibleStatusBarOrder,
  DEFAULT_STATUSBAR_LAYOUT
} from '../config/statusBarItems';
import NodeTermAppIcon from './NodeTermAppIcon';
import {
  SettingsPage,
  SettingsSection,
  SettingRow,
  notifySettingSaved
} from './ui/SettingsPage';
import Toggle from './ui/Toggle';
import Button from './ui/Button';
import Icon from './ui/Icon';
import '../styles/components/ui/theme-pickers.css';

const STORAGE_KEYS = {
  HEIGHT: 'basicapp_statusbar_height',
  POLLING_INTERVAL: 'statusBarPollingInterval',
  STATUSBAR_VISIBLE: 'homeTab_statusBarVisible',
  SSH_THEME: 'basicapp_statusbar_theme',
  SSH_ICON_THEME: 'basicapp_ssh_statusbar_icon_theme',
  POWERSHELL_THEME: 'localPowerShellStatusBarTheme',
  POWERSHELL_ICON_THEME: 'basicapp_powershell_statusbar_icon_theme',
  LINUX_THEME: 'localLinuxStatusBarTheme',
  LINUX_ICON_THEME: 'basicapp_linux_statusbar_icon_theme',
  DOCKER_THEME: 'localDockerStatusBarTheme',
  DOCKER_ICON_THEME: 'basicapp_docker_statusbar_icon_theme',
  CYGWIN_THEME: 'localCygwinStatusBarTheme',
  CYGWIN_ICON_THEME: 'basicapp_cygwin_statusbar_icon_theme'
};

const TERMINAL_TYPES = [
  { id: 'ssh', name: 'SSH', icon: 'Server' },
  { id: 'powershell', name: 'PowerShell', icon: 'SquareTerminal' },
  { id: 'linux', name: 'Linux / WSL', icon: 'Terminal' },
  { id: 'docker', name: 'Docker', icon: 'HardDrive' },
  { id: 'cygwin', name: 'NodeTerm', icon: 'app' }
];

const POLLING_OPTIONS = [1, 2, 3, 4, 5, 6, 8, 10, 15, 20].map((s) => ({
  label: `${s} s`,
  value: s
}));

const StatusBarSettingsTab = ({
  statusBarTheme,
  setStatusBarTheme,
  statusBarIconTheme,
  setStatusBarIconTheme,
  statusBarPollingInterval,
  setStatusBarPollingInterval,
  statusBarLayout = DEFAULT_STATUSBAR_LAYOUT,
  setStatusBarLayout
}) => {
  const { t } = useTranslation('settings');

  const [statusBarHeight, setStatusBarHeight] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.HEIGHT);
    return saved ? parseInt(saved, 10) : 32;
  });
  const [statusBarVisible, setStatusBarVisible] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.STATUSBAR_VISIBLE);
    return saved !== null ? saved === 'true' : true;
  });

  const [sshTheme, setSshTheme] = useState(() => statusBarTheme || 'Default Dark');
  const [powershellTheme, setPowershellTheme] = useState(
    () => localStorage.getItem(STORAGE_KEYS.POWERSHELL_THEME) || 'Monokai'
  );
  const [linuxTheme, setLinuxTheme] = useState(
    () => localStorage.getItem(STORAGE_KEYS.LINUX_THEME) || 'Dracula'
  );
  const [dockerTheme, setDockerTheme] = useState(
    () => localStorage.getItem(STORAGE_KEYS.DOCKER_THEME) || 'One Dark'
  );
  const [cygwinTheme, setCygwinTheme] = useState(
    () => localStorage.getItem(STORAGE_KEYS.CYGWIN_THEME) || 'Default Dark'
  );

  const [sshIconTheme, setSshIconTheme] = useState(
    () => localStorage.getItem(STORAGE_KEYS.SSH_ICON_THEME) || statusBarIconTheme || 'classic'
  );
  const [powershellIconTheme, setPowershellIconTheme] = useState(
    () => localStorage.getItem(STORAGE_KEYS.POWERSHELL_ICON_THEME) || 'classic'
  );
  const [linuxIconTheme, setLinuxIconTheme] = useState(
    () => localStorage.getItem(STORAGE_KEYS.LINUX_ICON_THEME) || 'classic'
  );
  const [dockerIconTheme, setDockerIconTheme] = useState(
    () => localStorage.getItem(STORAGE_KEYS.DOCKER_ICON_THEME) || 'classic'
  );
  const [cygwinIconTheme, setCygwinIconTheme] = useState(
    () => localStorage.getItem(STORAGE_KEYS.CYGWIN_ICON_THEME) || 'classic'
  );

  const [activePreviewTab, setActivePreviewTab] = useState('ssh');

  const themeOptions = useMemo(
    () => Object.keys(statusBarThemes).map((name) => ({ label: name, value: name })),
    []
  );
  const iconThemeOptions = useMemo(
    () => Object.entries(statusBarIconThemes).map(([key, th]) => ({ label: th.name, value: key })),
    []
  );

  const handleHeightChange = useCallback((value) => {
    setStatusBarHeight(value);
    localStorage.setItem(STORAGE_KEYS.HEIGHT, value.toString());
    document.documentElement.style.setProperty('--statusbar-height', `${value}px`);
  }, []);

  const handlePollingIntervalChange = useCallback((value) => {
    const clampedValue = Math.max(1, Math.min(20, value || 1));
    setStatusBarPollingInterval?.(clampedValue);
    localStorage.setItem(STORAGE_KEYS.POLLING_INTERVAL, clampedValue.toString());
    notifySettingSaved();
  }, [setStatusBarPollingInterval]);

  const hiddenSet = useMemo(() => new Set(statusBarLayout.hidden || []), [statusBarLayout.hidden]);

  const handleToggleStatusBarItem = useCallback((itemId) => {
    if (!setStatusBarLayout) return;
    setStatusBarLayout((prev) => {
      const hidden = new Set(prev.hidden || []);
      if (hidden.has(itemId)) hidden.delete(itemId);
      else hidden.add(itemId);
      return { ...prev, hidden: [...hidden] };
    });
    notifySettingSaved();
  }, [setStatusBarLayout]);

  const handleMoveStatusBarItem = useCallback((itemId, direction) => {
    if (!setStatusBarLayout) return;
    setStatusBarLayout((prev) => {
      const order = [...(prev.order || DEFAULT_STATUSBAR_LAYOUT.order)];
      const index = order.indexOf(itemId);
      if (index === -1) return prev;
      const targetIndex = direction === 'up' ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= order.length) return prev;
      [order[index], order[targetIndex]] = [order[targetIndex], order[index]];
      return { ...prev, order };
    });
    notifySettingSaved();
  }, [setStatusBarLayout]);

  const handleResetStatusBarLayout = useCallback(() => {
    setStatusBarLayout?.({ ...DEFAULT_STATUSBAR_LAYOUT });
    notifySettingSaved();
  }, [setStatusBarLayout]);

  const handleStatusBarVisibleChange = useCallback((checked) => {
    setStatusBarVisible(checked);
    localStorage.setItem(STORAGE_KEYS.STATUSBAR_VISIBLE, checked.toString());
    window.dispatchEvent(new CustomEvent('statusbar-visibility-changed', { detail: { visible: checked } }));
    window.dispatchEvent(new StorageEvent('storage', {
      key: STORAGE_KEYS.STATUSBAR_VISIBLE,
      newValue: checked.toString()
    }));
    notifySettingSaved();
  }, []);

  const getThemeForType = useCallback((type) => {
    switch (type) {
      case 'ssh': return sshTheme;
      case 'powershell': return powershellTheme;
      case 'linux': return linuxTheme;
      case 'docker': return dockerTheme;
      case 'cygwin': return cygwinTheme;
      default: return 'Default Dark';
    }
  }, [sshTheme, powershellTheme, linuxTheme, dockerTheme, cygwinTheme]);

  const getIconThemeForType = useCallback((type) => {
    switch (type) {
      case 'ssh': return sshIconTheme;
      case 'powershell': return powershellIconTheme;
      case 'linux': return linuxIconTheme;
      case 'docker': return dockerIconTheme;
      case 'cygwin': return cygwinIconTheme;
      default: return 'classic';
    }
  }, [sshIconTheme, powershellIconTheme, linuxIconTheme, dockerIconTheme, cygwinIconTheme]);

  const handleThemeChange = useCallback((type, themeName) => {
    switch (type) {
      case 'ssh':
        setSshTheme(themeName);
        setStatusBarTheme?.(themeName);
        localStorage.setItem(STORAGE_KEYS.SSH_THEME, themeName);
        break;
      case 'powershell':
        setPowershellTheme(themeName);
        localStorage.setItem(STORAGE_KEYS.POWERSHELL_THEME, themeName);
        window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.POWERSHELL_THEME, newValue: themeName }));
        break;
      case 'linux':
        setLinuxTheme(themeName);
        localStorage.setItem(STORAGE_KEYS.LINUX_THEME, themeName);
        window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.LINUX_THEME, newValue: themeName }));
        break;
      case 'docker':
        setDockerTheme(themeName);
        localStorage.setItem(STORAGE_KEYS.DOCKER_THEME, themeName);
        window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.DOCKER_THEME, newValue: themeName }));
        break;
      case 'cygwin':
        setCygwinTheme(themeName);
        localStorage.setItem(STORAGE_KEYS.CYGWIN_THEME, themeName);
        window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.CYGWIN_THEME, newValue: themeName }));
        break;
      default: break;
    }
    notifySettingSaved();
  }, [setStatusBarTheme]);

  const handleIconThemeChange = useCallback((type, iconThemeName) => {
    switch (type) {
      case 'ssh':
        setSshIconTheme(iconThemeName);
        setStatusBarIconTheme?.(iconThemeName);
        localStorage.setItem(STORAGE_KEYS.SSH_ICON_THEME, iconThemeName);
        localStorage.setItem('basicapp_statusbar_icon_theme', iconThemeName);
        break;
      case 'powershell':
        setPowershellIconTheme(iconThemeName);
        localStorage.setItem(STORAGE_KEYS.POWERSHELL_ICON_THEME, iconThemeName);
        break;
      case 'linux':
        setLinuxIconTheme(iconThemeName);
        localStorage.setItem(STORAGE_KEYS.LINUX_ICON_THEME, iconThemeName);
        break;
      case 'docker':
        setDockerIconTheme(iconThemeName);
        localStorage.setItem(STORAGE_KEYS.DOCKER_ICON_THEME, iconThemeName);
        break;
      case 'cygwin':
        setCygwinIconTheme(iconThemeName);
        localStorage.setItem(STORAGE_KEYS.CYGWIN_ICON_THEME, iconThemeName);
        break;
      default: break;
    }
    notifySettingSaved();
  }, [setStatusBarIconTheme]);

  const previewVisibleOrder = useMemo(
    () => getVisibleStatusBarOrder(statusBarLayout),
    [statusBarLayout]
  );

  const activeThemeName = getThemeForType(activePreviewTab);
  const activeIconThemeName = getIconThemeForType(activePreviewTab);
  const previewTheme = statusBarThemes[activeThemeName] || statusBarThemes['Default Dark'];
  const previewIconTheme = statusBarIconThemes[activeIconThemeName] || statusBarIconThemes.classic;
  const previewColors = previewTheme?.colors || {};

  const renderPreviewItem = (itemId) => {
    const hostnames = {
      ssh: 'server-01',
      powershell: 'DESKTOP-PC',
      linux: 'ubuntu@wsl',
      docker: 'container-01',
      cygwin: 'nodeterm'
    };
    switch (itemId) {
      case 'host':
        return (
          <div key="host" className="nt-statusbar-preview__item">
            <Icon name="Terminal" size="1em" style={{ color: previewColors.iconColor }} />
            <span>{hostnames[activePreviewTab]}</span>
          </div>
        );
      case 'cpu':
        return (
          <div key="cpu" className="nt-statusbar-preview__item">
            <span style={{ color: previewIconTheme.colors.cpu, display: 'inline-flex' }}>{previewIconTheme.icons.cpu}</span>
            <span>24%</span>
            <div
              className="nt-statusbar-preview__gauge"
              style={{ background: `linear-gradient(to right, ${previewColors.cpuBarColor} 24%, ${previewColors.border} 24%)` }}
            />
          </div>
        );
      case 'memory':
        return (
          <div key="memory" className="nt-statusbar-preview__item">
            <span style={{ color: previewIconTheme.colors.memory, display: 'inline-flex' }}>{previewIconTheme.icons.memory}</span>
            <span>4.2 / 16 GB</span>
          </div>
        );
      case 'gpu':
        return (
          <div key="gpu" className="nt-statusbar-preview__item">
            <span style={{ color: previewIconTheme.colors.memory, fontWeight: 600 }}>GPU</span>
            <span>3.1 / 12 GB</span>
          </div>
        );
      case 'network':
        return (
          <div key="network" className="nt-statusbar-preview__item">
            <Icon name="ArrowDown" size="1em" style={{ color: previewColors.networkDownColor }} />
            <span>1.2 MB/s</span>
            <Icon name="ArrowUp" size="1em" style={{ color: previewColors.networkUpColor }} />
            <span>256 KB/s</span>
          </div>
        );
      case 'diskLocal':
        return (
          <div key="diskLocal" className="nt-statusbar-preview__item">
            <span style={{ color: previewIconTheme.colors.disk, display: 'inline-flex' }}>{previewIconTheme.icons.disk}</span>
            <span>Local 42%</span>
          </div>
        );
      case 'diskNetwork':
        return (
          <div key="diskNetwork" className="nt-statusbar-preview__item">
            <span style={{ color: previewIconTheme.colors.disk, display: 'inline-flex' }}>{previewIconTheme.icons.disk}</span>
            <span>Red 38%</span>
          </div>
        );
      case 'uptime':
        return (
          <div key="uptime" className="nt-statusbar-preview__item">
            <Icon name="Clock" size="1em" style={{ color: previewColors.iconColor }} />
            <span>3d</span>
          </div>
        );
      case 'ip':
        return (
          <div key="ip" className="nt-statusbar-preview__item">
            <Icon name="Server" size="1em" style={{ color: previewColors.iconColor }} />
            <span>192.168.1.100</span>
          </div>
        );
      case 'version':
        return (
          <div key="version" className="nt-statusbar-preview__item">
            <span>v1.8</span>
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <SettingsPage
      title={t('sidebar.statusBar') || 'Barra de estado'}
      description="Controla las métricas visibles, el intervalo de muestreo y la paleta por entorno de terminal."
    >
      <SettingsSection title="Apariencia por entorno">
        <div className="nt-catalog-toolbar">
          <div className="nt-segmented" role="tablist" aria-label="Entorno">
            {TERMINAL_TYPES.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activePreviewTab === tab.id}
                className={`nt-segmented__btn ${activePreviewTab === tab.id ? 'is-active' : ''}`}
                onClick={() => setActivePreviewTab(tab.id)}
              >
                {tab.icon === 'app' ? <NodeTermAppIcon size={14} /> : <Icon name={tab.icon} size={14} />}
                <span>{tab.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="nt-settings-preview">
          <div className="nt-settings-preview__label">
            <Icon name="Eye" size={12} />
            <span>Vista previa ({statusBarHeight}px)</span>
          </div>
          {previewTheme?.colors && (
            <div
              className="nt-statusbar-preview"
              style={{
                background: previewColors.background,
                color: previewColors.text,
                borderColor: previewColors.border,
                height: `${statusBarHeight}px`
              }}
            >
              {previewVisibleOrder.map((id) => renderPreviewItem(id))}
            </div>
          )}
        </div>

        <SettingRow
          icon="Palette"
          label={`Paleta de colores (${TERMINAL_TYPES.find(x => x.id === activePreviewTab)?.name})`}
          description="Colores de fondo, texto e indicadores de uso para este tipo de pestaña."
          control={
            <Dropdown
              value={activeThemeName}
              options={themeOptions}
              onChange={(e) => handleThemeChange(activePreviewTab, e.value)}
              style={{ minWidth: '210px' }}
            />
          }
        />

        <SettingRow
          icon="Sparkles"
          label="Estilo de iconos de telemetría"
          description="Iconografía empleada para CPU, memoria y discos en la barra inferior."
          control={
            <Dropdown
              value={activeIconThemeName}
              options={iconThemeOptions}
              onChange={(e) => handleIconThemeChange(activePreviewTab, e.value)}
              style={{ minWidth: '210px' }}
            />
          }
        />
      </SettingsSection>

      <SettingsSection
        title={t('statusBar.itemsSectionTitle') || 'Elementos visibles y orden'}
        description={t('statusBar.itemsSectionHint') || 'Haz clic en una métrica para mostrarla u ocultarla y usa las flechas para cambiar su posición.'}
        action={
          setStatusBarLayout ? (
            <Button variant="ghost" size="sm" icon="RotateCcw" onClick={handleResetStatusBarLayout}>
              {t('statusBar.resetLayout') || 'Restablecer orden'}
            </Button>
          ) : null
        }
        padded
      >
        <div className="nt-chip-list" role="list">
          {(statusBarLayout.order || DEFAULT_STATUSBAR_LAYOUT.order).map((itemId, index, orderArr) => {
            const meta = STATUSBAR_CONFIGURABLE_ITEMS.find((item) => item.id === itemId);
            if (!meta) return null;
            const isVisible = !hiddenSet.has(itemId);
            const shortKey = meta.shortLabelKey || meta.labelKey;
            return (
              <div
                key={itemId}
                className={`nt-order-chip ${isVisible ? 'is-on' : 'is-off'}`}
                role="listitem"
                title={t(meta.labelKey)}
              >
                <button
                  type="button"
                  className="nt-order-chip__nudge"
                  disabled={index === 0}
                  onClick={() => handleMoveStatusBarItem(itemId, 'up')}
                  aria-label={t('statusBar.moveUp')}
                >
                  <Icon name="ChevronLeft" size={12} />
                </button>
                <button
                  type="button"
                  className="nt-order-chip__label"
                  onClick={() => handleToggleStatusBarItem(itemId)}
                  aria-pressed={isVisible}
                >
                  {t(shortKey)}
                </button>
                <button
                  type="button"
                  className="nt-order-chip__nudge"
                  disabled={index === orderArr.length - 1}
                  onClick={() => handleMoveStatusBarItem(itemId, 'down')}
                  aria-label={t('statusBar.moveDown')}
                >
                  <Icon name="ChevronRight" size={12} />
                </button>
              </div>
            );
          })}
        </div>
      </SettingsSection>

      <SettingsSection title="Preferencias globales">
        <SettingRow
          icon="PanelBottom"
          label="Mostrar en la pestaña de inicio"
          description="Mantiene visible la barra de estado inferior también en la pantalla principal."
          modified={statusBarVisible !== true}
          onReset={() => handleStatusBarVisibleChange(true)}
          onRowClick={() => handleStatusBarVisibleChange(!statusBarVisible)}
          control={<Toggle checked={statusBarVisible} onChange={handleStatusBarVisibleChange} />}
        />

        <SettingRow
          icon="SlidersHorizontal"
          label={`Altura de la barra: ${statusBarHeight}px`}
          description="Ajusta el grosor vertical de la barra de estado entre 20px y 48px."
          modified={statusBarHeight !== 32}
          onReset={() => {
            handleHeightChange(32);
            notifySettingSaved();
          }}
        >
          <Slider
            value={statusBarHeight}
            onChange={(e) => handleHeightChange(e.value)}
            onSlideEnd={() => notifySettingSaved()}
            min={20}
            max={48}
            step={2}
            style={{ width: '100%' }}
          />
        </SettingRow>

        <SettingRow
          icon="Clock"
          label="Intervalo de muestreo"
          description="Cada cuántos segundos se consultan las métricas de sistema."
          modified={statusBarPollingInterval !== 3}
          onReset={() => handlePollingIntervalChange(3)}
          control={
            <Dropdown
              value={statusBarPollingInterval}
              options={POLLING_OPTIONS}
              onChange={(e) => handlePollingIntervalChange(e.value)}
              style={{ width: '140px' }}
            />
          }
        />
      </SettingsSection>
    </SettingsPage>
  );
};

export default StatusBarSettingsTab;
