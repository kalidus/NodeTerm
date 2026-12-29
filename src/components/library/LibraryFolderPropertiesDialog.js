import React, { useEffect, useState } from 'react';
import AppDialog from '../ui/AppDialog';
import { formatFileSize } from '../../shared/library-mime';
import { useTranslation } from '../../i18n/hooks/useTranslation';

function OptionList({ name, options, value, onChange, disabled }) {
  return (
    <div className="library-props__options">
      {options.map((option) => (
        <label
          key={option.value}
          className={`library-props__option${value === option.value ? ' is-selected' : ''}`}
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            disabled={disabled}
            onChange={() => onChange(option.value)}
          />
          <i className={option.icon} />
          <span className="library-props__option-body">
            <span className="library-props__option-title">{option.title}</span>
            <span className="library-props__option-text">{option.text}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

/**
 * Propiedades de una carpeta de la Biblioteca: cifrado y sincronización.
 * Al aceptar, el contenedor convierte los blobs si cambia el modo de cifrado.
 *
 * @param {{ visible: boolean, folder: object|null, policy: object,
 *           inheritedPolicy: object, stats: { files: number, bytes: number },
 *           vaultUnlocked: boolean, onHide: Function, onConfirm: Function }} props
 */
const LibraryFolderPropertiesDialog = ({
  visible,
  folder,
  policy,
  inheritedPolicy,
  stats,
  vaultUnlocked,
  onHide,
  onConfirm
}) => {
  const { t } = useTranslation('notes');
  const { t: tCommon } = useTranslation('common');
  const [vaultMode, setVaultMode] = useState('plain');
  const [syncMode, setSyncMode] = useState('none');

  const vaultOptions = [
    {
      value: 'plain',
      icon: 'pi pi-unlock',
      title: t('dialog.plainTitle'),
      text: t('dialog.plainText')
    },
    {
      value: 'encrypted',
      icon: 'pi pi-lock',
      title: t('dialog.encryptedTitle'),
      text: t('dialog.encryptedText')
    }
  ];

  const syncOptions = [
    {
      value: 'none',
      icon: 'pi pi-desktop',
      title: t('dialog.localOnlyTitle'),
      text: t('dialog.localOnlyText')
    },
    {
      value: 'nextcloud',
      icon: 'pi pi-cloud',
      title: t('dialog.syncTitle'),
      text: t('dialog.syncText')
    }
  ];

  useEffect(() => {
    if (!visible) return;
    setVaultMode(policy?.vaultMode === 'encrypted' ? 'encrypted' : 'plain');
    setSyncMode(policy?.syncMode === 'nextcloud' ? 'nextcloud' : 'none');
  }, [visible, policy?.vaultMode, policy?.syncMode]);

  const vaultChanged = vaultMode !== (policy?.vaultMode || 'plain');
  const needsUnlock = vaultChanged && !vaultUnlocked;
  const fileCount = stats?.files || 0;

  return (
    <AppDialog
      headerTitle={folder?.label ? t('dialog.folderPropertiesNamed', { name: folder.label }) : t('dialog.folderProperties')}
      headerIcon="pi pi-sliders-h"
      visible={visible}
      onHide={onHide}
      size="md"
      confirmLabel={tCommon('buttons.save')}
      confirmIcon="pi pi-check"
      confirmDisabled={needsUnlock}
      onConfirm={() => onConfirm({ vaultMode, syncMode })}
    >
      <div className="library-props">
        <div className="library-props__summary">
          <span>
            <i className="pi pi-file" /> {fileCount === 1 ? t('dialog.filesInFolder', { count: fileCount }) : t('dialog.filesInFolderPlural', { count: fileCount })}
          </span>
          {stats?.bytes ? <span><i className="pi pi-database" /> {formatFileSize(stats.bytes)}</span> : null}
        </div>

        <section className="library-props__section">
          <h4>{t('dialog.encryptionOnDisk')}</h4>
          <OptionList name="vaultMode" options={vaultOptions} value={vaultMode} onChange={setVaultMode} />
          {inheritedPolicy?.inheritedFrom ? (
            <p className="library-props__hint">
              <i className="pi pi-info-circle" /> {t('dialog.inheritHint')}
            </p>
          ) : null}
          {needsUnlock ? (
            <p className="library-props__hint library-props__hint--warn">
              <i className="pi pi-exclamation-triangle" /> {t('dialog.unlockToEncrypt')}
            </p>
          ) : null}
          {vaultChanged && vaultUnlocked ? (
            <p className="library-props__hint library-props__hint--warn">
              <i className="pi pi-exclamation-triangle" /> {fileCount === 1 ? t('dialog.rewriteWarning', { count: fileCount }) : t('dialog.rewriteWarningPlural', { count: fileCount })}
            </p>
          ) : null}
        </section>

        <section className="library-props__section">
          <h4>{t('dialog.savedCopies')}</h4>
          <OptionList name="syncMode" options={syncOptions} value={syncMode} onChange={setSyncMode} />
          <p className="library-props__hint">
            <i className="pi pi-info-circle" /> {t('dialog.mountHintProps')}
          </p>
        </section>
      </div>
    </AppDialog>
  );
};

export default React.memo(LibraryFolderPropertiesDialog);
