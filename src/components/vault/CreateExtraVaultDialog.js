import React, { useEffect, useState } from 'react';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { Password } from 'primereact/password';
import { Button } from 'primereact/button';
import { Checkbox } from 'primereact/checkbox';
import vaultKeyring from '../../services/VaultKeyring';
import { useTranslation } from '../../i18n/hooks/useTranslation';

const CreateExtraVaultDialog = ({ visible, onHide, onCreated, showToast }) => {
  const { t } = useTranslation('vault');
  const { t: tCommon } = useTranslation('common');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (visible) {
      setName('');
      setPassword('');
      setConfirm('');
      setRemember(true);
      setError('');
      setLoading(false);
    }
  }, [visible]);

  const handleCreate = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError(t('extra.needName'));
      return;
    }
    if (!password || password.length < 6) {
      setError(t('extra.keyMin'));
      return;
    }
    if (password !== confirm) {
      setError(t('extra.keysMismatch'));
      return;
    }

    setLoading(true);
    setError('');
    try {
      const result = await window.electron?.vaults?.create?.({ name: trimmed });
      if (!result?.success || !result.vault) {
        throw new Error(result?.error || t('extra.createFailed'));
      }
      const unlock = await vaultKeyring.unlock(result.vault.id, password, {
        remember,
        encryptedBlob: undefined
      });
      if (!unlock.success) {
        throw new Error(unlock.error || t('extra.saveKeyFailed'));
      }
      showToast?.(
        'success',
        t('extra.created'),
        result.backup?.created
          ? t('extra.createdBackup', { name: trimmed })
          : t('extra.createdReady', { name: trimmed })
      );
      onCreated?.(result.vault);
      onHide?.();
    } catch (e) {
      setError(e?.message || t('extra.createError'));
      showToast?.('error', 'Vault', e?.message || t('extra.createError'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog
      header={t('extra.createTitle')}
      visible={!!visible}
      onHide={onHide}
      modal
      style={{ width: '440px' }}
      breakpoints={{ '960px': '90vw' }}
      footer={
        <div className="flex justify-content-end gap-2">
          <Button label={tCommon('buttons.create')} icon="pi pi-plus" onClick={handleCreate} loading={loading} />
          <Button label={tCommon('buttons.cancel')} className="p-button-text" onClick={onHide} disabled={loading} />
        </div>
      }
    >
      <div className="flex flex-column gap-3">
        <p className="m-0 text-sm" style={{ opacity: 0.85 }}>
          {t('extra.createHint')}
        </p>
        <div className="flex flex-column gap-2">
          <label htmlFor="new-vault-name">{t('extra.name')}</label>
          <InputText
            id="new-vault-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full"
            autoFocus
          />
        </div>
        <div className="flex flex-column gap-2">
          <label htmlFor="new-vault-password">{t('extra.masterKey')}</label>
          <Password
            id="new-vault-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            feedback
            toggleMask
            className="w-full"
            inputClassName="w-full"
          />
        </div>
        <div className="flex flex-column gap-2">
          <label htmlFor="new-vault-confirm">{t('extra.confirmKey')}</label>
          <Password
            id="new-vault-confirm"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            feedback={false}
            toggleMask
            className="w-full"
            inputClassName="w-full"
          />
        </div>
        <div className="flex align-items-center gap-2">
          <Checkbox
            inputId="new-vault-remember"
            checked={remember}
            onChange={(e) => setRemember(!!e.checked)}
          />
          <label htmlFor="new-vault-remember">{t('extra.remember')}</label>
        </div>
        {error ? <small className="p-error">{error}</small> : null}
      </div>
    </Dialog>
  );
};

export default CreateExtraVaultDialog;
