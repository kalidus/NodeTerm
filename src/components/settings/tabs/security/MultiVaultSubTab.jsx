import React, { useCallback, useEffect, useState } from 'react';
import { InputText } from 'primereact/inputtext';
import { isMultiVaultEnabled, setMultiVaultEnabled } from '../../../../utils/multiVaultFlag';
import { DEFAULT_VAULT_ID } from '../../../../utils/activeConnectionVault';
import vaultKeyring from '../../../../services/VaultKeyring';
import { appConfirm } from '../../../ui/AppConfirm';
import CreateExtraVaultDialog from '../../../vault/CreateExtraVaultDialog';
import { SettingsPage, SettingsSection, SettingRow } from '../../../ui/SettingsPage';
import Toggle from '../../../ui/Toggle';
import Button from '../../../ui/Button';
import Badge from '../../../ui/Badge';
import Icon from '../../../ui/Icon';
import { useTranslation } from '../../../../i18n/hooks/useTranslation';
import { translate } from '../../../../i18n/translate';

const MultiVaultSubTab = ({ showToast }) => {
  const { t } = useTranslation('settings');
  const { t: tCommon } = useTranslation('common');
  const [enabled, setEnabled] = useState(() => isMultiVaultEnabled());
  const [vaults, setVaults] = useState([]);
  const [defaultVaultName, setDefaultVaultName] = useState(() => translate('settings.vaultsUi.defaultName'));
  const [createVisible, setCreateVisible] = useState(false);
  const [renameId, setRenameId] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!window.electron?.vaults?.list) {
      setVaults([]);
      setDefaultVaultName(t('vaultsUi.defaultName'));
      return;
    }
    try {
      const res = await window.electron.vaults.list();
      setVaults(res?.vaults || []);
      setDefaultVaultName(String(res?.defaultVaultName || '').trim() || t('vaultsUi.defaultName'));
    } catch {
      setVaults([]);
      setDefaultVaultName(t('vaultsUi.defaultName'));
    }
  }, [t]);

  useEffect(() => {
    refresh();
    const off = window.electron?.vaults?.onChanged?.(refresh);
    const onFlag = () => setEnabled(isMultiVaultEnabled());
    window.addEventListener('multi-vault-flag-changed', onFlag);
    return () => {
      off?.();
      window.removeEventListener('multi-vault-flag-changed', onFlag);
    };
  }, [refresh]);

  const handleToggle = (checked) => {
    setMultiVaultEnabled(!!checked);
    setEnabled(!!checked);
    showToast?.(
      'info',
      t('vaultsUi.title'),
      checked
        ? t('vaultsUi.enabledToast')
        : t('vaultsUi.disabledToast')
    );
    window.dispatchEvent(new CustomEvent('extra-vaults-reload'));
  };

  const handleRename = async (vault) => {
    if (!renameValue.trim()) return;
    setLoading(true);
    try {
      const res = await window.electron.vaults.rename({
        vaultId: vault.id,
        name: renameValue.trim()
      });
      if (!res?.success) throw new Error(res?.error || 'Error');
      setRenameId(null);
      await refresh();
      window.dispatchEvent(new CustomEvent('extra-vaults-reload'));
      showToast?.('success', t('vaultsUi.toastTitle'), t('vaultsUi.renamed'));
    } catch (e) {
      showToast?.('error', t('vaultsUi.toastTitle'), e?.message || t('vaultsUi.renameFailed'));
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (vault) => {
    const ok = await appConfirm({
      header: t('vaultsUi.deleteTitle'),
      message: t('vaultsUi.deleteMessage', { name: vault.name }),
      acceptLabel: tCommon('buttons.delete'),
      rejectLabel: tCommon('buttons.cancel'),
      acceptClassName: 'p-button-danger'
    });
    if (!ok) return;
    setLoading(true);
    try {
      vaultKeyring.lock(vault.id);
      const res = await window.electron.vaults.delete({ vaultId: vault.id });
      if (!res?.success) throw new Error(res?.error || 'Error');
      try {
        const { removeExtraVaultLocalStorageKeys } = await import(
          '../../../../utils/extraDomainVaults'
        );
        removeExtraVaultLocalStorageKeys(vault.id);
      } catch {
        try {
          localStorage.removeItem(`connections_encrypted__${vault.id}`);
          localStorage.removeItem(`passwords_encrypted__${vault.id}`);
          localStorage.removeItem(`documents_encrypted__${vault.id}`);
        } catch {
          /* noop */
        }
      }
      await refresh();
      window.dispatchEvent(new CustomEvent('extra-vaults-reload'));
      showToast?.('success', t('vaultsUi.toastTitle'), t('vaultsUi.deleted', { name: vault.name }));
    } catch (e) {
      showToast?.('error', t('vaultsUi.toastTitle'), e?.message || t('vaultsUi.deleteFailed'));
    } finally {
      setLoading(false);
    }
  };

  const renderVaultRow = ({ vault, icon, isPrincipal = false, subtitle, badgeText, badgeVariant }) => {
    const isRenaming = renameId === vault.id;
    return (
      <li key={vault.id} className="nt-item-row" title={vault.id}>
        <div className="nt-item-row__main">
          <div className={`nt-item-row__icon ${isPrincipal ? 'is-accent' : ''}`}>
            <Icon name={icon} size={16} />
          </div>
          {isRenaming ? (
            <InputText
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              style={{ flex: 1 }}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleRename(vault);
                if (e.key === 'Escape') setRenameId(null);
              }}
            />
          ) : (
            <div className="nt-item-row__info">
              <div className="nt-item-row__title-line">
                <span className="nt-item-row__name">{vault.name}</span>
                {badgeText ? <Badge variant={badgeVariant}>{badgeText}</Badge> : null}
              </div>
              {subtitle ? <span className="nt-item-row__subtitle">{subtitle}</span> : null}
            </div>
          )}
        </div>
        <div className="nt-item-row__actions">
          {isRenaming ? (
            <>
              <Button
                variant="primary"
                size="sm"
                icon="Check"
                iconOnly
                disabled={loading}
                title={t('vaultsUi.saveName')}
                onClick={() => handleRename(vault)}
              />
              <Button
                variant="ghost"
                size="sm"
                icon="X"
                iconOnly
                title={tCommon('buttons.cancel')}
                onClick={() => setRenameId(null)}
              />
            </>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              icon="Pencil"
              iconOnly
              title={t('vaultsUi.rename')}
              onClick={() => {
                setRenameId(vault.id);
                setRenameValue(vault.name);
              }}
            />
          )}
          {!isPrincipal && (
            <Button
              variant="ghost"
              size="sm"
              icon="Trash2"
              iconOnly
              disabled={loading}
              title={t('vaultsUi.deleteTitle')}
              onClick={() => handleDelete(vault)}
              style={{ color: 'var(--nt-color-danger)' }}
            />
          )}
        </div>
      </li>
    );
  };

  const principalVault = { id: DEFAULT_VAULT_ID, name: defaultVaultName };

  return (
    <SettingsPage
      title={t('vaultsUi.title')}
      description={t('vaultsUi.description')}
      showSavedIndicator={false}
    >
      <SettingsSection>
        <SettingRow
          icon="Vault"
          label={t('vaultsUi.enable')}
          htmlFor="multi-vault-flag"
          description={t('vaultsUi.enableDescription')}
          onRowClick={() => handleToggle(!enabled)}
          control={
            <Toggle
              id="multi-vault-flag"
              checked={enabled}
              onChange={(val) => handleToggle(val)}
            />
          }
        />
      </SettingsSection>

      {enabled && (
        <>
          <SettingsSection title={t('vaultsUi.principal')}>
            <ul className="nt-item-list">
              {renderVaultRow({
                vault: principalVault,
                icon: 'House',
                isPrincipal: true,
                subtitle: t('vaultsUi.principalSubtitle'),
                badgeText: t('vaultsUi.principalBadge'),
                badgeVariant: 'accent'
              })}
            </ul>
          </SettingsSection>

          <SettingsSection
            title={t('vaultsUi.additional')}
            action={
              <Button
                variant="primary"
                size="sm"
                icon="Plus"
                disabled={loading}
                onClick={() => setCreateVisible(true)}
              >
                {t('vaultsUi.newVault')}
              </Button>
            }
          >
            {vaults.length === 0 ? (
              <div className="nt-empty-inline">
                <Icon name="Inbox" size={20} />
                <p className="nt-empty-inline__title">{t('vaultsUi.emptyTitle')}</p>
                <p className="nt-empty-inline__desc">
                  {t('vaultsUi.emptyDetail')}
                </p>
              </div>
            ) : (
              <ul className="nt-item-list">
                {vaults.map((vault) => {
                  const unlocked = vaultKeyring.isUnlocked(vault.id);
                  return renderVaultRow({
                    vault,
                    icon: vault.icon && vault.icon.startsWith('pi ') ? vault.icon : (unlocked ? 'LockOpen' : 'Lock'),
                    subtitle: unlocked ? t('vaultsUi.unlocked') : t('vaultsUi.locked'),
                    badgeText: unlocked ? t('vaultsUi.open') : t('vaultsUi.locked'),
                    badgeVariant: unlocked ? 'success' : 'warning'
                  });
                })}
              </ul>
            )}
          </SettingsSection>
        </>
      )}

      <CreateExtraVaultDialog
        visible={createVisible}
        onHide={() => setCreateVisible(false)}
        onCreated={() => {
          refresh();
          window.dispatchEvent(new CustomEvent('extra-vaults-reload'));
        }}
        showToast={showToast}
      />
    </SettingsPage>
  );
};

export default MultiVaultSubTab;
