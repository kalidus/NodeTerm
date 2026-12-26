import React from 'react';
import '../styles/components/color-selector.css';
import { iconThemes } from '../themes/icon-themes';

/**
 * Selector de color compacto para carpetas
 */
export const ColorSelector = ({
  selectedColor,
  onColorChange,
  label = 'Color de la carpeta',
  className = '',
  iconTheme = 'material'
}) => {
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
    { name: 'Tema', value: themeDefaultColor },
    { name: 'Azul', value: '#007ad9' },
    { name: 'Verde', value: '#28a745' },
    { name: 'Rojo', value: '#dc3545' },
    { name: 'Naranja', value: '#fd7e14' },
    { name: 'Púrpura', value: '#6f42c1' },
    { name: 'Rosa', value: '#e83e8c' },
    { name: 'Amarillo', value: '#ffc107' },
    { name: 'Cian', value: '#17a2b8' },
    { name: 'Gris', value: '#6c757d' },
    { name: 'Índigo', value: '#6610f2' },
    { name: 'Turquesa', value: '#20c997' },
    { name: 'Coral', value: '#ff6b6b' }
  ];

  const isCustomColor = selectedColor && !colorPalette.some((color) => color.value === selectedColor);

  return (
    <div className={`color-selector ${className}`.trim()}>
      {label ? <label className="color-selector-label app-form-label">{label}</label> : null}
      <div className="color-palette">
        {colorPalette.map((color) => (
          <button
            key={`${color.name}-${color.value}`}
            type="button"
            className={`color-option${selectedColor === color.value ? ' selected' : ''}`}
            style={{ backgroundColor: color.value }}
            onClick={() => onColorChange(color.value)}
            title={color.name}
            aria-label={`Seleccionar color ${color.name}`}
          />
        ))}
        <button
          type="button"
          className={`color-option color-option-custom${isCustomColor ? ' selected' : ''}`}
          style={{ backgroundColor: isCustomColor ? selectedColor : 'transparent' }}
          onClick={() => document.getElementById('folder-custom-color-input')?.click()}
          title="Color personalizado"
          aria-label="Seleccionar color personalizado"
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
