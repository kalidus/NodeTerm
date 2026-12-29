import React, { useEffect, useState } from 'react';
import { FaFolder, FaFilePdf, FaFileWord, FaFileExcel } from 'react-icons/fa';
import { Dropdown } from 'primereact/dropdown';
import { useTranslation } from '../../../../i18n/hooks/useTranslation';
import { uiThemes } from '../../../../themes/ui-themes';
import {
  iconThemes,
  iconThemeGroupedOptions,
  ensureIconTheme,
  preloadIconThemes,
  onIconThemeLoaded
} from '../../../../themes/icon-themes';
import {
  SettingsPage,
  SettingsSection,
  SettingRow,
  notifySettingSaved
} from '../../../ui/SettingsPage';
import Icon from '../../../ui/Icon';
import IconColorControls from './IconColorControls';
import { canonicalVisibleIconThemeId } from '../../../../utils/iconThemeColor';
import { applySurfaceTint } from '../../../sidebar/tintIconSvg';
import { useIconColorTick } from '../../../../hooks/useIconColorTick';

export const FileExplorerSubTab = ({
  explorerColorTheme,
  setExplorerColorTheme,
  iconTheme,
  setIconTheme,
  iconThemeColorMode,
  setIconThemeColorMode,
  iconThemeColor,
  setIconThemeColor
}) => {
  const { t } = useTranslation('settings');
  const iconColorTick = useIconColorTick();
  void iconColorTick;
  const [iconPackTick, setIconPackTick] = useState(0);
  const visibleIconTheme = canonicalVisibleIconThemeId(iconTheme, { surface: 'file' });

  useEffect(() => {
    ensureIconTheme(iconTheme);
    preloadIconThemes();
    return onIconThemeLoaded(() => setIconPackTick((v) => v + 1));
  }, [iconTheme]);
  void iconPackTick;

  const themeColors = uiThemes[explorerColorTheme]?.colors || uiThemes.Light?.colors || {};
  const previewBg = themeColors.contentBackground || '#ffffff';
  const previewText = themeColors.dialogText || '#1e293b';
  const previewBorder = themeColors.contentBorder || '#e2e8f0';
  const previewHover = themeColors.sidebarHover || '#f1f5f9';

  const previewRows = [
    {
      icon: <FaFolder style={{ fontSize: '18px', color: themeColors.buttonPrimary || '#3b82f6', flexShrink: 0 }} />,
      name: t('appearance.fileExplorer.previewFolder'),
      meta: t('appearance.fileExplorer.folderToday'),
      active: true
    },
    {
      icon: <FaFilePdf style={{ fontSize: '17px', color: '#dc2626', flexShrink: 0 }} />,
      name: 'reporte.pdf',
      meta: t('appearance.fileExplorer.pdfYesterday')
    },
    {
      icon: <FaFileWord style={{ fontSize: '17px', color: '#2563eb', flexShrink: 0 }} />,
      name: 'arquitectura.docx',
      meta: t('appearance.fileExplorer.docTwoDays')
    },
    {
      icon: <FaFileExcel style={{ fontSize: '17px', color: '#16a34a', flexShrink: 0 }} />,
      name: 'inventario.xlsx',
      meta: t('appearance.fileExplorer.sheetThreeDays')
    }
  ];

  return (
    <SettingsPage
      title={t('sidebar.fileExplorer')}
      description={t('appearance.fileExplorer.description')}
    >
      <SettingsSection title={t('appearance.fileExplorer.visual')}>
        <div className="nt-settings-preview">
          <div className="nt-settings-preview__label">
            <Icon name="Eye" size={12} />
            <span>{t('appearance.fileExplorer.preview')}</span>
          </div>
          <div
            style={{
              background: previewBg,
              borderRadius: 'var(--nt-radius-md)',
              padding: 'var(--nt-space-2)',
              border: `1px solid ${previewBorder}`
            }}
          >
            {previewRows.map((row) => (
              <div
                key={row.name}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 'var(--nt-space-3)',
                  padding: '6px 10px',
                  borderRadius: 'var(--nt-radius-sm)',
                  background: row.active ? previewHover : 'transparent'
                }}
              >
                {row.icon}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: row.active ? 600 : 500, color: previewText, fontSize: 'var(--nt-text-base)' }}>
                    {row.name}
                  </div>
                  <div style={{ fontSize: 'var(--nt-text-xs)', color: previewText, opacity: 0.65 }}>
                    {row.meta}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <SettingRow
          icon="FolderOpen"
          label={t('appearance.fileExplorer.iconPack')}
          htmlFor="icon-theme"
          description={t('appearance.fileExplorer.iconPackDescription')}
          control={
            <Dropdown
              id="icon-theme"
              value={visibleIconTheme}
              options={iconThemeGroupedOptions}
              optionGroupLabel="label"
              optionGroupChildren="items"
              onChange={(e) => {
                ensureIconTheme(e.value);
                setIconTheme?.(e.value);
                notifySettingSaved();
              }}
              placeholder={t('appearance.sessionExplorer.selectTheme')}
              style={{ minWidth: '210px' }}
              itemTemplate={(option) => (
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {applySurfaceTint(iconThemes[option.value]?.icons?.folder, 'file', option.value)}
                  {option.label}
                </span>
              )}
            />
          }
        />

        <IconColorControls
          surface="file"
          mode={iconThemeColorMode}
          color={iconThemeColor}
          onModeChange={setIconThemeColorMode}
          onColorChange={setIconThemeColor}
          htmlId="icon-theme-color-mode"
        />

        <SettingRow
          icon="Palette"
          label={t('appearance.fileExplorer.colorScheme')}
          htmlFor="explorer-color-theme"
          description={t('appearance.fileExplorer.colorSchemeDescription')}
          control={
            <Dropdown
              id="explorer-color-theme"
              value={explorerColorTheme}
              options={Object.entries(uiThemes).map(([key, theme]) => ({ label: theme.name, value: key }))}
              onChange={(e) => {
                setExplorerColorTheme?.(e.value);
                notifySettingSaved();
              }}
              placeholder={t('appearance.sessionExplorer.selectTheme')}
              style={{ minWidth: '210px' }}
              itemTemplate={(option) => (
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: '50%',
                      background: uiThemes[option.value]?.colors?.buttonPrimary || '#3b82f6',
                      border: '1px solid rgba(128,128,128,0.35)'
                    }}
                  />
                  {option.label}
                </span>
              )}
            />
          }
        />
      </SettingsSection>
    </SettingsPage>
  );
};

export default FileExplorerSubTab;
