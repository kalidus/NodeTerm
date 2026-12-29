import React from 'react';
import { Dropdown } from 'primereact/dropdown';
import {
  ICON_COLOR_SURFACES,
  persistIconColorSetting,
  readIconColorMode,
  readIconCustomColor,
  readUiAccentColor
} from '../../../../utils/iconThemeColor';
import { useIconColorTick } from '../../../../hooks/useIconColorTick';
import { SettingRow, notifySettingSaved } from '../../../ui/SettingsPage';
import { useTranslation } from '../../../../i18n/hooks/useTranslation';

export default function IconColorControls({
  surface,
  mode,
  color,
  onModeChange,
  onColorChange,
  htmlId,
  compact = false
}) {
  const { t } = useTranslation('settings');
  const tick = useIconColorTick();
  void tick;
  const MODE_OPTIONS = [
    { label: t('appearance.iconColor.fromPack'), value: 'pack' },
    { label: t('appearance.iconColor.fromTheme'), value: 'theme' },
    { label: t('appearance.iconColor.custom'), value: 'custom' }
  ];
  const keys = ICON_COLOR_SURFACES[surface];
  const currentMode = mode || readIconColorMode(surface);
  const currentColor = color || readIconCustomColor(surface) || readUiAccentColor();

  const handleMode = (value) => {
    persistIconColorSetting(keys.modeKey, value);
    onModeChange?.(value);
    notifySettingSaved();
  };

  const handleColor = (value) => {
    persistIconColorSetting(keys.colorKey, value);
    if (currentMode !== 'custom') {
      persistIconColorSetting(keys.modeKey, 'custom');
      onModeChange?.('custom');
    }
    onColorChange?.(value);
    notifySettingSaved();
  };

  if (compact) {
    return (
      <>
        <div className="sap-value-row sap-value-row--static">
          <span className="sap-value-label">{t('appearance.iconColor.compactLabel')}</span>
          <span className="sap-color-controls">
            <select
              className="sap-mode-select"
              value={currentMode}
              onChange={(e) => handleMode(e.target.value)}
              aria-label={t('appearance.iconColor.modeAria')}
            >
              {MODE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </span>
        </div>
        {currentMode === 'custom' && (
          <div className="sap-value-row sap-value-row--static">
            <span className="sap-value-label">{t('appearance.iconColor.ownColor')}</span>
            <span className="sap-color-controls">
              <label
                className="sap-swatch"
                title={t('appearance.iconColor.title')}
                style={{ background: currentColor }}
              >
                <input
                  type="color"
                  value={currentColor}
                  onChange={(e) => handleColor(e.target.value)}
                />
              </label>
              <input
                type="text"
                className="sap-hex"
                value={currentColor}
                onChange={(e) => handleColor(e.target.value)}
              />
            </span>
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <SettingRow
        icon="Palette"
        label={t('appearance.iconColor.title')}
        htmlFor={htmlId}
        description={t('appearance.iconColor.description')}
        control={
          <Dropdown
            id={htmlId}
            value={currentMode}
            options={MODE_OPTIONS}
            onChange={(e) => handleMode(e.value)}
            style={{ minWidth: '210px' }}
          />
        }
      />
      {currentMode === 'custom' && (
        <SettingRow
          icon="Palette"
          label={t('appearance.iconColor.customLabel')}
          htmlFor={`${htmlId}-custom`}
          description={t('appearance.iconColor.customDescription')}
          control={
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--nt-space-2)' }}>
              <input
                type="color"
                id={`${htmlId}-custom`}
                value={currentColor}
                onChange={(e) => handleColor(e.target.value)}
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
              <span style={{ fontFamily: 'var(--nt-font-mono)', fontSize: 'var(--nt-text-xs)', color: 'var(--nt-color-text-muted)' }}>
                {currentColor}
              </span>
            </div>
          }
        />
      )}
    </>
  );
}
