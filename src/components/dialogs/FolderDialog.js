import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { InputText } from 'primereact/inputtext';
import { ColorSelector } from '../ColorSelector';
import {
  FolderIconRenderer,
  FolderIconPresets,
  IconCategories,
  resolveFolderPreset
} from '../FolderIconSelector';
import { iconThemes } from '../../themes/icon-themes';
import { useTranslation } from '../../i18n/hooks/useTranslation';
import AppDialog from '../ui/AppDialog';

const CATEGORY_ORDER = ['general', 'sysadmin', 'notes'];
const CATEGORY_SHORT_LABELS = {
  general: 'General',
  sysadmin: 'Sistemas',
  notes: 'Notas'
};

// --- FolderDialog: catálogo original inline (sin segundo modal) ---
export function FolderDialog({
  visible,
  onHide,
  mode = 'new',
  folderName, setFolderName,
  folderColor, setFolderColor,
  folderIcon = null,
  setFolderIcon,
  onConfirm,
  loading = false,
  iconTheme = 'material'
}) {
  const { t } = useTranslation('dialogs');
  const { t: tCommon } = useTranslation('common');

  const isEdit = mode === 'edit';
  const [localFolderIcon, setLocalFolderIcon] = useState(folderIcon || null);
  const [activeCategory, setActiveCategory] = useState('general');

  const currentFolderIcon = folderIcon !== undefined ? folderIcon : localFolderIcon;
  const selectedPreset = resolveFolderPreset(currentFolderIcon);
  const selectedId = selectedPreset?.id || null;

  const themeIcon = useMemo(() => {
    const theme = iconThemes[iconTheme] || iconThemes.material;
    return theme?.icons?.folder || null;
  }, [iconTheme]);

  const categories = useMemo(
    () => CATEGORY_ORDER.map((id) => IconCategories[id]).filter(Boolean),
    []
  );

  const categoryPresets = useMemo(
    () => Object.values(FolderIconPresets).filter(
      (preset) => preset.category === activeCategory && preset.id !== 'general'
    ),
    [activeCategory]
  );

  useEffect(() => {
    if (folderIcon !== undefined) {
      setLocalFolderIcon(folderIcon);
    }
  }, [folderIcon]);

  useEffect(() => {
    if (!visible) return;
    if (selectedPreset?.category) {
      setActiveCategory(selectedPreset.category);
      return;
    }
    setActiveCategory('general');
  }, [visible, selectedPreset]);

  const handleIconSelect = useCallback((iconId) => {
    const iconToSet = !iconId || iconId === 'general' ? null : iconId;
    setLocalFolderIcon(iconToSet);
    if (typeof setFolderIcon === 'function') {
      try {
        setFolderIcon(iconToSet);
      } catch (error) {
        console.error('Error al llamar setFolderIcon:', error);
      }
    }
  }, [setFolderIcon]);

  const renderThemeIcon = () => {
    const color = folderColor || 'var(--ui-dialog-text, currentColor)';
    if (themeIcon) {
      return React.cloneElement(themeIcon, {
        width: 44,
        height: 44,
        style: {
          ...themeIcon.props.style,
          color,
          width: '44px',
          height: '44px'
        }
      });
    }
    return <i className="pi pi-folder" aria-hidden="true" style={{ fontSize: 40, color }} />;
  };

  return (
    <AppDialog
      headerIcon={`pi ${isEdit ? 'pi-pencil' : 'pi-folder-plus'}`}
      headerTitle={isEdit ? t('folder.title.edit') : t('folder.title.new')}
      visible={visible}
      size="md"
      onHide={onHide}
      className="folder-dialog"
      cancelLabel={tCommon('buttons.cancel')}
      confirmLabel={isEdit ? t('folder.buttons.saveChanges') : t('folder.buttons.create')}
      confirmIcon={isEdit ? 'pi pi-save' : 'pi pi-plus'}
      loading={loading}
      confirmDisabled={!folderName?.trim()}
      onConfirm={() => {
        const stored = selectedPreset && selectedPreset.id !== 'general' ? selectedPreset.id : null;
        if (typeof setFolderIcon === 'function') {
          setFolderIcon(stored);
        }
        onConfirm();
      }}
    >
      <div className="folder-dialog-body">
        <div className="app-form-field">
          <label htmlFor="folderName" className="app-form-label">{t('folder.fields.name')}</label>
          <InputText
            id="folderName"
            value={folderName}
            onChange={(e) => setFolderName(e.target.value)}
            placeholder={t('folder.placeholders.name')}
            className="folder-name-input"
            autoFocus
          />
        </div>

        <div className="app-form-field">
          <label className="app-form-label">{t('folder.fields.icon')}</label>
          <div className="folder-icon-category-tabs" role="tablist" aria-label={t('folder.fields.icon')}>
            {categories.map((category) => {
              const isActive = activeCategory === category.id;
              return (
                <button
                  key={category.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`folder-icon-category-tab${isActive ? ' is-active' : ''}`}
                  onClick={() => setActiveCategory(category.id)}
                >
                  <span aria-hidden="true">{category.icon}</span>
                  <span>{CATEGORY_SHORT_LABELS[category.id] || category.name}</span>
                </button>
              );
            })}
          </div>

          <div className="folder-icon-grid" role="listbox" aria-label={t('folder.fields.icon')}>
            {activeCategory === 'general' && (
              <button
                type="button"
                role="option"
                aria-selected={!selectedId}
                title={t('folder.icon.themeIcon')}
                className={`folder-icon-cell${!selectedId ? ' is-selected' : ''}`}
                onClick={() => handleIconSelect(null)}
              >
                {renderThemeIcon()}
              </button>
            )}
            {categoryPresets.map((preset) => {
              const isSelected = selectedId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  title={preset.name}
                  className={`folder-icon-cell${isSelected ? ' is-selected' : ''}`}
                  onClick={() => handleIconSelect(preset.id)}
                >
                  <FolderIconRenderer preset={preset} pixelSize={48} />
                </button>
              );
            })}
          </div>
        </div>

        <div className="app-form-field folder-dialog-color-field">
          <ColorSelector
            selectedColor={folderColor}
            onColorChange={setFolderColor}
            label={t('folder.fields.color')}
            iconTheme={iconTheme}
          />
        </div>
      </div>
    </AppDialog>
  );
}
