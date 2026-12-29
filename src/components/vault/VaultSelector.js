import React, { useCallback, useEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import { isMultiVaultEnabled } from '../../utils/multiVaultFlag';
import {
  DEFAULT_VAULT_ID,
  getVisibleConnectionVaultIds
} from '../../utils/activeConnectionVault';
import {
  getDefaultVaultDisplayName,
  listRegisteredExtraVaults
} from '../../utils/extraConnectionVaults';
import vaultKeyring from '../../services/VaultKeyring';
import VaultSafeIcon from './VaultSafeIcon';
import { useTranslation } from '../../i18n/hooks/useTranslation';

/**
 * Selector de vault tipo Termius (checks) para la title bar.
 * Varios visibles → árbol con raíces; uno → árbol plano.
 * El menú se renderiza en portal (la title bar tiene overflow:hidden).
 */
const VaultSelector = ({
  visibleVaultIds,
  onToggleVault,
  onRequestUnlock,
  onRequestCreate,
  masterKey = null,
  needsUnlock = false,
  needsMasterKeySetup = false
}) => {
  const { t } = useTranslation('vault');
  const [open, setOpen] = useState(false);
  const [vaults, setVaults] = useState([]);
  const [defaultVaultName, setDefaultVaultName] = useState(() => t('selector.principal'));
  const [enabled, setEnabled] = useState(() => isMultiVaultEnabled());
  const [, setKeyringVersion] = useState(0);
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0 });
  const [renameId, setRenameId] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [renaming, setRenaming] = useState(false);
  const btnRef = useRef(null);
  const menuRef = useRef(null);
  const renameInputRef = useRef(null);

  const refresh = useCallback(async () => {
    const on = isMultiVaultEnabled();
    setEnabled(on);
    if (!on) {
      setVaults([]);
      setDefaultVaultName(t('selector.principal'));
      return;
    }
    const [extras, mainName] = await Promise.all([
      listRegisteredExtraVaults(),
      getDefaultVaultDisplayName()
    ]);
    setVaults(extras);
    setDefaultVaultName(!mainName || mainName === 'Principal' ? t('selector.principal') : mainName);
  }, [t]);

  useEffect(() => {
    refresh();
    const off = window.electron?.vaults?.onChanged?.(refresh);
    const onFlag = () => refresh();
    const onKeyringChange = () => {
      setKeyringVersion((v) => v + 1);
      refresh();
    };
    window.addEventListener('multi-vault-flag-changed', onFlag);
    window.addEventListener('extra-vaults-reload', onFlag);
    const unsub = vaultKeyring.subscribe?.(onKeyringChange);
    return () => {
      off?.();
      unsub?.();
      window.removeEventListener('multi-vault-flag-changed', onFlag);
      window.removeEventListener('extra-vaults-reload', onFlag);
    };
  }, [refresh]);

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => {
      const t = e.target;
      if (btnRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
      setRenameId(null);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (renameId) {
          setRenameId(null);
          return;
        }
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, renameId]);

  useEffect(() => {
    if (renameId && renameInputRef.current) {
      renameInputRef.current.focus();
      renameInputRef.current.select();
    }
  }, [renameId]);

  if (!enabled) return null;

  const visible = Array.isArray(visibleVaultIds)
    ? visibleVaultIds
    : getVisibleConnectionVaultIds();
  const visibleSet = new Set(visible);

  const label = (() => {
    if (visible.length === 0) return t('selector.none');
    if (visible.length === 1) {
      const id = visible[0];
      if (id === DEFAULT_VAULT_ID) return defaultVaultName;
      const meta = vaults.find((v) => v.id === id);
      return meta?.name || id;
    }
    return t('selector.vaultCount', { count: visible.length });
  })();

  const principalLocked = !masterKey;
  const lockedExtraVaults = vaults.filter((v) => !vaultKeyring.isUnlocked(v.id));
  const lockedNames = [
    ...(principalLocked ? [defaultVaultName] : []),
    ...lockedExtraVaults.map((v) => v.name || v.id)
  ];
  const lockedCount = lockedNames.length;
  const anyLocked = lockedCount > 0;

  const tooltip = (() => {
    if (!anyLocked) return t('selector.visible', { label });
    if (lockedCount === 1) {
      return t('selector.lockedOne', { name: lockedNames[0], label });
    }
    return t('selector.lockedMany', { count: lockedCount, names: lockedNames.join(', '), label });
  })();

  const openMenu = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!btnRef.current) {
      setOpen((v) => !v);
      return;
    }
    if (open) {
      setOpen(false);
      setRenameId(null);
      return;
    }
    const rect = btnRef.current.getBoundingClientRect();
    const menuWidth = 280;
    setMenuPos({
      top: rect.bottom + 6,
      left: Math.max(
        8,
        Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8)
      )
    });
    setOpen(true);
  };

  const handleToggle = (vaultId, currentlyChecked) => {
    if (renameId) return;
    if (vaultId === DEFAULT_VAULT_ID && principalLocked) {
      setOpen(false);
      setRenameId(null);
      const evt = needsMasterKeySetup && !needsUnlock
        ? 'focus-master-key-setup'
        : 'focus-vault-unlock';
      window.dispatchEvent(new CustomEvent(evt));
      return;
    }
    const nextChecked = !currentlyChecked;
    if (
      nextChecked &&
      vaultId !== DEFAULT_VAULT_ID &&
      !vaultKeyring.isUnlocked(vaultId)
    ) {
      setOpen(false);
      setRenameId(null);
      const meta = vaults.find((v) => v.id === vaultId);
      onRequestUnlock?.({
        id: vaultId,
        name: meta?.name || vaultId,
        icon: meta?.icon
      });
      return;
    }
    // No permitir desmarcar el último
    if (!nextChecked && visible.length <= 1 && visibleSet.has(vaultId)) {
      return;
    }
    onToggleVault?.(vaultId, nextChecked);
  };

  const handleLock = (e, vaultId) => {
    e.preventDefault();
    e.stopPropagation();
    if (vaultId === DEFAULT_VAULT_ID) {
      window.dispatchEvent(new CustomEvent('request-lock-master-vault'));
      return;
    }
    window.dispatchEvent(
      new CustomEvent('request-lock-extra-vault', {
        detail: { vaultId }
      })
    );
  };

  const handleUnlock = (e, vaultId) => {
    e.preventDefault();
    e.stopPropagation();
    setOpen(false);
    setRenameId(null);
    if (vaultId === DEFAULT_VAULT_ID) {
      const evt = needsMasterKeySetup && !needsUnlock
        ? 'focus-master-key-setup'
        : 'focus-vault-unlock';
      window.dispatchEvent(new CustomEvent(evt));
      return;
    }
    const meta = vaults.find((v) => v.id === vaultId);
    onRequestUnlock?.({
      id: vaultId,
      name: meta?.name || vaultId,
      icon: meta?.icon
    });
  };

  const startRename = (e, vaultId, currentName) => {
    e.preventDefault();
    e.stopPropagation();
    setRenameId(vaultId);
    setRenameValue(currentName);
  };

  const cancelRename = (e) => {
    e?.preventDefault?.();
    e?.stopPropagation?.();
    setRenameId(null);
    setRenameValue('');
  };

  const commitRename = async (e, vaultId) => {
    e?.preventDefault?.();
    e?.stopPropagation?.();
    const next = String(renameValue || '').trim();
    if (!next || renaming) return;
    setRenaming(true);
    try {
      const res = await window.electron?.vaults?.rename?.({
        vaultId,
        name: next
      });
      if (!res?.success) throw new Error(res?.error || 'Error');
      setRenameId(null);
      setRenameValue('');
      await refresh();
      window.dispatchEvent(new CustomEvent('extra-vaults-reload'));
    } catch (_) {
      /* toast no disponible aquí; el menú se mantiene abierto para reintentar */
    } finally {
      setRenaming(false);
    }
  };

  const noDrag = {
    WebkitAppRegion: 'no-drag',
    appRegion: 'no-drag'
  };

  const renderCheckRow = (vaultId, title, isLocked, canLock) => {
    const checked = visibleSet.has(vaultId);
    const isEditing = renameId === vaultId;
    const rowClass = [
      'title-bar-vault-menu-row',
      isEditing ? 'is-editing' : '',
      isLocked ? 'is-locked' : ''
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <div
        key={vaultId}
        role="menuitemcheckbox"
        aria-checked={checked}
        className={rowClass}
        onClick={() => {
          if (!isEditing) handleToggle(vaultId, checked);
        }}
      >
        <span className="title-bar-vault-menu-glyph" aria-hidden>
          <VaultSafeIcon size={16} />
        </span>

        {isEditing ? (
          <input
            ref={renameInputRef}
            className="title-bar-vault-menu-input"
            value={renameValue}
            disabled={renaming}
            onChange={(e) => setRenameValue(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') commitRename(e, vaultId);
              if (e.key === 'Escape') cancelRename(e);
            }}
          />
        ) : (
          <span className="title-bar-vault-menu-label">{title}</span>
        )}

        {isEditing ? (
          <>
            <button
              type="button"
              title={t('selector.save')}
              aria-label={t('selector.saveName')}
              disabled={renaming || !String(renameValue || '').trim()}
              onClick={(e) => commitRename(e, vaultId)}
              className="title-bar-vault-menu-icon-btn"
            >
              <i className="pi pi-check" />
            </button>
            <button
              type="button"
              title={t('selector.cancel')}
              aria-label={t('selector.cancelEdit')}
              disabled={renaming}
              onClick={cancelRename}
              className="title-bar-vault-menu-icon-btn"
            >
              <i className="pi pi-times" />
            </button>
          </>
        ) : (
          <>
            <span className="title-bar-vault-menu-hover-actions">
              <button
                type="button"
                title={t('selector.rename')}
                aria-label={t('selector.renameNamed', { name: title })}
                onClick={(e) => startRename(e, vaultId, title)}
                className="title-bar-vault-menu-icon-btn"
              >
                <i className="pi pi-pencil" />
              </button>
            </span>
            {isLocked ? (
              <button
                type="button"
                title={
                  vaultId === DEFAULT_VAULT_ID && needsMasterKeySetup && !needsUnlock
                    ? t('selector.setupMaster')
                    : t('selector.unlock')
                }
                aria-label={t('selector.unlockNamed', { name: title })}
                onClick={(e) => handleUnlock(e, vaultId)}
                className="title-bar-vault-menu-icon-btn is-lock"
              >
                <i className="pi pi-lock" />
              </button>
            ) : canLock ? (
              <button
                type="button"
                title={t('selector.lock')}
                aria-label={t('selector.lockNamed', { name: title })}
                onClick={(e) => handleLock(e, vaultId)}
                className="title-bar-vault-menu-icon-btn is-unlock"
              >
                <i className="pi pi-lock-open" />
              </button>
            ) : null}
          </>
        )}

        <span
          aria-hidden
          className={
            checked
              ? 'title-bar-vault-menu-check is-on'
              : 'title-bar-vault-menu-check'
          }
        >
          {checked ? <i className="pi pi-check" /> : null}
        </span>
      </div>
    );
  };

  const chipClassName = [
    'title-bar-icon-btn',
    'title-bar-vault-selector',
    open ? 'is-active' : '',
    anyLocked ? 'is-locked' : ''
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      <div className="title-bar-action-group">
        <button
          ref={btnRef}
          type="button"
          className={chipClassName}
          title={tooltip}
          aria-label={tooltip}
          aria-haspopup="menu"
          aria-expanded={open}
          onMouseDown={(e) => {
            e.stopPropagation();
          }}
          onClick={openMenu}
          style={noDrag}
        >
          <VaultSafeIcon size={18} />
          {anyLocked && (
            <span className="title-bar-vault-lock-dot" aria-hidden="true" />
          )}
        </button>
      </div>
      <div className="title-bar-action-sep" aria-hidden="true" />

      {open &&
        ReactDOM.createPortal(
          <div
            ref={menuRef}
            role="menu"
            className="title-bar-vault-menu"
            style={{
              top: menuPos.top,
              left: menuPos.left,
              ...noDrag
            }}
          >
            {renderCheckRow(DEFAULT_VAULT_ID, defaultVaultName, principalLocked, true)}

            {vaults.map((v) => {
              const isLocked = !vaultKeyring.isUnlocked(v.id);
              return renderCheckRow(v.id, v.name, isLocked, true);
            })}

            <div className="title-bar-vault-menu-sep" />
            <button
              type="button"
              className="title-bar-vault-menu-row title-bar-vault-menu-action"
              onClick={() => {
                setOpen(false);
                setRenameId(null);
                onRequestCreate?.();
              }}
            >
              <i className="pi pi-plus" />
              <span>{t('selector.newVault')}</span>
            </button>
            <button
              type="button"
              className="title-bar-vault-menu-row title-bar-vault-menu-action"
              onClick={() => {
                setOpen(false);
                setRenameId(null);
                window.dispatchEvent(
                  new CustomEvent('open-settings-tab', {
                    detail: { mainTab: 'seguridad', subTab: 'vaults' }
                  })
                );
              }}
            >
              <i className="pi pi-cog" />
              <span>{t('selector.manageVaults')}</span>
            </button>
          </div>,
          document.body
        )}
    </>
  );
};

export default VaultSelector;
