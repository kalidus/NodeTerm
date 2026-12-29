import React, { useState, useEffect } from 'react';
import { Dialog } from 'primereact/dialog';
import { Password } from 'primereact/password';
import { Button } from 'primereact/button';
import { Checkbox } from 'primereact/checkbox';
import vaultKeyring from '../../services/VaultKeyring';
import { connectionVaultStorageKey } from '../../shared/vault-connection-trees';
import { useTranslation } from '../../i18n/hooks/useTranslation';

/**
 * Popup para desbloquear (o crear clave de) un vault extra de conexiones.
 */
const ExtraVaultUnlockDialog = ({
  visible,
  vault,
  mode = 'unlock', // 'unlock' | 'create'
  onHide,
  onSuccess,
  showToast
}) => {
  const { t } = useTranslation('vault');
  const { t: tCommon } = useTranslation('common');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (visible) {
      setPassword('');
      setConfirm('');
      setRemember(true);
      setError('');
      setLoading(false);
    }
  }, [visible, vault?.id]);

  const title =
    mode === 'create'
      ? t('extra.keyFor', { name: vault?.name || t('extra.vaultFallback') })
      : t('extra.unlockNamed', { name: vault?.name || t('extra.vaultFallback') });

  const handleSubmit = async () => {
    if (!vault?.id) return;
    if (!password || password.length < 6) {
      setError(t('extra.keyMin'));
      return;
    }
    if (mode === 'create' && password !== confirm) {
      setError(t('extra.keysMismatch'));
      return;
    }

    setLoading(true);
    setError('');
    try {
      const storageKey = connectionVaultStorageKey(vault.id);
      const encryptedBlob = localStorage.getItem(storageKey);
      const result = await vaultKeyring.unlock(vault.id, password, {
        remember,
        encryptedBlob: encryptedBlob || undefined
      });
      if (!result.success) {
        setError(result.error || t('extra.unlockFailed'));
        showToast?.('error', 'Vault', result.error || t('extra.wrongKey'));
        return;
      }
      onSuccess?.(vault.id, password);
      onHide?.();
    } catch (e) {
      setError(e?.message || 'Error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog
      header={title}
      visible={!!visible}
      onHide={onHide}
      modal
      style={{ width: '420px' }}
      breakpoints={{ '960px': '90vw' }}
      footer={
        <div className="flex justify-content-end gap-2">
          <Button
            label={mode === 'create' ? t('extra.createAndUnlock') : t('extra.unlock')}
            icon="pi pi-unlock"
            onClick={handleSubmit}
            loading={loading}
          />
          <Button label={tCommon('buttons.cancel')} className="p-button-text" onClick={onHide} disabled={loading} />
        </div>
      }
    >
      <div className="flex flex-column gap-3">
        <p className="m-0 text-sm" style={{ opacity: 0.85 }}>
          {mode === 'create'
            ? t('extra.createHintKey')
            : t('extra.unlockHint')}
        </p>
        <div className="flex flex-column gap-2">
          <label htmlFor="extra-vault-password">{t('extra.masterKey')}</label>
          <Password
            id="extra-vault-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            feedback={mode === 'create'}
            toggleMask
            className="w-full"
            inputClassName="w-full"
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSubmit();
            }}
          />
        </div>
        {mode === 'create' && (
          <div className="flex flex-column gap-2">
            <label htmlFor="extra-vault-confirm">{t('extra.confirmKey')}</label>
            <Password
              id="extra-vault-confirm"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              feedback={false}
              toggleMask
              className="w-full"
              inputClassName="w-full"
            />
          </div>
        )}
        <div className="flex align-items-center gap-2">
          <Checkbox
            inputId="extra-vault-remember"
            checked={remember}
            onChange={(e) => setRemember(!!e.checked)}
          />
          <label htmlFor="extra-vault-remember">{t('extra.remember')}</label>
        </div>
        {error ? <small className="p-error">{error}</small> : null}
      </div>
    </Dialog>
  );
};

export default ExtraVaultUnlockDialog;
