import React from 'react';
import '../styles/components/color-selector.css';
import { iconThemes } from '../themes/icon-themes';
import { useTranslation } from '../i18n/hooks/useTranslation';

/**
 * Selector de color compacto para carpetas
 */
export const ColorSelector = ({
  selectedColor,
  onColorChange,
  label,
  className = '',
  iconTheme = 'material'
}) => {
  const { t } = useTranslation('settings');
  const resolvedLabel = label == null || label === '' ? t('colorSelectorUi.folderColor') : label;

  const getThemeDefaultColor = (themeName) => {
    const theme = iconThemes[themeName];
    if (!theme || !theme.icons || !theme.icons.folder) return '#5e81ac';

    const folderIcon = theme.icons.folder;

    if (folderIcon.props && folderIcon.props.fill && folderIcon.props.fill !== 'none') {
      return folderIcon.props.fill;
    }

    if (folderIcon.props && folderIcon.props.stroke) {
      return folderIcon.props.stroke;
    }

    if (folderIcon.props && folderIcon.props.children) {
      const children = Array.isArray(folderIcon.props.children)
        ? folderIcon.props.children
        : [folderIcon.props.children];

      for (const child of children) {
        if (child.props && child.props.fill && child.props.fill !== 'none') {
          return child.props.fill;
        }
        if (child.props && child.props.stroke) {
          return child.props.stroke;
        }
      }
    }

    return '#5e81ac';
  };

  const themeDefaultColor = getThemeDefaultColor(iconTheme);

  const colorPalette = [
    { id: 'theme', name: t('colorSelectorUi.theme'), value: themeDefaultColor },
    { id: 'blue', name: t('colorSelectorUi.blue'), value: '#007ad9' },
    { id: 'green', name: t('colorSelectorUi.green'), value: '#28a745' },
    { id: 'red', name: t('colorSelectorUi.red'), value: '#dc3545' },
    { id: 'orange', name: t('colorSelectorUi.orange'), value: '#fd7e14' },
    { id: 'purple', name: t('colorSelectorUi.purple'), value: '#6f42c1' },
    { id: 'pink', name: t('colorSelectorUi.pink'), value: '#e83e8c' },
    { id: 'yellow', name: t('colorSelectorUi.yellow'), value: '#ffc107' },
    { id: 'cyan', name: t('colorSelectorUi.cyan'), value: '#17a2b8' },
    { id: 'gray', name: t('colorSelectorUi.gray'), value: '#6c757d' },
    { id: 'indigo', name: t('colorSelectorUi.indigo'), value: '#6610f2' },
    { id: 'turquoise', name: t('colorSelectorUi.turquoise'), value: '#20c997' },
    { id: 'coral', name: t('colorSelectorUi.coral'), value: '#ff6b6b' }
  ];

  const isCustomColor = selectedColor && !colorPalette.some((color) => color.value === selectedColor);

  return (
    <div className={`color-selector ${className}`.trim()}>
      {resolvedLabel ? <label className="color-selector-label app-form-label">{resolvedLabel}</label> : null}
      <div className="color-palette">
        {colorPalette.map((color) => (
          <button
            key={`${color.id}-${color.value}`}
            type="button"
            className={`color-option${selectedColor === color.value ? ' selected' : ''}`}
            style={{ backgroundColor: color.value }}
            onClick={() => onColorChange(color.value)}
            title={color.name}
            aria-label={t('colorSelectorUi.selectColor', { name: color.name })}
          />
        ))}
        <button
          type="button"
          className={`color-option color-option-custom${isCustomColor ? ' selected' : ''}`}
          style={{ backgroundColor: isCustomColor ? selectedColor : 'transparent' }}
          onClick={() => document.getElementById('folder-custom-color-input')?.click()}
          title={t('colorSelectorUi.custom')}
          aria-label={t('colorSelectorUi.selectCustom')}
        >
          <span aria-hidden="true">+</span>
          <input
            id="folder-custom-color-input"
            type="color"
            value={selectedColor || themeDefaultColor}
            onChange={(e) => onColorChange(e.target.value)}
            style={{ display: 'none' }}
          />
        </button>
      </div>
    </div>
  );
};

export default ColorSelector;
