import React, { useState, useEffect, useCallback } from 'react';
import { InputText } from 'primereact/inputtext';
import { useTranslation } from '../i18n/hooks/useTranslation';
import { presetManager } from '../utils/presetManager';
import AppDialog from './ui/AppDialog';
import {
  SettingsPage,
  SettingsSection,
  notifySettingSaved
} from './ui/SettingsPage';
import Button from './ui/Button';
import Badge from './ui/Badge';

const PresetSelector = () => {
  const { t } = useTranslation('settings');

  const [allPresets, setAllPresets] = useState(() => presetManager.getAllPresets());
  const [activePresetId, setActivePresetId] = useState(() => presetManager.getActivePresetId());
  const [saveDialogVisible, setSaveDialogVisible] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [newPresetIcon, setNewPresetIcon] = useState('⭐');
  const [renameDialogVisible, setRenameDialogVisible] = useState(false);
  const [renameTarget, setRenameTarget] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [confirmUpdateId, setConfirmUpdateId] = useState(null);
  const [applyingId, setApplyingId] = useState(null);

  const refresh = useCallback(() => {
    setAllPresets(presetManager.getAllPresets());
    setActivePresetId(presetManager.getActivePresetId());
  }, []);

  useEffect(() => presetManager.subscribe(refresh), [refresh]);

  const handleApply = (preset) => {
    setApplyingId(preset.id);
    presetManager.applyPreset(preset);
    setActivePresetId(preset.id);
    notifySettingSaved();
    setTimeout(() => setApplyingId(null), 500);
  };

  const handleSaveOpen = () => {
    setNewPresetName('');
    setNewPresetIcon('⭐');
    setSaveDialogVisible(true);
  };

  const handleSaveConfirm = () => {
    const name = newPresetName.trim();
    if (!name) return;
    presetManager.saveCurrentAsPreset(name, newPresetIcon || '⭐');
    setSaveDialogVisible(false);
    notifySettingSaved();
  };

  const handleRenameOpen = (preset) => {
    setRenameTarget(preset);
    setRenameValue(preset.name);
    setRenameDialogVisible(true);
  };

  const handleRenameConfirm = () => {
    if (renameTarget && renameValue.trim()) {
      presetManager.renameUserPreset(renameTarget.id, renameValue.trim());
      notifySettingSaved();
    }
    setRenameDialogVisible(false);
    setRenameTarget(null);
  };

  const handleUpdateConfirm = (id) => {
    presetManager.updateUserPreset(id);
    setConfirmUpdateId(null);
    notifySettingSaved();
  };

  const handleDeleteConfirm = (id) => {
    presetManager.deleteUserPreset(id);
    setConfirmDeleteId(null);
  };

  const builtins = allPresets.filter(p => p.isBuiltin);
  const userPresets = allPresets.filter(p => !p.isBuiltin);

  const renderPresetCard = (preset) => {
    const isActive = activePresetId === preset.id;
    const isApplying = applyingId === preset.id;
    const isConfirmingDelete = confirmDeleteId === preset.id;
    const isConfirmingUpdate = confirmUpdateId === preset.id;

    return (
      <div
        key={preset.id}
        className={`nt-preset-card ${isActive ? 'is-active' : ''}`}
        title={preset.description || preset.name}
      >
        <div className="nt-preset-card__top">
          <div className="nt-preset-card__info">
            <span className="nt-preset-card__icon">{preset.icon || '🎨'}</span>
            <div className="nt-preset-card__meta">
              <span className="nt-preset-card__name">{preset.name}</span>
              {preset.description ? (
                <span className="nt-preset-card__desc">{preset.description}</span>
              ) : null}
            </div>
          </div>

          {isActive ? (
            <Badge variant="accent" icon="Check">
              {t('presets.active') || 'Activo'}
            </Badge>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              loading={isApplying}
              onClick={() => handleApply(preset)}
            >
              {t('presets.apply') || 'Aplicar'}
            </Button>
          )}
        </div>

        {!preset.isBuiltin && (
          <div className="nt-preset-card__footer">
            {isConfirmingUpdate ? (
              <>
                <Button variant="primary" size="sm" icon="Check" iconOnly title="Sobrescribir" onClick={() => handleUpdateConfirm(preset.id)} />
                <Button variant="ghost" size="sm" icon="X" iconOnly title="Cancelar" onClick={() => setConfirmUpdateId(null)} />
              </>
            ) : (
              <Button variant="ghost" size="sm" icon="RefreshCw" iconOnly title={t('presets.update') || 'Actualizar con el estado actual'} onClick={() => setConfirmUpdateId(preset.id)} />
            )}

            <Button variant="ghost" size="sm" icon="Pencil" iconOnly title={t('presets.rename') || 'Renombrar'} onClick={() => handleRenameOpen(preset)} />

            {isConfirmingDelete ? (
              <>
                <Button variant="danger" size="sm" icon="Check" iconOnly title="Confirmar borrado" onClick={() => handleDeleteConfirm(preset.id)} />
                <Button variant="ghost" size="sm" icon="X" iconOnly title="Cancelar" onClick={() => setConfirmDeleteId(null)} />
              </>
            ) : (
              <Button variant="ghost" size="sm" icon="Trash2" iconOnly title={t('presets.delete') || 'Eliminar'} onClick={() => setConfirmDeleteId(preset.id)} style={{ color: 'var(--nt-color-danger)' }} />
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <SettingsPage
      wide
      title={t('presets.title') || 'Presets visuales'}
      description={t('presets.description') || 'Guarda y restaura combinaciones completas de tema, tipografía e iconos con un clic.'}
      headerRight={
        <Button variant="primary" size="sm" icon="Plus" onClick={handleSaveOpen}>
          {t('presets.saveCurrent') || 'Guardar actual…'}
        </Button>
      }
    >
      {userPresets.length > 0 && (
        <SettingsSection title={t('presets.custom') || 'Mis presets'} padded>
          <div className="nt-preset-grid">
            {userPresets.map(renderPresetCard)}
          </div>
        </SettingsSection>
      )}

      <SettingsSection title={t('presets.builtin') || 'Presets incluidos'} padded>
        <div className="nt-preset-grid">
          {builtins.map(renderPresetCard)}
        </div>
      </SettingsSection>

      <AppDialog
        headerTitle={t('presets.saveDialogTitle') || 'Guardar como preset'}
        headerIcon="pi pi-save"
        visible={saveDialogVisible}
        size="sm"
        onHide={() => setSaveDialogVisible(false)}
        cancelLabel={t('presets.cancel') || 'Cancelar'}
        confirmLabel={t('presets.save') || 'Guardar'}
        confirmIcon="pi pi-check"
        confirmDisabled={!newPresetName.trim()}
        onConfirm={handleSaveConfirm}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--nt-space-3)' }}>
          <div className="nt-field">
            <label className="nt-field__label">
              {t('presets.nameLabel') || 'Nombre del preset'}
            </label>
            <InputText
              value={newPresetName}
              onChange={e => setNewPresetName(e.target.value)}
              placeholder={t('presets.namePlaceholder') || 'Ej: Mi entorno de trabajo'}
              style={{ width: '100%' }}
              autoFocus
              onKeyDown={e => { if (e.key === 'Enter') handleSaveConfirm(); }}
            />
          </div>
          <div className="nt-field">
            <label className="nt-field__label">
              {t('presets.iconLabel') || 'Icono (emoji)'}
            </label>
            <InputText
              value={newPresetIcon}
              onChange={e => setNewPresetIcon(e.target.value)}
              placeholder="⭐"
              style={{ width: '80px', textAlign: 'center', fontSize: '1.1rem' }}
              maxLength={2}
            />
          </div>
        </div>
      </AppDialog>

      <AppDialog
        headerTitle={t('presets.renameDialogTitle') || 'Renombrar preset'}
        headerIcon="pi pi-pencil"
        visible={renameDialogVisible}
        size="sm"
        onHide={() => setRenameDialogVisible(false)}
        cancelLabel={t('presets.cancel') || 'Cancelar'}
        confirmLabel={t('presets.rename') || 'Renombrar'}
        confirmIcon="pi pi-check"
        confirmDisabled={!renameValue.trim()}
        onConfirm={handleRenameConfirm}
      >
        <InputText
          value={renameValue}
          onChange={e => setRenameValue(e.target.value)}
          style={{ width: '100%' }}
          autoFocus
          onKeyDown={e => { if (e.key === 'Enter') handleRenameConfirm(); }}
        />
      </AppDialog>
    </SettingsPage>
  );
};

export default PresetSelector;
