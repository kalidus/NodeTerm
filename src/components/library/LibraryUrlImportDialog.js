import React, { useEffect, useState } from 'react';
import { InputText } from 'primereact/inputtext';
import AppDialog from '../ui/AppDialog';
import { useTranslation } from '../../i18n/hooks/useTranslation';

/**
 * Pide una URL. Por defecto se abre sin copiarla; la casilla la guarda en NodeTerm.
 */
const LibraryUrlImportDialog = ({ visible, folderLabel, defaultSaveCopy = false, onHide, onConfirm }) => {
  const { t } = useTranslation('notes');
  const [url, setUrl] = useState('');
  const [allowPrivate, setAllowPrivate] = useState(false);
  const [saveCopy, setSaveCopy] = useState(false);

  useEffect(() => {
    if (visible) {
      setUrl('');
      setAllowPrivate(false);
      setSaveCopy(!!defaultSaveCopy);
    }
  }, [visible, defaultSaveCopy]);

  const trimmed = url.trim();
  const valid = /^https?:\/\/\S+$/i.test(trimmed);

  const submit = () => {
    if (!valid) return;
    onConfirm(trimmed, { allowPrivate, saveCopy });
  };

  return (
    <AppDialog
      headerTitle={t('dialog.addFromUrl')}
      headerIcon="pi pi-cloud-download"
      visible={visible}
      onHide={onHide}
      size="sm"
      confirmLabel={saveCopy ? t('toast.saveCopy') : t('menu.open')}
      confirmIcon={saveCopy ? 'pi pi-save' : 'pi pi-eye'}
      confirmDisabled={!valid}
      onConfirm={submit}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <label htmlFor="library-url" style={{ fontWeight: 600, fontSize: '0.875rem' }}>
          {t('dialog.fileUrl')}
        </label>
        <InputText
          id="library-url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={t('dialog.urlPlaceholder')}
          autoFocus
          onKeyDown={(e) => e.key === 'Enter' && submit()}
        />
        <span style={{ fontSize: '0.75rem', opacity: 0.7 }}>
          {saveCopy
            ? t('dialog.saveCopyIn', { where: folderLabel ? t('dialog.inFolder', { name: folderLabel }) : t('dialog.inNodeterm') })
            : t('dialog.openWithoutCopy')}
        </span>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.78rem', opacity: 0.85 }}>
          <input
            type="checkbox"
            checked={saveCopy}
            onChange={(e) => setSaveCopy(e.target.checked)}
          />
          {t('dialog.alsoSaveCopy')}
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.78rem', opacity: 0.85 }}>
          <input
            type="checkbox"
            checked={allowPrivate}
            onChange={(e) => setAllowPrivate(e.target.checked)}
          />
          {t('dialog.allowPrivate')}
        </label>
      </div>
    </AppDialog>
  );
};

export default React.memo(LibraryUrlImportDialog);
