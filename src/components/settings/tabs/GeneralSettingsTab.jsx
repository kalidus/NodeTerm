import React, { useState, useEffect, useRef } from 'react';
import { Dropdown } from 'primereact/dropdown';
import { useTranslation } from '../../../i18n/hooks/useTranslation';
import { STORAGE_KEYS } from '../../../utils/constants';
import { isSidebarStartCollapsed } from '../../../utils/homeTabDefaults';
import { persistSyncedSetting } from '../../../utils/persistSyncedSetting';
import {
  getConnectionSearchShortcut,
  setConnectionSearchShortcut,
  resetConnectionSearchShortcut,
  formatShortcutLabel,
  shortcutFromKeyboardEvent,
  isValidShortcut,
  DEFAULT_CONNECTION_SEARCH_SHORTCUT
} from '../../../utils/keyboardShortcuts';
import { setHomeTabIcon } from '../../../themes/homeTabIconSelection';
import { setGroupTabIcon } from '../../../themes/group-tab-icons';
import { HomeIconSelectorGrid, GroupIconSelectorGrid } from '../common/IconSelectorGrids';
import {
  SettingsPage,
  SettingsSection,
  SettingRow,
  notifySettingSaved
} from '../../ui/SettingsPage';
import Toggle from '../../ui/Toggle';
import Button from '../../ui/Button';
import Kbd from '../../ui/Kbd';

const INTERACTIVE_ICON_STORAGE_KEY = 'nodeterm_interactive_icon';

