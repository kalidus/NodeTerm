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

const MODE_OPTIONS = [
  { label: 'Del pack', value: 'pack' },
  { label: 'Del tema', value: 'theme' },
  { label: 'Personalizado', value: 'custom' }
];

export default function IconColorControls({
  surface,
  mode,
  color,
  onModeChange,
  onColorChange,
  htmlId,
  compact = false
}) {
  const tick = useIconColorTick();
  void tick;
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
          <span className="sap-value-label">Color iconos</span>
          <span className="sap-color-controls">
            <select
              className="sap-mode-select"
              value={currentMode}
              onChange={(e) => handleMode(e.target.value)}
              aria-label="Modo de color de iconos"
            >
              {MODE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </span>
        </div>
        {currentMode === 'custom' && (
          <div className="sap-value-row sap-value-row--static">
            <span className="sap-value-label">Color propio</span>
            <span className="sap-color-controls">
              <label
                className="sap-swatch"
                title="Color de los iconos"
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
        label="Color de los iconos"
        htmlFor={htmlId}
        description="Usa los colores del pack, el acento del tema de interfaz o un color propio."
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
          label="Color personalizado"
          htmlFor={`${htmlId}-custom`}
          description="Se aplica al pack seleccionado."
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
