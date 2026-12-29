import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Dropdown } from 'primereact/dropdown';
import { useTranslation } from '../../../../i18n/hooks/useTranslation';
import { STORAGE_KEYS } from '../../../../utils/constants';
import { actionBarThemes } from '../../../../themes/action-bar-themes';
import {
  actionBarIconThemeList,
  getActionBarIcon,
  actionBarIconColors
} from '../../../../themes/action-bar-icon-themes';
import HomeWallpaperPicker from '../../../home/HomeWallpaperPicker';
import {
  SettingsPage,
  SettingsSection,
  SettingRow,
  notifySettingSaved
} from '../../../ui/SettingsPage';
import Toggle from '../../../ui/Toggle';
import Icon from '../../../ui/Icon';

export const HomePageSubTab = () => {
  const { t } = useTranslation('settings');
  const { t: tHome } = useTranslation('home');
  const mountedRef = useRef(false);

  const [actionBarIconTheme, setActionBarIconTheme] = useState(() => {
    try { return localStorage.getItem('actionBarIconTheme') || 'original'; } catch { return 'original'; }
  });

  const [actionBarTheme, setActionBarTheme] = useState(() => {
    try { return localStorage.getItem('actionBarTheme') || 'default'; } catch { return 'default'; }
  });

  const activeActionBarVisualTheme = useMemo(
    () => actionBarThemes[actionBarTheme] || actionBarThemes.default,
    [actionBarTheme]
  );

  const [localTerminalVisible, setLocalTerminalVisible] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.HOME_TAB_LOCAL_TERMINAL_VISIBLE);
      return saved !== null ? saved === 'true' : false;
    } catch {
      return false;
    }
  });

  const [statusBarVisible, setStatusBarVisible] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.HOME_TAB_STATUS_BAR_VISIBLE);
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    mountedRef.current = true;
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('actionBarIconTheme', actionBarIconTheme);
      window.dispatchEvent(new CustomEvent('action-bar-icon-theme-changed', { detail: { theme: actionBarIconTheme } }));
    } catch { /* noop */ }
  }, [actionBarIconTheme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.HOME_TAB_LOCAL_TERMINAL_VISIBLE, String(localTerminalVisible));
      window.dispatchEvent(new CustomEvent('home-tab-local-terminal-visibility-changed'));
    } catch { /* noop */ }
  }, [localTerminalVisible]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.HOME_TAB_STATUS_BAR_VISIBLE, String(statusBarVisible));
      window.dispatchEvent(new CustomEvent('statusbar-visibility-changed', { detail: { visible: statusBarVisible } }));
    } catch { /* noop */ }
  }, [statusBarVisible]);

  const apply = (setter, val) => {
    setter(val);
    if (mountedRef.current) notifySettingSaved();
  };

  return (
    <SettingsPage
      title={t('sidebar.homePage')}
      description={t('appearance.homePage.description')}
    >
      <SettingsSection title={t('appearance.homePage.optionsTitle')}>
        <div className="nt-settings-preview">
          <div className="nt-settings-preview__label">
            <Icon name="Eye" size={12} />
            <span>{t('appearance.homePage.preview')}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--nt-space-4)' }}>
            <div
              style={{
                width: '72px',
                minHeight: '216px',
                background: activeActionBarVisualTheme.container.background,
                backdropFilter: activeActionBarVisualTheme.container.backdropFilter,
                WebkitBackdropFilter: activeActionBarVisualTheme.container.backdropFilter,
                border: activeActionBarVisualTheme.container.border,
                borderRadius: '14px',
                boxShadow: activeActionBarVisualTheme.container.boxShadow,
                display: 'flex',
                flexDirection: 'column',
                padding: '8px 6px',
                gap: '5px',
                boxSizing: 'border-box',
                flexShrink: 0
              }}
            >
              {[
                { label: tHome('settingsHome.previewNew'), icon: 'nuevo' },
                { label: tHome('settingsHome.previewGroup'), icon: 'grupo' },
                { label: tHome('settingsHome.previewSessions'), icon: 'conexiones' },
                { label: tHome('settingsHome.previewKeys'), icon: 'contraseñas' },
                { label: tHome('settingsHome.previewAudit'), icon: 'audit' }
              ].map((item) => (
                <div
                  key={item.icon}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '2px',
                    padding: '5px 0',
                    borderRadius: '10px',
                    background: activeActionBarVisualTheme.button.background,
                    border: activeActionBarVisualTheme.button.border
                  }}
                >
                  <div
                    style={{
                      width: '26px',
                      height: '26px',
                      borderRadius: activeActionBarVisualTheme.iconBox.borderRadius,
                      background: `linear-gradient(135deg, ${actionBarIconColors[item.icon] || '#4fc3f7'} 0%, ${(actionBarIconColors[item.icon] || '#4fc3f7')}dd 100%)`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                  >
                    {getActionBarIcon(actionBarIconTheme, item.icon, 15)}
                  </div>
                  <span style={{ fontSize: '8px', color: 'var(--nt-color-text-muted)' }}>
                    {item.label}
                  </span>
                </div>
              ))}
            </div>

            <div
              style={{
                flex: 1,
                height: '216px',
                borderRadius: 'var(--nt-radius-lg)',
                border: '1px dashed var(--nt-color-border-strong)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--nt-color-text-subtle)',
                fontSize: 'var(--nt-text-sm)'
              }}
            >
              {tHome('settingsHome.previewMain')}
            </div>
          </div>
        </div>

        <SettingRow
          icon="Sparkles"
          label={t('appearance.homePage.iconTheme')}
          htmlFor="actionbar-icon-theme"
          description={tHome('settingsHome.iconThemeDesc')}
          modified={actionBarIconTheme !== 'original'}
          onReset={() => apply(setActionBarIconTheme, 'original')}
          control={
            <Dropdown
              id="actionbar-icon-theme"
              value={actionBarIconTheme}
              options={actionBarIconThemeList}
              onChange={(e) => apply(setActionBarIconTheme, e.value)}
              placeholder={t('appearance.homePage.selectIconTheme')}
              style={{ minWidth: '210px' }}
              itemTemplate={(option) => (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 22, height: 22, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {getActionBarIcon(option.value, 'nuevo', 17)}
                  </div>
                  <div>
                    <div style={{ fontWeight: 500 }}>{option.label}</div>
                    <div style={{ fontSize: 'var(--nt-text-xs)', opacity: 0.7 }}>{option.description}</div>
                  </div>
                </div>
              )}
            />
          }
        />

        <SettingRow
          icon="Palette"
          label={tHome('settingsHome.actionBarStyle')}
          htmlFor="actionbar-visual-theme"
          description={tHome('settingsHome.actionBarStyleDesc')}
          modified={actionBarTheme !== 'default'}
          onReset={() => {
            apply(setActionBarTheme, 'default');
            localStorage.setItem('actionBarTheme', 'default');
            window.dispatchEvent(new CustomEvent('action-bar-theme-changed'));
          }}
          control={
            <Dropdown
              id="actionbar-visual-theme"
              value={actionBarTheme}
              options={Object.values(actionBarThemes).map((theme) => ({ label: theme.name, value: theme.id }))}
              onChange={(e) => {
                apply(setActionBarTheme, e.value);
                localStorage.setItem('actionBarTheme', e.value);
                window.dispatchEvent(new CustomEvent('action-bar-theme-changed'));
              }}
              style={{ minWidth: '210px' }}
            />
          }
        />

        <SettingRow
          icon="SquareTerminal"
          label={t('appearance.homePage.showLocalTerminal')}
          htmlFor="local-terminal-visible"
          description={t('appearance.homePage.showLocalTerminalDescription')}
          modified={localTerminalVisible !== false}
          onReset={() => apply(setLocalTerminalVisible, false)}
          onRowClick={() => apply(setLocalTerminalVisible, !localTerminalVisible)}
          control={
            <Toggle
              id="local-terminal-visible"
              checked={localTerminalVisible}
              onChange={(val) => apply(setLocalTerminalVisible, val)}
            />
          }
        />

        <SettingRow
          icon="PanelBottom"
          label={t('appearance.homePage.showStatusBar')}
          htmlFor="status-bar-visible"
          description={t('appearance.homePage.showStatusBarDescription')}
          modified={statusBarVisible !== true}
          onReset={() => apply(setStatusBarVisible, true)}
          onRowClick={() => apply(setStatusBarVisible, !statusBarVisible)}
          control={
            <Toggle
              id="status-bar-visible"
              checked={statusBarVisible}
              onChange={(val) => apply(setStatusBarVisible, val)}
            />
          }
        />
      </SettingsSection>

      <SettingsSection title={t('appearance.homePage.wallpaper.title')} padded>
        <HomeWallpaperPicker hideHeading />
      </SettingsSection>
    </SettingsPage>
  );
};

export default HomePageSubTab;