const GeneralSettingsTab = ({
  defaultLocalTerminal,
  defaultTerminalOptions = [],
  terminalOptionsReady = true,
  onDefaultTerminalChange
}) => {
  const { t, locale, setLocale, availableLocales } = useTranslation('settings');
  const mountedRef = useRef(false);

  const [lockHomeButton, setLockHomeButton] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.LOCK_HOME_BUTTON);
      return saved ? JSON.parse(saved) : false;
    } catch {
      return false;
    }
  });

  const [interactiveIcon, setInteractiveIcon] = useState(() => {
    try {
      const saved = localStorage.getItem(INTERACTIVE_ICON_STORAGE_KEY);
      return saved ? JSON.parse(saved) : false;
    } catch {
      return false;
    }
  });

  const [sidebarStartCollapsed, setSidebarStartCollapsed] = useState(() => isSidebarStartCollapsed());

  const [mainFrameHeaderStartCollapsed, setMainFrameHeaderCollapsed] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.MAIN_FRAME_HEADER_START_COLLAPSED) === 'true';
    } catch {
      return false;
    }
  });

  const [localTelemetryEnabled, setLocalTelemetryEnabled] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.LOCAL_TELEMETRY_ENABLED);
      if (saved === null) return true;
      return saved === 'true' || saved === true || saved === '1';
    } catch {
      return true;
    }
  });

  const sidebarStartCollapsedUserChangeRef = useRef(false);

  const [connectionSearchShortcut, setConnectionSearchShortcutState] = useState(() => getConnectionSearchShortcut());
  const [isCapturingShortcut, setIsCapturingShortcut] = useState(false);

  const [selectedHomeIcon, setSelectedHomeIcon] = useState(
    () => localStorage.getItem('nodeterm_home_tab_icon') || 'home'
  );
  const [selectedGroupIcon, setSelectedGroupIcon] = useState(
    () => localStorage.getItem('nodeterm_group_tab_icon') || 'folder'
  );

  useEffect(() => {
    mountedRef.current = true;
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.LOCK_HOME_BUTTON, JSON.stringify(lockHomeButton));
      persistSyncedSetting(STORAGE_KEYS.LOCK_HOME_BUTTON, lockHomeButton);
      window.dispatchEvent(new CustomEvent('lock-home-button-changed', { detail: { locked: lockHomeButton } }));
    } catch (e) {
      console.warn('Error saving lockHomeButton:', e);
    }
  }, [lockHomeButton]);

  useEffect(() => {
    try {
      localStorage.setItem(INTERACTIVE_ICON_STORAGE_KEY, JSON.stringify(interactiveIcon));
      persistSyncedSetting(INTERACTIVE_ICON_STORAGE_KEY, interactiveIcon);
      window.dispatchEvent(new CustomEvent('interactive-icon-changed', { detail: { interactive: interactiveIcon } }));
    } catch (e) {
      console.warn('Error saving interactiveIcon:', e);
    }
  }, [interactiveIcon]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.SIDEBAR_START_COLLAPSED, JSON.stringify(sidebarStartCollapsed));
      persistSyncedSetting(STORAGE_KEYS.SIDEBAR_START_COLLAPSED, sidebarStartCollapsed);
      if (sidebarStartCollapsedUserChangeRef.current) {
        window.dispatchEvent(new CustomEvent('sidebar-collapsed-changed', { detail: { collapsed: sidebarStartCollapsed } }));
      }
    } catch (e) {
      console.warn('Error saving sidebarStartCollapsed:', e);
    }
  }, [sidebarStartCollapsed]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.MAIN_FRAME_HEADER_START_COLLAPSED, mainFrameHeaderStartCollapsed.toString());
      persistSyncedSetting(STORAGE_KEYS.MAIN_FRAME_HEADER_START_COLLAPSED, mainFrameHeaderStartCollapsed.toString());
      window.dispatchEvent(new CustomEvent('main-frame-header-collapsed-changed', { detail: { collapsed: mainFrameHeaderStartCollapsed } }));
    } catch (e) {
      console.warn('Error saving mainFrameHeaderStartCollapsed:', e);
    }
  }, [mainFrameHeaderStartCollapsed]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.LOCAL_TELEMETRY_ENABLED, String(localTelemetryEnabled));
      persistSyncedSetting(STORAGE_KEYS.LOCAL_TELEMETRY_ENABLED, String(localTelemetryEnabled));
      window.dispatchEvent(new CustomEvent('local-telemetry-enabled-changed', { detail: { enabled: localTelemetryEnabled } }));
    } catch (e) {
      console.warn('Error saving localTelemetryEnabled:', e);
    }
  }, [localTelemetryEnabled]);

  useEffect(() => {
    setHomeTabIcon(selectedHomeIcon);
  }, [selectedHomeIcon]);

  useEffect(() => {
    setGroupTabIcon(selectedGroupIcon);
  }, [selectedGroupIcon]);

  useEffect(() => {
    const reloadBehaviorFromStorage = () => {
      try {
        const lock = localStorage.getItem(STORAGE_KEYS.LOCK_HOME_BUTTON);
        if (lock !== null) {
          try { setLockHomeButton(JSON.parse(lock)); } catch { setLockHomeButton(lock === 'true'); }
        }
        const icon = localStorage.getItem(INTERACTIVE_ICON_STORAGE_KEY);
        if (icon !== null) setInteractiveIcon(JSON.parse(icon));
        const sidebar = localStorage.getItem(STORAGE_KEYS.SIDEBAR_START_COLLAPSED);
        if (sidebar !== null) setSidebarStartCollapsed(JSON.parse(sidebar));
        const header = localStorage.getItem(STORAGE_KEYS.MAIN_FRAME_HEADER_START_COLLAPSED);
        if (header !== null) setMainFrameHeaderCollapsed(header === 'true');
        const telemetry = localStorage.getItem(STORAGE_KEYS.LOCAL_TELEMETRY_ENABLED);
        if (telemetry !== null) {
          setLocalTelemetryEnabled(telemetry === 'true' || telemetry === true || telemetry === '1');
        }
        setConnectionSearchShortcutState(getConnectionSearchShortcut());
      } catch {
        /* noop */
      }
    };
    window.addEventListener('localstorage-sync-ready', reloadBehaviorFromStorage);
    window.addEventListener('settings-updated', reloadBehaviorFromStorage);
    return () => {
      window.removeEventListener('localstorage-sync-ready', reloadBehaviorFromStorage);
      window.removeEventListener('settings-updated', reloadBehaviorFromStorage);
    };
  }, []);

  useEffect(() => {
    if (!isCapturingShortcut) return;
    const handleKeyDown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setIsCapturingShortcut(false);
        return;
      }
      const parsed = shortcutFromKeyboardEvent(e);
      if (!parsed || !isValidShortcut(parsed)) return;
      setConnectionSearchShortcut(parsed);
      setConnectionSearchShortcutState(parsed);
      setIsCapturingShortcut(false);
      notifySettingSaved();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isCapturingShortcut]);

  const apply = (setter, val) => {
    setter(val);
    if (mountedRef.current) notifySettingSaved();
  };

  const handleResetShortcut = () => {
    const defaultShortcut = resetConnectionSearchShortcut();
    setConnectionSearchShortcutState(defaultShortcut);
    setIsCapturingShortcut(false);
    notifySettingSaved();
  };

  const formattedShortcut = formatShortcutLabel(connectionSearchShortcut, locale);
  const shortcutKeys = formattedShortcut ? formattedShortcut.split('+').map(k => k.trim()).filter(Boolean) : [];
  const defaultShortcutLabel = DEFAULT_CONNECTION_SEARCH_SHORTCUT
    ? formatShortcutLabel(DEFAULT_CONNECTION_SEARCH_SHORTCUT, locale)
    : '';
  const isShortcutModified = Boolean(defaultShortcutLabel && formattedShortcut !== defaultShortcutLabel);

  return (
    <SettingsPage title={t('general.title')} description={t('description')}>
      <SettingsSection title={t('language.title')}>
        <SettingRow
          icon="Languages"
          label={t('language.select')}
          htmlFor="language-select"
          description={t('language.description')}
          control={
            <Dropdown
              id="language-select"
              value={locale}
              options={availableLocales.map(loc => ({
                label: `${loc.flag} ${loc.name}`,
                value: loc.code
              }))}
              onChange={(e) => {
                setLocale(e.value);
                notifySettingSaved();
              }}
              style={{ minWidth: '180px' }}
            />
          }
        />

        {defaultLocalTerminal !== undefined && onDefaultTerminalChange && (
          <SettingRow
            icon="Terminal"
            label={t('general.defaultTerminal')}
            htmlFor="default-terminal"
            description={t('general.defaultTerminalDescription')}
            control={
              <Dropdown
                id="default-terminal"
                value={defaultLocalTerminal}
                options={
                  defaultTerminalOptions.length > 0
                    ? defaultTerminalOptions
                    : [{ label: 'PowerShell', value: 'powershell' }]
                }
                optionLabel="label"
                optionValue="value"
                onChange={(e) => {
                  onDefaultTerminalChange(e.value);
                  notifySettingSaved();
                }}
                placeholder={t('general.selectTerminal')}
                style={{ minWidth: '200px' }}
                disabled={!terminalOptionsReady || defaultTerminalOptions.length === 0}
              />
            }
          />
        )}
      </SettingsSection>

      <SettingsSection title={t('general.sections.behavior.title')}>
        <SettingRow
          icon="Lock"
          label={t('general.sections.behavior.lockHomeButton.label')}
          htmlFor="lock-home-button"
          description={t('general.sections.behavior.lockHomeButton.description')}
          modified={lockHomeButton !== false}
          onReset={() => apply(setLockHomeButton, false)}
          onRowClick={() => apply(setLockHomeButton, !lockHomeButton)}
          control={
            <Toggle
              id="lock-home-button"
              checked={lockHomeButton}
              onChange={(val) => apply(setLockHomeButton, val)}
            />
          }
        />

        <SettingRow
          icon="Sparkles"
          label={t('general.sections.behavior.interactiveIcon.label')}
          htmlFor="interactive-icon"
          description={t('general.sections.behavior.interactiveIcon.description')}
          modified={interactiveIcon !== false}
          onReset={() => apply(setInteractiveIcon, false)}
          onRowClick={() => apply(setInteractiveIcon, !interactiveIcon)}
          control={
            <Toggle
              id="interactive-icon"
              checked={interactiveIcon}
              onChange={(val) => apply(setInteractiveIcon, val)}
            />
          }
        />

        <SettingRow
          icon="PanelLeftClose"
          label={t('general.sections.behavior.sidebarStartCollapsed.label')}
          htmlFor="sidebar-start-collapsed"
          description={t('general.sections.behavior.sidebarStartCollapsed.description')}
          modified={sidebarStartCollapsed !== false}
          onReset={() => {
            sidebarStartCollapsedUserChangeRef.current = true;
            apply(setSidebarStartCollapsed, false);
          }}
          onRowClick={() => {
            sidebarStartCollapsedUserChangeRef.current = true;
            apply(setSidebarStartCollapsed, !sidebarStartCollapsed);
          }}
          control={
            <Toggle
              id="sidebar-start-collapsed"
              checked={sidebarStartCollapsed}
              onChange={(val) => {
                sidebarStartCollapsedUserChangeRef.current = true;
                apply(setSidebarStartCollapsed, val);
              }}
            />
          }
        />

        <SettingRow
          icon="Maximize2"
          label={t('general.sections.behavior.mainFrameHeaderStartCollapsed.label')}
          htmlFor="main-frame-header-start-collapsed"
          description={t('general.sections.behavior.mainFrameHeaderStartCollapsed.description')}
          modified={mainFrameHeaderStartCollapsed !== false}
          onReset={() => apply(setMainFrameHeaderCollapsed, false)}
          onRowClick={() => apply(setMainFrameHeaderCollapsed, !mainFrameHeaderStartCollapsed)}
          control={
            <Toggle
              id="main-frame-header-start-collapsed"
              checked={mainFrameHeaderStartCollapsed}
              onChange={(val) => apply(setMainFrameHeaderCollapsed, val)}
            />
          }
        />

        <SettingRow
          icon="ChartColumn"
          label={t('general.sections.behavior.localTelemetryEnabled.label')}
          htmlFor="local-telemetry-enabled"
          description={t('general.sections.behavior.localTelemetryEnabled.description')}
          modified={localTelemetryEnabled !== true}
          onReset={() => apply(setLocalTelemetryEnabled, true)}
          onRowClick={() => apply(setLocalTelemetryEnabled, !localTelemetryEnabled)}
          control={
            <Toggle
              id="local-telemetry-enabled"
              checked={localTelemetryEnabled}
              onChange={(val) => apply(setLocalTelemetryEnabled, val)}
            />
          }
        />

        <SettingRow
          icon="Search"
          label={t('general.sections.behavior.connectionSearchShortcut.label')}
          description={t('general.sections.behavior.connectionSearchShortcut.description')}
          hint={t('general.sections.behavior.connectionSearchShortcut.hint')}
          modified={isShortcutModified}
          onReset={handleResetShortcut}
          control={
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--nt-space-2)' }}>
              {isCapturingShortcut ? (
                <span style={{ fontSize: 'var(--nt-text-xs)', color: 'var(--nt-color-accent)', fontWeight: 500 }}>
                  {t('general.sections.behavior.connectionSearchShortcut.capturePlaceholder')}
                </span>
              ) : (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  {shortcutKeys.map((k, idx) => (
                    <Kbd key={`${k}-${idx}`}>{k}</Kbd>
                  ))}
                </span>
              )}
              <Button
                variant={isCapturingShortcut ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => setIsCapturingShortcut(prev => !prev)}
              >
                {isCapturingShortcut
                  ? t('common.cancel')
                  : t('general.sections.behavior.connectionSearchShortcut.change')}
              </Button>
            </div>
          }
        />
      </SettingsSection>

      <SettingsSection title={t('general.sections.visual.title')}>
        <SettingRow
          icon="House"
          label={t('general.sections.visual.homeTabIcon.title')}
          description={t('general.sections.visual.homeTabIcon.description')}
          modified={selectedHomeIcon !== 'home'}
          onReset={() => apply(setSelectedHomeIcon, 'home')}
          control={
            <HomeIconSelectorGrid
              selected={selectedHomeIcon}
              onSelect={(val) => apply(setSelectedHomeIcon, val)}
            />
          }
        />

        <SettingRow
          icon="LayoutGrid"
          label={t('general.sections.visual.groupTabIcon.title')}
          description={t('general.sections.visual.groupTabIcon.description')}
          modified={selectedGroupIcon !== 'folder'}
          onReset={() => apply(setSelectedGroupIcon, 'folder')}
          control={
            <GroupIconSelectorGrid
              selected={selectedGroupIcon}
              onSelect={(val) => apply(setSelectedGroupIcon, val)}
            />
          }
        />
      </SettingsSection>
    </SettingsPage>
  );
};

export default React.memo(GeneralSettingsTab);
