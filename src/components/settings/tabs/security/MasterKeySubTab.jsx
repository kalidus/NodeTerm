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
      showToast?.('error', 'Error', 'Las contraseñas deben tener al menos 6 caracteres y coincidir');
      return;
    }
    if (hasEncryptedVaultData()) {
      showToast?.(
        'error',
        'Error',
        'Ya hay datos cifrados. Usa "Cambiar clave maestra" con la clave actual.'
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
      showToast?.('success', 'Clave configurada', 'Clave maestra configurada correctamente');
    } catch (error) {
      console.error('Error guardando clave maestra:', error);
      showToast?.('error', 'Error', 'Error al guardar la clave maestra');
    } finally {
      setIsLoading(false);
    }
  };

  const handleChangeMasterPassword = async () => {
    if (!validatePasswordChange()) {
      showToast?.('error', 'Error', 'Verifica que las contraseñas sean válidas y diferentes');
      return;
    }

    setIsLoading(true);
    try {
      await secureStorage.changeMasterKey(currentPassword, newPassword);
      onMasterPasswordChanged?.(newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      showToast?.('success', 'Clave actualizada', 'Clave maestra actualizada correctamente');
    } catch (error) {
      console.error('Error cambiando clave maestra:', error);
      showToast?.('error', 'Error', error.message || 'Error al cambiar la clave maestra');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRemoveMasterKey = async () => {
    const ok = await appConfirm({
      message:
        'Se borrarán permanentemente la clave maestra y todos los datos cifrados locales (conexiones, contraseñas, notas y sesiones). No se pueden recuperar. ¿Continuar?',
      header: 'Eliminar bóveda',
      severity: 'danger',
      acceptLabel: 'Eliminar todo',
      rejectLabel: 'Cancelar'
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
      showToast?.('error', 'Error', error?.message || 'Error al eliminar la clave maestra');
    }
  };

  const handleRememberPasswordChange = async (checked) => {
    setRememberPassword(checked);
    try {
      await secureStorage.setRememberPassword(checked);
      showToast?.(
        checked ? 'success' : 'info',
        'Preferencia actualizada',
        checked
          ? 'La clave se recordará de forma segura en este dispositivo'
          : 'Se pedirá la clave maestra al iniciar la aplicación'
      );
    } catch (err) {
      console.error('Error actualizando recordar contraseña:', err);
    }
  };

  return (
    <SettingsPage
      title="Clave maestra"
      description="Protege tus conexiones, contraseñas y notas locales mediante cifrado AES-256."
      showSavedIndicator={false}
      headerRight={
        <Badge variant={hasMasterKey ? 'success' : 'warning'} dot>
          {hasMasterKey ? 'Configurada' : 'Sin configurar'}
        </Badge>
      }
    >
      <SettingsSection title="Estado del cifrado">
        <SettingRow
          icon={hasMasterKey ? 'ShieldCheck' : 'ShieldAlert'}
          label={hasMasterKey ? 'Cifrado local activo' : 'Aún no has definido una clave maestra'}
          description={
            hasMasterKey
              ? 'Tus credenciales se cifran automáticamente antes de escribirse en disco o sincronizarse.'
              : 'Configura una clave maestra abajo para habilitar el cifrado y la sincronización segura.'
          }
        />

        {hasMasterKey && (
          <SettingRow
            icon="KeyRound"
            label={t('security.masterPassword.rememberPassword') || 'Recordar clave en este dispositivo'}
            htmlFor="remember-password-settings"
            description={
              t('security.masterPassword.rememberPasswordHint') ||
              'Guarda la clave en el llavero seguro del sistema para no pedirla en cada arranque.'
            }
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
          title={t('security.masterPassword.configureTitle') || 'Configurar clave maestra'}
          description="Elige una contraseña de al menos 6 caracteres. Si la olvidas no podrás recuperar los datos cifrados."
        >
          <div className="nt-form-stack">
            <div className="nt-field">
              <label htmlFor="master-password" className="nt-field__label">
                {t('security.masterPassword.newPassword') || 'Nueva clave maestra'}
              </label>
              <Password
                id="master-password"
                value={masterPassword}
                onChange={(e) => setMasterPassword(e.target.value)}
                placeholder={t('security.masterPassword.placeholders.minChars') || 'Mínimo 6 caracteres'}
                feedback={false}
                toggleMask
                disabled={isLoading}
              />
            </div>

            <div className="nt-field">
              <label htmlFor="confirm-password" className="nt-field__label">
                {t('security.masterPassword.confirmPassword') || 'Confirmar clave maestra'}
              </label>
              <Password
                id="confirm-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={t('security.masterPassword.placeholders.repeat') || 'Repetir la clave'}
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
                {t('security.masterPassword.buttons.save') || 'Guardar clave maestra'}
              </Button>
            </div>
          </div>
        </SettingsSection>
      ) : (
        <>
          <SettingsSection
            title={t('security.masterPassword.changeTitle') || 'Cambiar clave maestra'}
            description="Vuelve a cifrar todos tus datos con una clave diferente."
          >
            <div className="nt-form-stack">
              <div className="nt-field">
                <label htmlFor="current-password" className="nt-field__label">
                  {t('security.masterPassword.currentPassword') || 'Clave actual'}
                </label>
                <Password
                  id="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder={t('security.masterPassword.placeholders.current') || 'Clave maestra actual'}
                  feedback={false}
                  toggleMask
                  disabled={isLoading}
                />
              </div>

              <div className="nt-settings-grid-2">
                <div className="nt-field">
                  <label htmlFor="new-password" className="nt-field__label">
                    {t('security.masterPassword.newPassword') || 'Nueva clave maestra'}
                  </label>
                  <Password
                    id="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={t('security.masterPassword.placeholders.new') || 'Mínimo 6 caracteres'}
                    feedback={false}
                    toggleMask
                    disabled={isLoading}
                  />
                </div>

                <div className="nt-field">
                  <label htmlFor="confirm-new-password" className="nt-field__label">
                    {t('security.masterPassword.confirmNewPassword') || 'Confirmar nueva clave'}
                  </label>
                  <Password
                    id="confirm-new-password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder={t('security.masterPassword.placeholders.repeatNew') || 'Repetir la nueva clave'}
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
                  {t('security.masterPassword.buttons.change') || 'Actualizar clave'}
                </Button>
              </div>
            </div>
          </SettingsSection>

          <SettingsSection title="Zona de riesgo">
            <SettingRow
              icon="Trash2"
              label="Restablecer bóveda y borrar datos cifrados"
              description="Elimina de forma irreversible la clave maestra y todas las conexiones, contraseñas y notas locales."
              control={
                <Button
                  variant="danger"
                  icon="Trash2"
                  disabled={isLoading}
                  onClick={handleRemoveMasterKey}
                >
                  Eliminar bóveda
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
