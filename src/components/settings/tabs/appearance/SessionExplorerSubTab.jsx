import React, { useEffect, useState } from 'react';
import { Dropdown } from 'primereact/dropdown';
import { useTranslation } from '../../../../i18n/hooks/useTranslation';
import {
  iconThemes,
  iconThemeGroupedOptions,
  ensureIconTheme,
  preloadIconThemes,
  onIconThemeLoaded
} from '../../../../themes/icon-themes';
import { treeThemeOptions } from '../../../../themes/tree-themes';
import { useTreeThemeCss } from '../../../../hooks/useTreeThemeCss';
import {
  sessionActionIconThemes,
  sessionActionIconThemeGroupedOptions,
  ensureSessionActionIconTheme,
  preloadSessionActionIconThemes,
  onSessionActionIconThemeLoaded
} from '../../../../themes/session-action-icons';
import localStorageSyncService from '../../../../services/LocalStorageSyncService';
import {
  SettingsPage,
  SettingsSection,
  SettingRow,
  notifySettingSaved
} from '../../../ui/SettingsPage';
import Icon from '../../../ui/Icon';
import Toggle from '../../../ui/Toggle';
import IconColorControls from './IconColorControls';
import { canonicalVisibleIconThemeId } from '../../../../utils/iconThemeColor';
import { applySurfaceTint, getTintedSessionActionIcons } from '../../../sidebar/tintIconSvg';
import { useIconColorTick } from '../../../../hooks/useIconColorTick';

