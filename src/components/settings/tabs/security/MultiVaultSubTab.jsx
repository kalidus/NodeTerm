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

const MultiVaultSubTab = ({ showToast }) => {
  const [enabled, setEnabled] = useState(() => isMultiVaultEnabled());
  const [vaults, setVaults] = useState([]);
  const [defaultVaultName, setDefaultVaultName] = useState('Principal');
  const [createVisible, setCreateVisible] = useState(false);
  const [renameId, setRenameId] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!window.electron?.vaults?.list) {
      setVaults([]);
      setDefaultVaultName('Principal');
      return;
    }
    try {
      const res = await window.electron.vaults.list();
      setVaults(res?.vaults || []);
      setDefaultVaultName(String(res?.defaultVaultName || '').trim() || 'Principal');
    } catch {
      setVaults([]);
      setDefaultVaultName('Principal');
    }
  }, []);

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
      'Bóvedas',
      checked
        ? 'Activo: puedes crear bóvedas adicionales.'
        : 'Desactivado: las bóvedas adicionales no se montan en el árbol.'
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
      showToast?.('success', 'Bóveda', 'Nombre actualizado');
    } catch (e) {
      showToast?.('error', 'Bóveda', e?.message || 'No se pudo renombrar');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (vault) => {
    const ok = await appConfirm({
      header: 'Eliminar bóveda',
      message: `¿Eliminar permanentemente «${vault.name}» y todas sus conexiones? Esta acción no se puede deshacer.`,
      acceptLabel: 'Eliminar',
      rejectLabel: 'Cancelar',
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
      showToast?.('success', 'Bóveda', `«${vault.name}» eliminada`);
    } catch (e) {
      showToast?.('error', 'Bóveda', e?.message || 'No se pudo eliminar');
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
                title="Guardar nombre"
                onClick={() => handleRename(vault)}
              />
              <Button
                variant="ghost"
                size="sm"
                icon="X"
                iconOnly
                title="Cancelar"
                onClick={() => setRenameId(null)}
              />
            </>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              icon="Pencil"
              iconOnly
              title="Renombrar"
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
              title="Eliminar bóveda"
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
      title="Bóvedas"
      description="Organiza conexiones, contraseñas y notas en bóvedas separadas, cada una con su propia clave maestra."
      showSavedIndicator={false}
    >
      <SettingsSection>
        <SettingRow
          icon="Vault"
          label="Habilitar bóvedas adicionales"
          htmlFor="multi-vault-flag"
          description="Permite montar bóvedas independientes en el explorador lateral y alternarlas desde la barra superior."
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
          <SettingsSection title="Bóveda principal">
            <ul className="nt-item-list">
              {renderVaultRow({
                vault: principalVault,
                icon: 'House',
                isPrincipal: true,
                subtitle: 'Protegida por la clave maestra principal de NodeTerm',
                badgeText: 'Principal',
                badgeVariant: 'accent'
              })}
            </ul>
          </SettingsSection>

          <SettingsSection
            title="Bóvedas adicionales"
            action={
              <Button
                variant="primary"
                size="sm"
                icon="Plus"
                disabled={loading}
                onClick={() => setCreateVisible(true)}
              >
                Nueva bóveda
              </Button>
            }
          >
            {vaults.length === 0 ? (
              <div className="nt-empty-inline">
                <Icon name="Inbox" size={20} />
                <p className="nt-empty-inline__title">Todavía no hay bóvedas adicionales</p>
                <p className="nt-empty-inline__desc">
                  Crea una bóveda para aislar entornos de clientes, trabajo o laboratorio con otra clave.
                </p>
              </div>
            ) : (
              <ul className="nt-item-list">
                {vaults.map((vault) => {
                  const unlocked = vaultKeyring.isUnlocked(vault.id);
                  return renderVaultRow({
                    vault,
                    icon: vault.icon && vault.icon.startsWith('pi ') ? vault.icon : (unlocked ? 'LockOpen' : 'Lock'),
                    subtitle: unlocked ? 'Desbloqueada en esta sesión' : 'Bloqueada',
                    badgeText: unlocked ? 'Abierta' : 'Bloqueada',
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
