import React, { useState, useEffect } from 'react';
import { Password } from 'primereact/password';
import { useTranslation } from '../../../../i18n/hooks/useTranslation';
import SecureStorage from '../../../../services/SecureStorage';
import { appConfirm } from '../../../ui/AppConfirm';
import { SettingsPage, SettingsSection, SettingRow } from '../../../ui/SettingsPage';
import Toggle from '../../../ui/Toggle';
import Button from '../../../ui/Button';
import Badge from '../../../ui/Badge';

const MasterKeySubTab = ({
  onMasterPasswordConfigured,
  onMasterPasswordChanged,
  onMasterKeyWiped,
  showToast
}) => {
  const { t } = useTranslation('settings');
  const { t: tCommon } = useTranslation('common');
  const [secureStorage] = useState(() => new SecureStorage());

  const [hasMasterKey, setHasMasterKey] = useState(false);
  const [masterPassword, setMasterPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [rememberPassword, setRememberPassword] = useState(
    () => localStorage.getItem('nodeterm_remember_password') === 'true'
  );

  useEffect(() => {
    let isMounted = true;
    const checkMasterKey = async () => {
      try {
        const hasKey = await secureStorage.checkHasSavedMasterKey();
        if (isMounted) setHasMasterKey(hasKey);
        const rem = await secureStorage.isRememberPasswordEnabled();
        if (isMounted) setRememberPassword(rem);
      } catch (err) {
        console.warn('Error checking master key:', err);
      }
    };
    checkMasterKey();
    return () => { isMounted = false; };
  }, [secureStorage]);

  const validateMasterPassword = () =>
    masterPassword.length >= 6 && masterPassword === confirmPassword;

  const validatePasswordChange = () =>
    currentPassword.length >= 6 &&
    newPassword.length >= 6 &&
    newPassword === confirmNewPassword &&
    currentPassword !== newPassword;

  const hasEncryptedVaultData = () => {
    const vaultKeys = ['connections_encrypted', 'passwords_encrypted', 'documents_encrypted'];
    return vaultKeys.some((key) => {
      const value = localStorage.getItem(key);
      return value && value.trim() && value.trim() !== 'null';
    });
  };

  const handleSaveMasterPassword = async () => {
    if (!validateMasterPassword()) {
      showToast?.('error', t('security.masterPassword.errorTitle'), t('security.masterPassword.mismatch'));
      return;
    }
    if (hasEncryptedVaultData()) {
      showToast?.(
        'error',
        t('security.masterPassword.errorTitle'),
        t('security.masterPassword.alreadyEncrypted')
      );
      return;
    }

    setIsLoading(true);
    try {
      await secureStorage.saveMasterKey(masterPassword);
      setHasMasterKey(true);
      onMasterPasswordConfigured?.(masterPassword);
      setMasterPassword('');
      setConfirmPassword('');
      showToast?.('success', t('security.masterPassword.savedTitle'), t('security.masterPassword.savedDetail'));
    } catch (error) {
      console.error('Error guardando clave maestra:', error);
      showToast?.('error', t('security.masterPassword.errorTitle'), t('security.masterPassword.saveFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleChangeMasterPassword = async () => {
    if (!validatePasswordChange()) {
      showToast?.('error', t('security.masterPassword.errorTitle'), t('security.masterPassword.changeInvalid'));
      return;
    }

    setIsLoading(true);
    try {
      await secureStorage.changeMasterKey(currentPassword, newPassword);
      onMasterPasswordChanged?.(newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      showToast?.('success', t('security.masterPassword.changedTitle'), t('security.masterPassword.changedDetail'));
    } catch (error) {
      console.error('Error cambiando clave maestra:', error);
      showToast?.('error', t('security.masterPassword.errorTitle'), error.message || t('security.masterPassword.changeFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleRemoveMasterKey = async () => {
    const ok = await appConfirm({
      message: t('security.masterPassword.wipeConfirm'),
      header: t('security.masterPassword.wipeHeader'),
      severity: 'danger',
      acceptLabel: t('security.masterPassword.wipeAccept'),
      rejectLabel: tCommon('buttons.cancel')
    });
    if (!ok) return;

    try {
      await secureStorage.wipeAllVaultData();
      setHasMasterKey(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setMasterPassword('');
      setConfirmPassword('');
      onMasterKeyWiped?.();
    } catch (error) {
      console.error('Error eliminando clave maestra:', error);
      showToast?.('error', t('security.masterPassword.errorTitle'), error?.message || t('security.masterPassword.wipeFailed'));
    }
  };

  const handleRememberPasswordChange = async (checked) => {
    setRememberPassword(checked);
    try {
      await secureStorage.setRememberPassword(checked);
      showToast?.(
        checked ? 'success' : 'info',
        t('security.masterPassword.prefUpdated'),
        checked
          ? t('security.masterPassword.rememberOn')
          : t('security.masterPassword.rememberOff')
      );
    } catch (err) {
      console.error('Error actualizando recordar contraseña:', err);
    }
  };

  return (
    <SettingsPage
      title={t('security.masterPassword.pageTitle')}
      description={t('security.masterPassword.pageDescription')}
      showSavedIndicator={false}
      headerRight={
        <Badge variant={hasMasterKey ? 'success' : 'warning'} dot>
          {hasMasterKey ? t('security.masterPassword.configured') : t('security.masterPassword.notConfigured')}
        </Badge>
      }
    >
      <SettingsSection title={t('security.masterPassword.statusTitle')}>
        <SettingRow
          icon={hasMasterKey ? 'ShieldCheck' : 'ShieldAlert'}
          label={hasMasterKey ? t('security.masterPassword.statusActive') : t('security.masterPassword.statusMissing')}
          description={
            hasMasterKey
              ? t('security.masterPassword.statusActiveHint')
              : t('security.masterPassword.statusMissingHint')
          }
        />

        {hasMasterKey && (
          <SettingRow
            icon="KeyRound"
            label={t('security.masterPassword.rememberPassword')}
            htmlFor="remember-password-settings"
            description={t('security.masterPassword.rememberPasswordHint')}
            onRowClick={() => handleRememberPasswordChange(!rememberPassword)}
            control={
              <Toggle
                id="remember-password-settings"
                checked={rememberPassword}
                onChange={(val) => handleRememberPasswordChange(val)}
              />
            }
          />
        )}
      </SettingsSection>

      {!hasMasterKey ? (
        <SettingsSection
          title={t('security.masterPassword.configureTitle')}
          description={t('security.masterPassword.configureHint')}
        >
          <div className="nt-form-stack">
            <div className="nt-field">
              <label htmlFor="master-password" className="nt-field__label">
                {t('security.masterPassword.newPassword')}
              </label>
              <Password
                id="master-password"
                value={masterPassword}
                onChange={(e) => setMasterPassword(e.target.value)}
                placeholder={t('security.masterPassword.placeholders.minChars')}
                feedback={false}
                toggleMask
                disabled={isLoading}
              />
            </div>

            <div className="nt-field">
              <label htmlFor="confirm-password" className="nt-field__label">
                {t('security.masterPassword.confirmPassword')}
              </label>
              <Password
                id="confirm-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={t('security.masterPassword.placeholders.repeat')}
                feedback={false}
                toggleMask
                disabled={isLoading}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && validateMasterPassword()) handleSaveMasterPassword();
                }}
              />
            </div>

            <div className="nt-form-actions">
              <Button
                variant="primary"
                icon="Save"
                loading={isLoading}
                disabled={!validateMasterPassword()}
                onClick={handleSaveMasterPassword}
              >
                {t('security.masterPassword.buttons.save')}
              </Button>
            </div>
          </div>
        </SettingsSection>
      ) : (
        <>
          <SettingsSection
            title={t('security.masterPassword.changeTitle')}
            description={t('security.masterPassword.changeHint')}
          >
            <div className="nt-form-stack">
              <div className="nt-field">
                <label htmlFor="current-password" className="nt-field__label">
                  {t('security.masterPassword.currentPassword')}
                </label>
                <Password
                  id="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder={t('security.masterPassword.placeholders.current')}
                  feedback={false}
                  toggleMask
                  disabled={isLoading}
                />
              </div>

              <div className="nt-settings-grid-2">
                <div className="nt-field">
                  <label htmlFor="new-password" className="nt-field__label">
                    {t('security.masterPassword.newPassword')}
                  </label>
                  <Password
                    id="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={t('security.masterPassword.placeholders.new')}
                    feedback={false}
                    toggleMask
                    disabled={isLoading}
                  />
                </div>

                <div className="nt-field">
                  <label htmlFor="confirm-new-password" className="nt-field__label">
                    {t('security.masterPassword.confirmNewPassword')}
                  </label>
                  <Password
                    id="confirm-new-password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder={t('security.masterPassword.placeholders.repeatNew')}
                    feedback={false}
                    toggleMask
                    disabled={isLoading}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && validatePasswordChange()) handleChangeMasterPassword();
                    }}
                  />
                </div>
              </div>

              <div className="nt-form-actions">
                <Button
                  variant="primary"
                  icon="RefreshCw"
                  loading={isLoading}
                  disabled={!validatePasswordChange()}
                  onClick={handleChangeMasterPassword}
                >
                  {t('security.masterPassword.buttons.change')}
                </Button>
              </div>
            </div>
          </SettingsSection>

          <SettingsSection title={t('security.masterPassword.dangerTitle')}>
            <SettingRow
              icon="Trash2"
              label={t('security.masterPassword.resetLabel')}
              description={t('security.masterPassword.resetDescription')}
              control={
                <Button
                  variant="danger"
                  icon="Trash2"
                  disabled={isLoading}
                  onClick={handleRemoveMasterKey}
                >
                  {t('security.masterPassword.resetButton')}
                </Button>
              }
            />
          </SettingsSection>
        </>
      )}
    </SettingsPage>
  );
};

export default React.memo(MasterKeySubTab);