export const SessionExplorerSubTab = ({
  treeTheme,
  setTreeTheme,
  iconThemeSidebar,
  setIconThemeSidebar,
  sessionActionIconTheme,
  setSessionActionIconTheme,
  iconThemeSidebarColorMode,
  setIconThemeSidebarColorMode,
  iconThemeSidebarColor,
  setIconThemeSidebarColor,
  sessionActionIconColorMode,
  setSessionActionIconColorMode,
  sessionActionIconColor,
  setSessionActionIconColor,
  sidebarFontColor,
  handleSidebarFontColorChange,
  folderIconSize,
  connectionIconSize
}) => {
  const { t } = useTranslation('settings');
  const treeCssReady = useTreeThemeCss(treeTheme);
  const iconColorTick = useIconColorTick();
  void iconColorTick;
  const [iconPackTick, setIconPackTick] = useState(0);
  const [actionPackTick, setActionPackTick] = useState(0);
  const [autoSwitchRemoteExplorer, setAutoSwitchRemoteExplorer] = useState(() => {
    try {
      return localStorage.getItem('nodeterm_auto_switch_remote_explorer') !== 'false';
    } catch {
      return true;
    }
  });

  const handleAutoSwitchRemoteExplorerChange = (val) => {
    setAutoSwitchRemoteExplorer(val);
    try {
      localStorage.setItem('nodeterm_auto_switch_remote_explorer', String(val));
      window.dispatchEvent(new CustomEvent('nodeterm-auto-switch-remote-explorer-changed', { detail: val }));
    } catch {}
    notifySettingSaved();
  };

  useEffect(() => {
    ensureIconTheme(iconThemeSidebar);
    preloadIconThemes();
    return onIconThemeLoaded(() => setIconPackTick((v) => v + 1));
  }, [iconThemeSidebar]);
  void iconPackTick;

  useEffect(() => {
    ensureSessionActionIconTheme(sessionActionIconTheme);
    preloadSessionActionIconThemes();
    return onSessionActionIconThemeLoaded(() => setActionPackTick((v) => v + 1));
  }, [sessionActionIconTheme]);
  void actionPackTick;

  const renderPreviewIcon = (iconNode, size) => {
    if (!iconNode) return null;
    const s = size || 18;
    return React.cloneElement(iconNode, {
      width: s,
      height: s,
      style: { ...iconNode.props?.style, width: `${s}px`, height: `${s}px`, flexShrink: 0 }
    });
  };

  const currentPack = iconThemes[iconThemeSidebar]?.icons;
  const actionPack = getTintedSessionActionIcons(sessionActionIconThemes, sessionActionIconTheme || 'modern');
  const previewFolder = applySurfaceTint(currentPack?.folder, 'sidebar', iconThemeSidebar);
  const previewSsh = applySurfaceTint(currentPack?.ssh, 'sidebar', iconThemeSidebar);
  const previewRdp = applySurfaceTint(currentPack?.rdp, 'sidebar', iconThemeSidebar);
  const visibleIconTheme = canonicalVisibleIconThemeId(iconThemeSidebar, { surface: 'sidebar' });
  const visibleActionTheme = canonicalVisibleIconThemeId(sessionActionIconTheme || 'modern', { surface: 'action' });

  return (
    <SettingsPage
      title={t('appearance.sessionExplorer.title')}
      description={t('appearance.sessionExplorer.description')}
    >
      <SettingsSection title={t('appearance.sessionExplorer.treeSection')}>
        <div className="nt-settings-preview">
          <div className="nt-settings-preview__label">
            <Icon name="Eye" size={12} />
            <span>{t('appearance.sessionExplorer.preview')}</span>
          </div>
          <div
            className={`tree-preview-container tree-theme-${treeTheme}`}
            style={{ color: sidebarFontColor || 'var(--nt-color-text)', visibility: treeCssReady ? 'visible' : 'hidden' }}
          >
            <div className="tree-preview-node" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              {renderPreviewIcon(previewFolder, folderIconSize)}
              <span style={{ fontWeight: 600 }}>{t('appearance.sessionExplorer.previewProduction')}</span>
            </div>
            <div className="tree-preview-children">
              <div className="tree-preview-child">
                <div className="tree-preview-node" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  {renderPreviewIcon(previewFolder, folderIconSize)}
                  <span>{t('appearance.sessionExplorer.previewWeb')}</span>
                </div>
                <div className="tree-preview-children">
                  <div className="tree-preview-child">
                    <div className="tree-preview-node" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      {renderPreviewIcon(previewSsh, connectionIconSize)}
                      <span>Apache-Server-01</span>
                    </div>
                  </div>
                  <div className="tree-preview-child">
                    <div className="tree-preview-node" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      {renderPreviewIcon(previewSsh, connectionIconSize)}
                      <span>Nginx-Proxy</span>
                    </div>
                  </div>
                </div>
              </div>
              <div className="tree-preview-child">
                <div className="tree-preview-node" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  {renderPreviewIcon(previewFolder, folderIconSize)}
                  <span>{t('appearance.sessionExplorer.previewDb')}</span>
                </div>
                <div className="tree-preview-children">
                  <div className="tree-preview-child">
                    <div className="tree-preview-node" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      {renderPreviewIcon(previewRdp, connectionIconSize)}
                      <span>SQL-Server-Main</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <SettingRow
          icon="ListTree"
          label={t('appearance.sessionExplorer.treeStyle')}
          htmlFor="tree-theme"
          description={t('appearance.sessionExplorer.treeStyleDescription')}
          control={
            <Dropdown
              id="tree-theme"
              value={treeTheme}
              options={treeThemeOptions}
              onChange={(e) => {
                setTreeTheme?.(e.value);
                notifySettingSaved();
              }}
              placeholder={t('appearance.sessionExplorer.selectTheme')}
              style={{ minWidth: '210px' }}
              itemTemplate={(option) => (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <span style={{ fontWeight: 500 }}>{option.label}</span>
                  <span style={{ fontSize: 'var(--nt-text-xs)', opacity: 0.7 }}>{option.description}</span>
                </div>
              )}
            />
          }
        />

        <SettingRow
          icon="Folder"
          label={t('appearance.sessionExplorer.folderIcons')}
          htmlFor="icon-theme-sidebar"
          description={t('appearance.sessionExplorer.folderIconsDescription')}
          control={
            <Dropdown
              id="icon-theme-sidebar"
              value={visibleIconTheme}
              options={iconThemeGroupedOptions}
              optionGroupLabel="label"
              optionGroupChildren="items"
              onChange={(e) => {
                ensureIconTheme(e.value);
                setIconThemeSidebar?.(e.value);
                notifySettingSaved();
              }}
              placeholder={t('appearance.sessionExplorer.selectTheme')}
              style={{ minWidth: '210px' }}
              itemTemplate={(option) => (
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {applySurfaceTint(iconThemes[option.value]?.icons?.folder, 'sidebar', option.value)}
                  {option.label}
                </span>
              )}
            />
          }
        />

        <IconColorControls
          surface="sidebar"
          mode={iconThemeSidebarColorMode}
          color={iconThemeSidebarColor}
          onModeChange={setIconThemeSidebarColorMode}
          onColorChange={setIconThemeSidebarColor}
          htmlId="icon-theme-sidebar-color-mode"
        />

        <SettingRow
          icon="Palette"
          label={t('appearance.sessionExplorer.treeColor')}
          htmlFor="sidebar-font-color-input"
          description={t('appearance.sessionExplorer.treeColorDescription')}
          modified={Boolean(sidebarFontColor)}
          onReset={() => {
            handleSidebarFontColorChange?.('');
            try { localStorageSyncService.forceSync(); } catch { /* noop */ }
            notifySettingSaved();
          }}
          control={
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--nt-space-2)' }}>
              <input
                type="color"
                id="sidebar-font-color-input"
                value={sidebarFontColor || '#e5e7eb'}
                onChange={(e) => {
                  handleSidebarFontColorChange?.(e.target.value);
                  notifySettingSaved();
                }}
                style={{
                  width: '36px',
                  height: '28px',
                  padding: '2px',
                  borderRadius: 'var(--nt-radius-sm)',
                  border: '1px solid var(--nt-color-border-strong)',
                  background: 'var(--nt-color-field-bg)',
                  cursor: 'pointer'
                }}
              />
              <span style={{ fontFamily: 'var(--nt-font-mono)', fontSize: 'var(--nt-text-xs)', color: 'var(--nt-color-text-muted)', minWidth: '72px' }}>
                {sidebarFontColor || t('appearance.sessionExplorer.automatic')}
              </span>
            </div>
          }
        />
      </SettingsSection>

      <SettingsSection title={t('appearance.sessionExplorer.headerActions')}>
        <SettingRow
          icon="Sparkles"
          label={t('appearance.sessionExplorer.quickActionIcons')}
          htmlFor="session-action-icon-theme"
          description={t('appearance.sessionExplorer.quickActionIconsDescription')}
          control={
            <Dropdown
              id="session-action-icon-theme"
              value={visibleActionTheme}
              options={sessionActionIconThemeGroupedOptions}
              optionGroupLabel="label"
              optionGroupChildren="items"
              onChange={(e) => {
                ensureSessionActionIconTheme(e.value);
                setSessionActionIconTheme?.(e.value);
                notifySettingSaved();
              }}
              placeholder={t('appearance.sessionExplorer.selectTheme')}
              style={{ minWidth: '210px' }}
              itemTemplate={(option) => (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <span style={{ fontWeight: 500 }}>{option.label}</span>
                  <span style={{ fontSize: 'var(--nt-text-xs)', opacity: 0.7 }}>{option.description}</span>
                </div>
              )}
            />
          }
        >
          {actionPack && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(96px, 1fr))', gap: 'var(--nt-space-2)' }}>
              {[
                { key: 'collapseLeft', label: t('appearance.sessionExplorer.collapse') },
                { key: 'newConnection', label: t('appearance.sessionExplorer.connection') },
                { key: 'newFolder', label: t('appearance.sessionExplorer.folder') },
                { key: 'newGroup', label: t('appearance.sessionExplorer.group') },
                { key: 'passwordManager', label: t('appearance.sessionExplorer.passwords') }
              ].map((item) => (
                <div
                  key={item.key}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 'var(--nt-space-1)',
                    padding: 'var(--nt-space-2)',
                    borderRadius: 'var(--nt-radius-md)',
                    border: '1px solid var(--nt-color-border)',
                    background: 'var(--nt-color-surface-dialog)'
                  }}
                >
                  <div style={{ width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--nt-color-text)' }}>
                    {actionPack[item.key]}
                  </div>
                  <span style={{ fontSize: 'var(--nt-text-xs)', color: 'var(--nt-color-text-muted)' }}>
                    {item.label}
                  </span>
                </div>
              ))}
            </div>
          )}
        </SettingRow>
        <IconColorControls
          surface="action"
          mode={sessionActionIconColorMode}
          color={sessionActionIconColor}
          onModeChange={setSessionActionIconColorMode}
          onColorChange={setSessionActionIconColor}
          htmlId="session-action-icon-color-mode"
        />
      </SettingsSection>
      <SettingsSection title={t('appearance.sessionExplorer.behavior')}>
        <SettingRow
          icon="FolderOpen"
          label={t('appearance.sessionExplorer.openRemoteOnSsh')}
          htmlFor="auto-switch-remote-explorer"
          description={t('appearance.sessionExplorer.openRemoteOnSshDescription')}
          modified={autoSwitchRemoteExplorer !== true}
          onReset={() => handleAutoSwitchRemoteExplorerChange(true)}
          onRowClick={() => handleAutoSwitchRemoteExplorerChange(!autoSwitchRemoteExplorer)}
          control={
            <Toggle
              id="auto-switch-remote-explorer"
              checked={autoSwitchRemoteExplorer}
              onChange={handleAutoSwitchRemoteExplorerChange}
            />
          }
        />
      </SettingsSection>
    </SettingsPage>
  );
};

export default SessionExplorerSubTab;
