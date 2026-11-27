import React, { useCallback } from 'react';
import MasterKeySubTab from './security/MasterKeySubTab';
import MultiVaultSubTab from './security/MultiVaultSubTab';
import AuditSubTab from './security/AuditSubTab';

const SecuritySettingsTab = ({
  activeSubTab = 'clave-maestra',
  onMasterPasswordConfigured,
  onMasterPasswordChanged,
  onMasterKeyWiped,
  showToast,
  toastRef,
  onHide,
  isVisible = true
}) => {
  const handleShowToast = useCallback((severity, summary, detail, life = 3000) => {
    if (typeof showToast === 'function') {
      showToast(severity, summary, detail, life);
    } else if (toastRef?.current?.show) {
      toastRef.current.show({ severity, summary, detail, life });
    }
  }, [showToast, toastRef]);

  const currentSubTab = activeSubTab || 'clave-maestra';

  return (
    <div style={{ height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {currentSubTab === 'clave-maestra' && (
        <MasterKeySubTab
          onMasterPasswordConfigured={onMasterPasswordConfigured}
          onMasterPasswordChanged={onMasterPasswordChanged}
          onMasterKeyWiped={onMasterKeyWiped}
          showToast={handleShowToast}
          toastRef={toastRef}
        />
      )}
      {currentSubTab === 'vaults' && (
        <MultiVaultSubTab showToast={handleShowToast} />
      )}
      {currentSubTab === 'auditoria' && (
        <AuditSubTab
          onHide={onHide}
          showToast={handleShowToast}
          toastRef={toastRef}
          isVisible={isVisible}
        />
      )}
    </div>
  );
};

export default React.memo(SecuritySettingsTab);
