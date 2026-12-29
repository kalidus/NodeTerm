import { useEffect, useCallback } from 'react';
import { TAB_TYPES } from '../utils/constants';
import connectionStore, { recordRecentPassword } from '../utils/connectionStore';
import { findPasswordNodeByKey } from '../utils/favoritesSidebarTree';
import { isHomeButtonLocked as readHomeButtonLocked } from '../utils/homeTabDefaults';
import {
  isIntegratedBrowserEnabled,
  openUrlInSystemBrowser
} from '../utils/browserWebview';
import { appendTab, insertKeyAfterActive, placeNewTabInOrder } from '../utils/tabOrder';
import i18n from '../i18n';

const EDITABLE_CONNECTION_TYPES = ['ssh', 'rdp', 'rdp-guacamole', 'vnc', 'vnc-guacamole', 'sftp', 'ftp', 'scp', 'ssh-tunnel'];

/**
 * Hook para desacoplar todos los listeners globales de eventos de ventana (CustomEvents),
 * listeners IPC de tabs y manejadores de atajos de teclado/zoom.
 */
export const useGlobalAppEvents = ({
  nodes,
  setNodes,
  loadNodes,
  pendingExplorerSession,
  setPendingExplorerSession,
  activeGroupId,
  setActiveGroupId,
  sshTabs,
  setSshTabs,
  fileExplorerTabs,
  activatingNowRef,
  activeTabIndex,
  setActiveTabIndex,
  setGroupActiveIndices,
  filteredTabs,
  handleUnblockFormsWrapper,
  createNewPasswordEntry,
  setShowUnifiedConnectionDialog,
  homeTabs,
  getAllTabs,
  getTabsInGroup,
  setLastOpenedTabKey,
  setOnCreateActivateTabKey,
  setOpenTabOrder,
  openTabOrder,
  onCreateActivateTabKey,
  lastOpenedTabKey,
  setGuacamoleTabs,
  setExpandedKeys,
  handleTabClose,
  sidebarCallbacksRef,
  setShowProtocolSelectionDialog,
  onOpenRdpConnection,
  onOpenVncConnection,
  onOpenFileConnection,
  onOpenSSHTunnel,
  duplicateSSHTunnel,
  findParentNodeAndIndex,
  confirmDeleteNode,
  handleSaveFileConnectionToSidebar,
  openNewUnifiedConnectionDialog,
  rdpTabs,
  findNodeByKey,
  toast,
  fontSize,
  setFontSize,
  localFontSize,
  setLocalFontSize,
  dockerFontSize,
  setDockerFontSize,
  handleGuacamoleCreateTab
}) => {
  // 1. Sincronización externa para datos encriptados y configuración
  useEffect(() => {
    const handleSync = () => {
      loadNodes();
    };

    const handleSettingsUpdated = (e) => {
      if (e.detail?.source !== 'sync') return;
      const keys = e.detail?.keys;
      if (Array.isArray(keys) && !keys.includes('connections_encrypted')) {
        return;
      }
      loadNodes();
    };

    window.addEventListener('encryption-data-synced', handleSync);
    window.addEventListener('connections-synced-from-cloud', handleSync);
    window.addEventListener('settings-updated', handleSettingsUpdated);
    window.addEventListener('nodeterm-backup-imported', handleSync);

    return () => {
      window.removeEventListener('encryption-data-synced', handleSync);
      window.removeEventListener('connections-synced-from-cloud', handleSync);
      window.removeEventListener('settings-updated', handleSettingsUpdated);
      window.removeEventListener('nodeterm-backup-imported', handleSync);
    };
  }, [loadNodes]);

  // 2. Manejo de cambios en el explorador de archivos pendiente
  useEffect(() => {
    if (pendingExplorerSession) {
      const explorerIndex = getTabsInGroup(activeGroupId).findIndex(tab => tab.originalKey === pendingExplorerSession);
      if (explorerIndex >= sshTabs.length) {
        if (!activatingNowRef.current) setActiveTabIndex(explorerIndex);
        setPendingExplorerSession(null);
      }
    }
  }, [fileExplorerTabs, pendingExplorerSession, sshTabs.length, activeGroupId, getTabsInGroup, activatingNowRef, setActiveTabIndex, setPendingExplorerSession]);

  // 3. Notificar al backend sobre pestaña activa para estadísticas SSH
  useEffect(() => {
    const activeTab = filteredTabs?.[activeTabIndex];
    if (filteredTabs?.length > 0 && activeTab && window.electron && window.electron.ipcRenderer) {
      if (activeTab.type === 'split') {
        if (activeTab.leftTerminal) {
          window.electron.ipcRenderer.send('ssh:set-active-stats-tab', activeTab.leftTerminal.key);
        }
        if (activeTab.rightTerminal) {
          window.electron.ipcRenderer.send('ssh:set-active-stats-tab', activeTab.rightTerminal.key);
        }
      } else if (activeTab.type === 'terminal') {
        window.electron.ipcRenderer.send('ssh:set-active-stats-tab', activeTab.key);
      }
    }
  }, [activeTabIndex, filteredTabs]);

  // 4. Exponer función global para desbloqueo
  useEffect(() => {
    window.handleUnblockForms = handleUnblockFormsWrapper;
    return () => {
      delete window.handleUnblockForms;
    };
  }, [handleUnblockFormsWrapper]);

  // 5. Crear pestañas de Guacamole
  useEffect(() => {
    const handleGuacamoleCreateTabWrapper = async (event, data) => {
      await handleGuacamoleCreateTab(
        event,
        data,
        activeGroupId,
        setGroupActiveIndices,
        activeTabIndex,
        setActiveGroupId,
        setGuacamoleTabs,
        setLastOpenedTabKey,
        setOnCreateActivateTabKey,
        setActiveTabIndex,
        setOpenTabOrder,
        filteredTabs
      );
    };

    if (window.electron && window.electron.ipcRenderer) {
      const unsubscribe = window.electron.ipcRenderer.on('guacamole:create-tab', handleGuacamoleCreateTabWrapper);
      return () => { try { if (typeof unsubscribe === 'function') unsubscribe(); } catch { } };
    }
  }, [
    handleGuacamoleCreateTab,
    activeGroupId,
    setGroupActiveIndices,
    activeTabIndex,
    setActiveGroupId,
    setGuacamoleTabs,
    setLastOpenedTabKey,
    setOnCreateActivateTabKey,
    setActiveTabIndex,
    setOpenTabOrder,
    filteredTabs
  ]);

  // 6. Debug nodes
  useEffect(() => {
    window.__DEBUG_NODES__ = () => nodes;
  }, [nodes]);

  // 7. Crear password desde el diálogo unificado
  useEffect(() => {
    const handler = (e) => {
      const p = e.detail || {};
      try {
        const targetKey = p.targetFolder || null;
        createNewPasswordEntry(targetKey, p);
      } catch (err) {
        console.error('Error creando password desde diálogo:', err);
      }
    };
    window.addEventListener('create-password-from-dialog', handler);
    return () => window.removeEventListener('create-password-from-dialog', handler);
  }, [createNewPasswordEntry]);

  // 8. Abrir diálogo unificado directamente en pestaña Password
  useEffect(() => {
    const handler = (e) => {
      try {
        const targetFolder = e.detail?.targetFolder || null;
        const isPasswordView = e.detail?.isPasswordView || false;

        if (!isPasswordView) {
          console.log('⚠️ Intentando crear password fuera de la vista de passwords - ignorando');
          return;
        }

        setShowUnifiedConnectionDialog(true);
        setTimeout(() => {
          try { document.querySelector('.unified-connection-dialog'); } catch { }
          const ev = new CustomEvent('switch-unified-tab', { detail: { index: 2, targetFolder } });
          window.dispatchEvent(ev);
        }, 0);
      } catch (err) {
        console.error('Error abriendo diálogo password:', err);
      }
    };
    window.addEventListener('open-password-tab-in-dialog', handler);
    return () => window.removeEventListener('open-password-tab-in-dialog', handler);
  }, [setShowUnifiedConnectionDialog]);

  // Tab Promotion & Activation Callbacks
  const getTargetIndexForTab = useCallback((tabKey) => {
    const isHomeButtonLocked = readHomeButtonLocked();
    if (isHomeButtonLocked) {
      const homeTabsInGroup = homeTabs.filter(t => activeGroupId ? t.groupId === activeGroupId : !t.groupId).length;
      return homeTabsInGroup;
    } else {
      return 0;
    }
  }, [homeTabs, activeGroupId]);

  /**
   * Activa una pestaña. Si el updater crea una key nueva, se inserta después de la
   * activa (estilo navegador/mRemoteNG). Actualizar/reusar existente no reordena.
   */
  const promoteAndActivateTab = useCallback((tabKey, optSshTabsUpdater = null) => {
    const alreadyExists = getAllTabs().some(t => t.key === tabKey);
    const isCreating = typeof optSshTabsUpdater === 'function' && !alreadyExists;

    if (typeof optSshTabsUpdater === 'function') {
      setSshTabs(optSshTabsUpdater);
    }

    if (isCreating) {
      const activeTab = filteredTabs?.[activeTabIndex];
      setOpenTabOrder(prev => insertKeyAfterActive(prev, tabKey, activeTab));
      setLastOpenedTabKey(tabKey);
      setOnCreateActivateTabKey(tabKey);
      return;
    }

    setLastOpenedTabKey(tabKey);
    setOnCreateActivateTabKey(tabKey);
    const fromFiltered = filteredTabs?.findIndex(t => t.key === tabKey);
    const idx = fromFiltered >= 0 ? fromFiltered : getTargetIndexForTab(tabKey);
    setActiveTabIndex(idx);
    const currentGroupKey = activeGroupId || 'no-group';
    setGroupActiveIndices(prev => ({
      ...prev,
      [currentGroupKey]: idx
    }));
  }, [
    getAllTabs,
    filteredTabs,
    activeTabIndex,
    setOpenTabOrder,
    setSshTabs,
    setLastOpenedTabKey,
    setOnCreateActivateTabKey,
    getTargetIndexForTab,
    setActiveTabIndex,
    activeGroupId,
    setGroupActiveIndices
  ]);

  const activateTabSynchronously = useCallback((tabKey) => {
    const allTabs = getAllTabs();
    const tabIndex = allTabs.findIndex(t => t.key === tabKey);
    if (tabIndex !== -1) {
      setActiveTabIndex(tabIndex);
      const currentGroupKey = activeGroupId || 'no-group';
      setGroupActiveIndices(prev => ({
        ...prev,
        [currentGroupKey]: tabIndex
      }));
    }
  }, [getAllTabs, setActiveTabIndex, activeGroupId, setGroupActiveIndices]);

  const handleOpenEditConnectionTab = useCallback((node) => {
    if (!node) return;
    const tabKey = `edit_connection_${node.key}`;
    const allTabs = getAllTabs();
    const existingTab = allTabs.find(t => t.key === tabKey);
    if (existingTab) {
      promoteAndActivateTab(tabKey);
      setTimeout(() => activateTabSynchronously(tabKey), 20);
      return;
    }

    const newTab = {
      key: tabKey,
      label: i18n.t('session.tabs.editTab', { name: node.label || node.name || i18n.t('session.tabs.connectionFallback') }),
      type: 'edit-connection',
      node: node,
      createdAt: Date.now()
    };
    promoteAndActivateTab(tabKey, (prev) => appendTab(prev, newTab));
    setTimeout(() => activateTabSynchronously(tabKey), 50);
  }, [getAllTabs, promoteAndActivateTab, activateTabSynchronously]);

  const handleSyncActiveEditTabFromSidebar = useCallback((node) => {
    if (!node?.key) return;
    const nodeType = node.data?.type || node.type;
    if (!EDITABLE_CONNECTION_TYPES.includes(nodeType)) return;

    const activeTab = filteredTabs?.[activeTabIndex];
    if (!activeTab || activeTab.type !== 'edit-connection') return;

    const isNewConnection = !!(
      activeTab.node?.isNew ||
      String(activeTab.key || '').startsWith('new_connection_') ||
      String(activeTab.node?.key || '').startsWith('temp_')
    );
    if (isNewConnection) return;
    if (activeTab.node?.key === node.key) return;

    const oldKey = activeTab.key;
    const newKey = `edit_connection_${node.key}`;
    const newLabel = i18n.t('session.tabs.editTab', { name: node.label || node.name || i18n.t('session.tabs.connectionFallback') });

    setSshTabs(prev => {
      const withoutDest = prev.filter(t => t.key !== newKey);
      return withoutDest.map(t => t.key === oldKey
        ? { ...t, key: newKey, label: newLabel, node }
        : t
      );
    });

    setOpenTabOrder(prev => {
      const withoutDest = prev.filter(k => k !== newKey);
      return withoutDest.map(k => k === oldKey ? newKey : k);
    });

    setLastOpenedTabKey(prev => prev === oldKey ? newKey : prev);
  }, [filteredTabs, activeTabIndex, setSshTabs, setOpenTabOrder, setLastOpenedTabKey]);

  const handleOpenNewConnectionTab = useCallback((protocol = 'ssh') => {
    const tabKey = `new_connection_${Date.now()}`;
    const protocolUpper = (protocol || 'ssh').toUpperCase();
    const dummyNode = {
      key: `temp_${Date.now()}`,
      label: i18n.t('session.tabs.newConnection', { protocol: protocolUpper }),
      type: protocol,
      data: { type: protocol },
      isNew: true
    };
    const newTab = {
      key: tabKey,
      label: i18n.t('session.tabs.newConnectionParen', { protocol: protocolUpper }),
      type: 'edit-connection',
      node: dummyNode,
      createdAt: Date.now()
    };
    promoteAndActivateTab(tabKey, (prev) => appendTab(prev, newTab));
  }, [promoteAndActivateTab]);

  useEffect(() => {
    const handleOpenNewConn = (e) => {
      const protocol = e?.detail?.protocol || 'ssh';
      handleOpenNewConnectionTab(protocol);
    };
    window.addEventListener('open-new-connection-tab', handleOpenNewConn);
    return () => window.removeEventListener('open-new-connection-tab', handleOpenNewConn);
  }, [handleOpenNewConnectionTab]);

  const openEditSSHDialog = handleOpenEditConnectionTab;
  const openEditRdpDialog = handleOpenEditConnectionTab;
  const openEditVncDialog = handleOpenEditConnectionTab;
  const openEditFileConnectionDialog = handleOpenEditConnectionTab;
  const openEditSSHTunnelDialog = handleOpenEditConnectionTab;

  // 9. Crear y activar pestaña de info de secreto
  const PASSWORD_PREVIEW_TAB_KEY = 'password-preview-view';
  useEffect(() => {
    const pick = (info, vaultData, field) =>
      info[field] || info.data?.[field] || vaultData?.[field] || '';

    const buildPasswordData = (info, secretType) => {
      const vaultNode = findPasswordNodeByKey(info.key || info.id || info.data?.id);
      const vaultData = vaultNode?.data || {};
      return {
        id: info.key || vaultNode?.key,
        title: info.label || info.title || vaultNode?.label,
        type: secretType || vaultData.type || 'password',
        notes: pick(info, vaultData, 'notes'),
        username: pick(info, vaultData, 'username'),
        password: pick(info, vaultData, 'password'),
        url: pick(info, vaultData, 'url'),
        group: pick(info, vaultData, 'group'),
        network: pick(info, vaultData, 'network'),
        address: pick(info, vaultData, 'address'),
        seedPhrase: pick(info, vaultData, 'seedPhrase'),
        seedWordsCount: info.seedWordsCount || info.data?.seedWordsCount || vaultData.seedWordsCount || 24,
        privateKey: pick(info, vaultData, 'privateKey'),
        passphrase: pick(info, vaultData, 'passphrase'),
        apiKey: pick(info, vaultData, 'apiKey'),
        apiSecret: pick(info, vaultData, 'apiSecret'),
        endpoint: pick(info, vaultData, 'endpoint'),
        serviceName: pick(info, vaultData, 'serviceName'),
        noteContent: pick(info, vaultData, 'noteContent') || pick(info, vaultData, 'content')
      };
    };

    const getTabIcon = (secretType) => {
      switch (secretType) {
        case 'crypto_wallet': return '💰';
        case 'api_key': return '🔑';
        case 'secure_note': return '📝';
        default: return '🔐';
      }
    };

    const recordRecent = (info, passwordData, secretType) => {
      try {
        recordRecentPassword({
          id: info.key,
          name: info.label,
          username: passwordData.username,
          password: passwordData.password,
          url: passwordData.url,
          group: passwordData.group,
          notes: passwordData.notes,
          type: secretType,
          icon: info.data?.icon || 'pi-key'
        }, 5);
      } catch (err) {
        console.warn('Error registrando secreto reciente:', err);
      }
    };

    const handler = (e) => {
      const info = e.detail || {};
      const secretType = info.type || info.data?.type || 'password';
      const mode = info.mode === 'preview' ? 'preview' : 'permanent';
      const passwordData = buildPasswordData(info, secretType);
      const tabLabel = `${getTabIcon(secretType)} ${info.label || info.title}`;

      recordRecent(info, passwordData, secretType);

      const existingTabs = getAllTabs();

      if (mode === 'preview') {
        const previewTab = existingTabs.find(
          t => t.type === TAB_TYPES.PASSWORD && t.isPreview === true
        );

        if (previewTab) {
          promoteAndActivateTab(previewTab.key, (prev) =>
            prev.map(t =>
              t.key === previewTab.key
                ? { ...t, label: tabLabel, passwordData }
                : t
            )
          );
          return;
        }

        const newTab = {
          key: PASSWORD_PREVIEW_TAB_KEY,
          label: tabLabel,
          type: TAB_TYPES.PASSWORD,
          passwordData,
          isPreview: true,
          createdAt: Date.now()
        };
        promoteAndActivateTab(PASSWORD_PREVIEW_TAB_KEY, (prev) => appendTab(prev, newTab));
        return;
      }

      const existingPermanent = existingTabs.find(
        t => t.type === TAB_TYPES.PASSWORD && !t.isPreview && t.passwordData?.id === info.key
      );
      if (existingPermanent) {
        activateTabSynchronously(existingPermanent.key);
        return;
      }

      const tabId = `${info.key}_${Date.now()}`;
      const newTab = {
        key: tabId,
        label: tabLabel,
        type: TAB_TYPES.PASSWORD,
        passwordData,
        createdAt: Date.now()
      };
      promoteAndActivateTab(tabId, (prev) => appendTab(prev, newTab));
    };
    window.addEventListener('open-password-tab', handler);
    return () => window.removeEventListener('open-password-tab', handler);
  }, [getAllTabs, promoteAndActivateTab, activateTabSynchronously]);

  // 10. Crear y activar pestaña de navegador integrado
  useEffect(() => {
    const handler = (e) => {
      const info = e.detail || {};
      const { url, username, password, title } = info;
      const targetUrl = (url && typeof url === 'string') ? url.trim() : 'about:blank';

      if (!isIntegratedBrowserEnabled()) {
        if (/^https?:\/\//i.test(targetUrl)) {
          openUrlInSystemBrowser(targetUrl);
        }
        return;
      }

      // Si es una URL concreta (distinta de about:blank), verificar si ya está abierta
      if (targetUrl !== 'about:blank') {
        const existingTabs = getAllTabs();
        const existingTab = existingTabs.find(t => t.type === TAB_TYPES.BROWSER && t.browserData?.url === targetUrl);
        if (existingTab) {
          activateTabSynchronously(existingTab.key);
          return;
        }
      }

      const tabId = `browser_${Date.now()}`;
      const browserData = {
        url: targetUrl,
        username,
        password,
        title: title || (targetUrl === 'about:blank' ? i18n.t('session.tabs.browser') : targetUrl.replace(/^https?:\/\//i, '').split('/')[0])
      };

      const newTab = {
        key: tabId,
        label: `🌐 ${browserData.title}`,
        type: TAB_TYPES.BROWSER,
        browserData,
        createdAt: Date.now()
      };

      promoteAndActivateTab(tabId, (prev) => appendTab(prev, newTab));
    };

    window.addEventListener('open-browser-tab', handler);
    return () => window.removeEventListener('open-browser-tab', handler);
  }, [getAllTabs, promoteAndActivateTab, activateTabSynchronously]);

  // 10b. Cerrar pestañas del navegador integrado al desactivar la app
  useEffect(() => {
    const onConfigChange = () => {
      if (isIntegratedBrowserEnabled()) return;
      const browserKeys = getAllTabs()
        .filter((t) => t.type === TAB_TYPES.BROWSER)
        .map((t) => t.key);
      browserKeys.forEach((key) => {
        const allTabs = getAllTabs();
        const tab = allTabs.find((t) => t.key === key);
        if (!tab) return;
        const idx = allTabs.indexOf(tab);
        handleTabClose(tab, idx, false);
      });
    };

    window.addEventListener('ai-clients-config-changed', onConfigChange);
    return () => window.removeEventListener('ai-clients-config-changed', onConfigChange);
  }, [getAllTabs, handleTabClose]);

  // 11. Pestaña de exploración de carpetas de passwords
  const PASSWORD_FOLDER_TAB_KEY = 'password-folder-view';
  useEffect(() => {
    const handler = (e) => {
      const info = e.detail || {};
      const folderData = {
        folderKey: info.folderKey,
        folderLabel: info.folderLabel,
        passwords: info.passwords || []
      };

      const existingTabs = getAllTabs();
      const existingTab = existingTabs.find(t => t.type === TAB_TYPES.PASSWORD_FOLDER);

      if (existingTab) {
        promoteAndActivateTab(existingTab.key, (prev) =>
          prev.map(t =>
            t.key === existingTab.key
              ? { ...t, label: `📁 ${info.folderLabel}`, folderData }
              : t
          )
        );
        return;
      }

      const newTab = {
        key: PASSWORD_FOLDER_TAB_KEY,
        label: `📁 ${info.folderLabel}`,
        type: TAB_TYPES.PASSWORD_FOLDER,
        folderData,
        createdAt: Date.now()
      };
      promoteAndActivateTab(PASSWORD_FOLDER_TAB_KEY, (prev) => appendTab(prev, newTab));
    };
    window.addEventListener('open-password-folder-tab', handler);
    return () => window.removeEventListener('open-password-folder-tab', handler);
  }, [getAllTabs, promoteAndActivateTab]);

  // 12. Pestaña de documento
  useEffect(() => {
    const handler = (e) => {
      const info = e.detail || {};
      const mode = info.mode === 'new' ? 'new' : info.mode === 'reuse' ? 'reuse' : null;

      const documentData = {
        key: info.key,
        label: info.label,
        icon: info.data?.icon || '📝',
        content: info.data?.content || '',
        markdownSource: info.data?.markdownSource || '',
        tags: Array.isArray(info.data?.tags) ? info.data.tags : [],
        type: info.data?.type || 'document',
        createdAt: info.data?.createdAt,
        updatedAt: info.data?.updatedAt
      };

      const createNewTab = () => {
        const tabId = `doc_${info.key}_${Date.now()}`;
        const newTab = {
          key: tabId,
          label: `${documentData.icon} ${info.label}`,
          type: TAB_TYPES.DOCUMENT,
          documentData,
          createdAt: Date.now()
        };
        promoteAndActivateTab(tabId, (prev) => appendTab(prev, newTab));
      };

      if (mode === 'new') {
        createNewTab();
        return;
      }

      if (mode === 'reuse') {
        const activeTab = filteredTabs?.[activeTabIndex];
        if (activeTab?.type === TAB_TYPES.DOCUMENT) {
          if (activeTab.documentData?.key === info.key) {
            return;
          }
          promoteAndActivateTab(activeTab.key, (prev) =>
            prev.map(t =>
              t.key === activeTab.key
                ? {
                    ...t,
                    label: `${documentData.icon} ${info.label}`,
                    documentData
                  }
                : t
            )
          );
          return;
        }

        const existingReuseTab = getAllTabs().find(
          t => t.type === TAB_TYPES.DOCUMENT && t.documentData?.key === info.key
        );
        if (existingReuseTab) {
          activateTabSynchronously(existingReuseTab.key);
          return;
        }
        createNewTab();
        return;
      }

      const existingTab = getAllTabs().find(
        t => t.type === TAB_TYPES.DOCUMENT && t.documentData?.key === info.key
      );
      if (existingTab) {
        activateTabSynchronously(existingTab.key);
        return;
      }
      createNewTab();
    };
    window.addEventListener('open-document-tab', handler);
    return () => window.removeEventListener('open-document-tab', handler);
  }, [getAllTabs, promoteAndActivateTab, activateTabSynchronously, filteredTabs, activeTabIndex]);

  // 12b. Pestaña de archivo de la biblioteca (visor PDF/imagen/texto/media)
  useEffect(() => {
    const handler = (e) => {
      const info = e.detail || {};
      if (!info.key) return;
      const mode = info.mode === 'new' ? 'new' : 'reuse';

      const fileData = {
        key: info.key,
        label: info.label,
        storage: info.data?.storage === 'linked'
          ? 'linked'
          : info.data?.storage === 'webdav'
            ? 'webdav'
            : 'managed',
        relPath: info.data?.relPath || null,
        absPath: info.data?.absPath || null,
        remotePath: info.data?.remotePath || null,
        mime: info.data?.mime || '',
        ext: info.data?.ext || '',
        size: Number(info.data?.size) || 0,
        origin: info.data?.origin || null,
        tags: Array.isArray(info.data?.tags) ? info.data.tags : []
      };

      const createNewTab = () => {
        const tabId = `libfile_${info.key}_${Date.now()}`;
        const newTab = {
          key: tabId,
          label: info.label,
          type: TAB_TYPES.LIBRARY_FILE,
          fileData,
          createdAt: Date.now()
        };
        promoteAndActivateTab(tabId, (prev) => appendTab(prev, newTab));
      };

      if (mode === 'new') {
        createNewTab();
        return;
      }

      const existingTab = getAllTabs().find(
        t => t.type === TAB_TYPES.LIBRARY_FILE && t.fileData?.key === info.key
      );
      if (existingTab) {
        activateTabSynchronously(existingTab.key);
        return;
      }

      // Reutiliza la pestaña de visor activa en vez de acumular pestañas
      const activeTab = filteredTabs?.[activeTabIndex];
      if (activeTab?.type === TAB_TYPES.LIBRARY_FILE) {
        promoteAndActivateTab(activeTab.key, (prev) =>
          prev.map(t => (t.key === activeTab.key ? { ...t, label: info.label, fileData } : t))
        );
        return;
      }
      createNewTab();
    };
    window.addEventListener('open-library-file-tab', handler);
    return () => window.removeEventListener('open-library-file-tab', handler);
  }, [getAllTabs, promoteAndActivateTab, activateTabSynchronously, filteredTabs, activeTabIndex]);

  // 13. Sincronizar título e icono de documentos
  useEffect(() => {
    const handleTitle = (e) => {
      const { key, label } = e.detail || {};
      if (!key || !label) return;
      setSshTabs(prev =>
        prev.map(t => {
          if (t.type === TAB_TYPES.DOCUMENT && t.documentData?.key === key) {
            const icon = t.documentData?.icon || '📝';
            return {
              ...t,
              label: `${icon} ${label}`,
              documentData: {
                ...t.documentData,
                label
              }
            };
          }
          return t;
        })
      );
    };

    const handleIcon = (e) => {
      const { key, icon } = e.detail || {};
      if (!key) return;
      setSshTabs(prev =>
        prev.map(t => {
          if (t.type === TAB_TYPES.DOCUMENT && t.documentData?.key === key) {
            const finalIcon = icon || '📄';
            return {
              ...t,
              label: `${finalIcon} ${t.documentData.label}`,
              documentData: {
                ...t.documentData,
                icon: icon || null
              }
            };
          }
          return t;
        })
      );
    };

    const handleContent = (e) => {
      const { key, content, markdownSource, tags } = e.detail || {};
      if (!key) return;
      setSshTabs(prev =>
        prev.map(t => {
          if (t.type === TAB_TYPES.DOCUMENT && t.documentData?.key === key) {
            return {
              ...t,
              documentData: {
                ...t.documentData,
                ...(content !== undefined ? { content } : {}),
                ...(markdownSource !== undefined ? { markdownSource } : {}),
                ...(Array.isArray(tags) ? { tags } : {}),
                updatedAt: Date.now()
              }
            };
          }
          return t;
        })
      );
    };

    // Renombrar o borrar un archivo en el sidebar debe reflejarse en su pestaña
    const handleLibraryFileUpdated = (e) => {
      const { key, label, data } = e.detail || {};
      if (!key) return;
      setSshTabs(prev =>
        prev.map(t => {
          if (t.type === TAB_TYPES.LIBRARY_FILE && t.fileData?.key === key) {
            return {
              ...t,
              label: label || t.label,
              fileData: { ...t.fileData, ...(data || {}), label: label || t.fileData.label }
            };
          }
          return t;
        })
      );
    };

    const handleLibraryFileRemoved = (e) => {
      const keys = e.detail?.keys || (e.detail?.key ? [e.detail.key] : []);
      if (!keys.length) return;
      const removed = new Set(keys);
      setSshTabs(prev =>
        prev.filter(t => !(t.type === TAB_TYPES.LIBRARY_FILE && removed.has(t.fileData?.key)))
      );
    };

    window.addEventListener('document-title-updated', handleTitle);
    window.addEventListener('document-icon-updated', handleIcon);
    window.addEventListener('document-content-updated', handleContent);
    window.addEventListener('library-file-updated', handleLibraryFileUpdated);
    window.addEventListener('library-file-removed', handleLibraryFileRemoved);
    return () => {
      window.removeEventListener('document-title-updated', handleTitle);
      window.removeEventListener('document-icon-updated', handleIcon);
      window.removeEventListener('document-content-updated', handleContent);
      window.removeEventListener('library-file-updated', handleLibraryFileUpdated);
      window.removeEventListener('library-file-removed', handleLibraryFileRemoved);
    };
  }, [setSshTabs]);

  // 14. Creación de pestañas fijadas (AI Clients, Audit, etc.)
  useEffect(() => {
    const handleCreateAuditTab = (event) => {
      const { tabId, title, recordings } = event.detail;
      const newAuditTab = {
        key: tabId,
        label: title,
        type: 'audit-global',
        recordings: recordings,
        createdAt: Date.now(),
        groupId: null
      };
      setSshTabs(prevTabs => appendTab(prevTabs, newAuditTab));
      placeNewTabInOrder({
        tabId,
        activeTab: filteredTabs?.[activeTabIndex],
        setOpenTabOrder,
        setLastOpenedTabKey,
        setOnCreateActivateTabKey
      });
    };
    window.addEventListener('create-audit-tab', handleCreateAuditTab);

    const handleCreateTerminalTab = (event) => {
      const { type, distroInfo } = event.detail;
      window.dispatchEvent(new CustomEvent('create-local-terminal', {
        detail: { terminalType: type, distroInfo: distroInfo }
      }));
    };
    window.addEventListener('create-terminal-tab', handleCreateTerminalTab);

    const insertPinnedTab = (tab) => {
      if (!tab) return;
      if (activeGroupId !== null) {
        const currentGroupKey = activeGroupId || 'no-group';
        setGroupActiveIndices(prev => ({
          ...prev,
          [currentGroupKey]: activeTabIndex
        }));
        setActiveGroupId(null);
      }
      setSshTabs(prevTabs => appendTab(prevTabs, tab));
      placeNewTabInOrder({
        tabId: tab.key,
        activeTab: filteredTabs?.[activeTabIndex],
        setOpenTabOrder,
        setLastOpenedTabKey,
        setOnCreateActivateTabKey
      });
    };

    const handleCreateAnythingLLMTab = (event) => insertPinnedTab(event.detail?.tab);
    const handleCreateOpenWebUITab = (event) => insertPinnedTab(event.detail?.tab);
    const handleCreateLibreChatTab = (event) => insertPinnedTab(event.detail?.tab);
    const handleCreateAgentZeroTab = (event) => insertPinnedTab(event.detail?.tab);
    const handleCreateOpenClawTab = (event) => insertPinnedTab(event.detail?.tab);
    const handleCreateOpenNotebookTab = (event) => insertPinnedTab(event.detail?.tab);

    const handleCreateRecordingPlayerTab = (event) => {
      const recording = event.detail?.recording;
      if (!recording?.id) return;
      const tabId = `player_${recording.id}_${Date.now()}`;
      const label = recording.sessionName || recording.title || recording.metadata?.title || i18n.t('session.recording.playbackFallback');
      insertPinnedTab({
        key: tabId,
        label: `▶️ ${label}`,
        type: 'recording-player',
        recording,
        createdAt: Date.now(),
        groupId: null
      });
    };

    window.addEventListener('create-anythingllm-tab', handleCreateAnythingLLMTab);
    window.addEventListener('create-openwebui-tab', handleCreateOpenWebUITab);
    window.addEventListener('create-librechat-tab', handleCreateLibreChatTab);
    window.addEventListener('create-agentzero-tab', handleCreateAgentZeroTab);
    window.addEventListener('create-openclaw-tab', handleCreateOpenClawTab);
    window.addEventListener('create-open-notebook-tab', handleCreateOpenNotebookTab);
    window.addEventListener('create-recording-player-tab', handleCreateRecordingPlayerTab);

    return () => {
      window.removeEventListener('create-audit-tab', handleCreateAuditTab);
      window.removeEventListener('create-terminal-tab', handleCreateTerminalTab);
      window.removeEventListener('create-anythingllm-tab', handleCreateAnythingLLMTab);
      window.removeEventListener('create-openwebui-tab', handleCreateOpenWebUITab);
      window.removeEventListener('create-librechat-tab', handleCreateLibreChatTab);
      window.removeEventListener('create-agentzero-tab', handleCreateAgentZeroTab);
      window.removeEventListener('create-openclaw-tab', handleCreateOpenClawTab);
      window.removeEventListener('create-open-notebook-tab', handleCreateOpenNotebookTab);
      window.removeEventListener('create-recording-player-tab', handleCreateRecordingPlayerTab);
    };
  }, [
    nodes,
    setSshTabs,
    setLastOpenedTabKey,
    setOnCreateActivateTabKey,
    setActiveTabIndex,
    setGroupActiveIndices,
    setOpenTabOrder,
    activeGroupId,
    activeTabIndex,
    filteredTabs,
    setActiveGroupId
  ]);

  // 15. Abrir herramienta de red como pestaña
  useEffect(() => {
    const handleOpenNetworkTool = (event) => {
      const { toolId, toolLabel } = event.detail || {};
      if (!toolId) return;
      const mode = event.detail?.mode === 'new' ? 'new' : 'reuse';
      const label = toolLabel || toolId;

      const applyToolToTab = (tabKey) => {
        promoteAndActivateTab(tabKey, (prev) =>
          prev.map(t =>
            t.key === tabKey
              ? { ...t, label, toolId }
              : t
          )
        );
      };

      const createNewTab = () => {
        const tabId = `network-tool-${toolId}-${Date.now()}`;
        const newTab = {
          key: tabId,
          label,
          type: TAB_TYPES.NETWORK_TOOL,
          toolId,
          groupId: null,
          createdAt: Date.now()
        };
        promoteAndActivateTab(tabId, (prev) => appendTab(prev, newTab));
      };

      if (mode === 'new') {
        createNewTab();
        return;
      }

      const activeTab = filteredTabs?.[activeTabIndex];
      if (activeTab?.type === TAB_TYPES.NETWORK_TOOL) {
        if (activeTab.toolId === toolId) {
          return;
        }
        applyToolToTab(activeTab.key);
        return;
      }

      const allTabs = getAllTabs();
      const existingSame = allTabs.find(
        t => t.type === TAB_TYPES.NETWORK_TOOL && t.toolId === toolId
      );
      if (existingSame) {
        activateTabSynchronously(existingSame.key);
        return;
      }

      const anyToolTab = allTabs
        .filter(t => t.type === TAB_TYPES.NETWORK_TOOL)
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
      if (anyToolTab) {
        applyToolToTab(anyToolTab.key);
        return;
      }

      createNewTab();
    };

    window.addEventListener('open-network-tool', handleOpenNetworkTool);
    return () => {
      window.removeEventListener('open-network-tool', handleOpenNetworkTool);
    };
  }, [getAllTabs, promoteAndActivateTab, activateTabSynchronously, filteredTabs, activeTabIndex]);

  // 15b. Abrir herramienta forense (DFIR) como pestaña propia
  useEffect(() => {
    const handleOpenForensicsTab = (event) => {
      const detail = event?.detail || {};
      const mode = detail.mode === 'new' ? 'new' : 'reuse';
      const target = detail.target || null;
      const label = target?.label ? i18n.t('session.tabs.forensicsNamed', { name: target.label }) : i18n.t('session.tabs.forensics');

      const createNewTab = () => {
        const tabId = `forensics-${Date.now()}`;
        const newTab = {
          key: tabId,
          label,
          type: TAB_TYPES.FORENSICS,
          initialTarget: target,
          targetNonce: Date.now(),
          groupId: null,
          createdAt: Date.now()
        };
        promoteAndActivateTab(tabId, (prev) => appendTab(prev, newTab));
      };

      if (mode === 'new') {
        createNewTab();
        return;
      }

      const existing = getAllTabs().find(t => t.type === TAB_TYPES.FORENSICS);
      if (existing) {
        if (target) {
          promoteAndActivateTab(existing.key, (prev) =>
            prev.map(t => t.key === existing.key
              ? { ...t, label, initialTarget: target, targetNonce: Date.now() }
              : t)
          );
        } else {
          activateTabSynchronously(existing.key);
        }
        return;
      }
      createNewTab();
    };

    window.addEventListener('open-forensics-tab', handleOpenForensicsTab);
    return () => {
      window.removeEventListener('open-forensics-tab', handleOpenForensicsTab);
    };
  }, [getAllTabs, promoteAndActivateTab, activateTabSynchronously]);

  // 16. Abrir configuración como pestaña
  useEffect(() => {
    const MAIN_TAB_ALIASES = {
      security: 'seguridad',
      users: 'usuarios',
      sync: 'sincronizacion',
      appearance: 'apariencia',
      updates: 'actualizaciones',
      about: 'informacion',
      ai: 'clientes-ia',
      general: 'general',
      rdp: 'rdp',
      apps: 'apps',
      cygwin: 'apps',
      'import-export': 'importar-exportar',
      import: 'importar-exportar',
      export: 'importar-exportar',
      'importar-exportar': 'importar-exportar',
      integrations: 'integraciones',
      integraciones: 'integraciones'
    };

    const handleOpenSettingsTab = (event) => {
      const detail = event.detail || {};
      const rawMainTab = detail.mainTab || detail.tab;
      const mainTab = rawMainTab ? (MAIN_TAB_ALIASES[rawMainTab] || rawMainTab) : undefined;
      const subTab = rawMainTab === 'cygwin' && !detail.subTab ? 'cygwin' : detail.subTab;
      const allTabs = getAllTabs();
      const existing = allTabs.find(t => t.type === 'settings');

      if (existing) {
        setSshTabs(prev => prev.map(t => t.key === existing.key ? { ...t, mainTab, subTab } : t));
        setOnCreateActivateTabKey(existing.key);
      } else {
        const tabLabel = i18n.t('tooltips.settings') || 'Configuración';
        const newTab = {
          key: `settings-tab-${Date.now()}`,
          label: tabLabel,
          type: 'settings',
          mainTab,
          subTab,
          groupId: null,
          createdAt: Date.now()
        };
        setSshTabs(prev => appendTab(prev, newTab));
        placeNewTabInOrder({
          tabId: newTab.key,
          activeTab: filteredTabs?.[activeTabIndex],
          setOpenTabOrder,
          setLastOpenedTabKey,
          setOnCreateActivateTabKey
        });
      }
    };

    window.addEventListener('open-settings-tab', handleOpenSettingsTab);
    return () => {
      window.removeEventListener('open-settings-tab', handleOpenSettingsTab);
    };
  }, [getAllTabs, setSshTabs, setLastOpenedTabKey, setOnCreateActivateTabKey, setOpenTabOrder, filteredTabs, activeTabIndex]);

  // 17. Cerrar pestañas bajo demanda
  useEffect(() => {
    const handleCloseTabEvent = (e) => {
      const tabKey = e.detail?.tabKey;
      if (!tabKey) return;
      const allTabs = getAllTabs();
      const tabToClose = allTabs.find(t => t.key === tabKey);
      if (tabToClose) {
        const idx = allTabs.indexOf(tabToClose);
        handleTabClose(tabToClose, idx, tabToClose.type === 'home');
      }
    };

    window.addEventListener('close-tab', handleCloseTabEvent);
    return () => {
      window.removeEventListener('close-tab', handleCloseTabEvent);
    };
  }, [getAllTabs, handleTabClose]);

  // 18. Callbacks RDP / Sidebar
  useEffect(() => {
    if (!sidebarCallbacksRef.current) {
      sidebarCallbacksRef.current = {};
    }

    sidebarCallbacksRef.current.showProtocolSelection = () => {
      setShowProtocolSelectionDialog(true);
    };
    sidebarCallbacksRef.current.createSSH = (targetFolder = null) => {
      window.dispatchEvent(new CustomEvent('open-new-unified-connection-dialog'));
    };
    sidebarCallbacksRef.current.editRDP = (node) => {
      openEditRdpDialog(node);
    };
    sidebarCallbacksRef.current.editSSH = (node) => {
      openEditSSHDialog(node);
    };
    sidebarCallbacksRef.current.connectRDP = (node) => {
      onOpenRdpConnection(node, nodes);
    };
    const onMcpConnectRdp = (ev) => {
      const name = ev?.detail?.name;
      if (!name || typeof onOpenRdpConnection !== 'function') return;
      const want = String(name).toLowerCase();
      const walk = (list) => {
        for (const n of list || []) {
          const id = String(n.key || n.id || '');
          const label = String(n.label || n.name || '').toLowerCase();
          const type = n.data?.type || n.type;
          if ((type === 'rdp' || type === 'rdp-guacamole')
              && (id === name || label === want || label.includes(want))) {
            return n;
          }
          const child = walk(n.children);
          if (child) return child;
        }
        return null;
      };
      const node = walk(nodes);
      if (node) onOpenRdpConnection(node, nodes);
      else console.warn('[MCP] mcp-connect-rdp: no se encontro', name);
    };
    window.addEventListener('mcp-connect-rdp', onMcpConnectRdp);
    sidebarCallbacksRef.current.editVNC = (node) => {
      openEditVncDialog(node);
    };
    sidebarCallbacksRef.current.connectVNC = (node) => {
      onOpenVncConnection(node, nodes);
    };
    sidebarCallbacksRef.current.openFileConnection = (node, nodesList) => {
      onOpenFileConnection(node, nodesList);
    };
    sidebarCallbacksRef.current.editFileConnection = (node) => {
      openEditFileConnectionDialog(node);
    };
    sidebarCallbacksRef.current.openSSHTunnel = (node, nodesList) => {
      onOpenSSHTunnel(node, nodesList);
    };
    sidebarCallbacksRef.current.editSSHTunnel = (node) => {
      if (openEditSSHTunnelDialog) {
        openEditSSHTunnelDialog(node);
      }
    };
    sidebarCallbacksRef.current.duplicateSSHTunnel = (node, options) => {
      if (duplicateSSHTunnel) {
        duplicateSSHTunnel(node, options);
      }
    };
    if (!sidebarCallbacksRef.current.deleteNode) {
      sidebarCallbacksRef.current.deleteNode = (nodeKey, nodeLabel) => {
        const nodeInfo = findParentNodeAndIndex ? findParentNodeAndIndex(nodes, nodeKey) : { node: null };
        const hasChildren = !!(nodeInfo?.node && Array.isArray(nodeInfo.node.children) && nodeInfo.node.children.length);
        if (confirmDeleteNode) {
          confirmDeleteNode(nodeKey, nodeLabel, hasChildren, nodes, setNodes);
        }
      };
    }
    return () => {
      window.removeEventListener('mcp-connect-rdp', onMcpConnectRdp);
    };
  }, [
    nodes,
    setNodes,
    findParentNodeAndIndex,
    confirmDeleteNode,
    sidebarCallbacksRef,
    openEditFileConnectionDialog,
    onOpenSSHTunnel,
    openEditSSHTunnelDialog,
    duplicateSSHTunnel,
    setShowProtocolSelectionDialog,
    openEditRdpDialog,
    openEditSSHDialog,
    onOpenRdpConnection,
    openEditVncDialog,
    onOpenVncConnection,
    onOpenFileConnection
  ]);

  // 19. Guardar conexión de archivos
  useEffect(() => {
    const handleSaveFileConnection = (event) => {
      const fileData = event.detail;
      if (fileData && handleSaveFileConnectionToSidebar) {
        handleSaveFileConnectionToSidebar(fileData, false, null);
      }
    };

    window.addEventListener('save-file-connection', handleSaveFileConnection);
    return () => {
      window.removeEventListener('save-file-connection', handleSaveFileConnection);
    };
  }, [handleSaveFileConnectionToSidebar]);

  const handleEditConnectionFromUsers = useCallback((node) => {
    if (!node) return;

    // Recientes/favoritos pasan un serializable (originalKey/connectionId) sin key de árbol.
    // Sin resolver al nodo real, EditConnectionTabContent trata !node.key como "nueva" y duplica.
    const hasTreeKey = !!(node.key && !String(node.key).startsWith('temp_'));
    let resolvedNode = node;
    if (!hasTreeKey) {
      const treeKey = node.originalKey || node.connectionId || node.key;
      const found = treeKey && findNodeByKey ? findNodeByKey(nodes, treeKey) : null;
      if (found) {
        resolvedNode = found;
      } else {
        if (toast?.current?.show) {
          toast.current.show({
            severity: 'warn',
            summary: i18n.t('session.tabs.connectionNotFound'),
            detail: i18n.t('session.tabs.connectionGone'),
            life: 4000
          });
        }
        return;
      }
    }

    const type = resolvedNode.type || resolvedNode.data?.type;

    if (type === 'rdp' || type === 'rdp-guacamole') {
      openEditRdpDialog(resolvedNode);
      return;
    }
    if (type === 'vnc' || type === 'vnc-guacamole') {
      openEditVncDialog(resolvedNode);
      return;
    }
    if (type === 'sftp' || type === 'ftp' || type === 'scp') {
      openEditFileConnectionDialog(resolvedNode);
      return;
    }
    if (type === 'ssh-tunnel') {
      if (openEditSSHTunnelDialog) {
        openEditSSHTunnelDialog(resolvedNode);
      }
      return;
    }
    openEditSSHDialog(resolvedNode);
  }, [nodes, findNodeByKey, toast, openEditRdpDialog, openEditVncDialog, openEditFileConnectionDialog, openEditSSHTunnelDialog, openEditSSHDialog]);

  // 20. Abrir diálogo unificado de nueva conexión
  useEffect(() => {
    const handleOpenNewUnifiedConnectionDialog = (e) => {
      const activeTab = e?.detail?.activeTab;
      const initialCategory = e?.detail?.initialCategory;

      if (initialCategory) return;

      if (activeTab === 'password') {
        if (setShowUnifiedConnectionDialog) {
          setShowUnifiedConnectionDialog(true);
          window.__unifiedDialogActiveTab = 'password';
        }
      } else if (openNewUnifiedConnectionDialog) {
        openNewUnifiedConnectionDialog();
      }
    };

    window.addEventListener('open-new-unified-connection-dialog', handleOpenNewUnifiedConnectionDialog);
    return () => {
      window.removeEventListener('open-new-unified-connection-dialog', handleOpenNewUnifiedConnectionDialog);
    };
  }, [openNewUnifiedConnectionDialog, setShowUnifiedConnectionDialog]);

  // 21. Abrir el hub de herramientas (la llave, el dock y el diálogo antiguo)
  useEffect(() => {
    const openToolsHub = (toolId) => {
      const allTabs = getAllTabs();
      const existing = allTabs.find(t => t.type === TAB_TYPES.TOOLS_HUB || t.type === 'tools-hub');
      if (existing) {
        if (toolId) {
          setSshTabs(prev => prev.map(t => t.key === existing.key ? { ...t, toolId } : t));
        }
        setOnCreateActivateTabKey(existing.key);
        return;
      }
      const newTab = {
        key: `tools-hub-${Date.now()}`,
        label: i18n.t('tooltips.tools') || 'Herramientas',
        type: TAB_TYPES.TOOLS_HUB,
        toolId: toolId || null,
        groupId: null,
        createdAt: Date.now()
      };
      setSshTabs(prev => appendTab(prev, newTab));
      placeNewTabInOrder({
        tabId: newTab.key,
        activeTab: filteredTabs?.[activeTabIndex],
        setOpenTabOrder,
        setLastOpenedTabKey,
        setOnCreateActivateTabKey
      });
    };

    const handleOpenToolsHub = (event) => openToolsHub(event.detail?.toolId);
    const handleSelectTool = (event) => {
      const toolId = event.detail?.toolId;
      if (!toolId) return;
      setSshTabs(prev => prev.map(t => (
        t.type === TAB_TYPES.TOOLS_HUB || t.type === 'tools-hub' ? { ...t, toolId } : t
      )));
    };

    window.addEventListener('open-tools-hub', handleOpenToolsHub);
    window.addEventListener('open-network-tools-dialog', handleOpenToolsHub);
    window.addEventListener('tools-hub:select', handleSelectTool);
    return () => {
      window.removeEventListener('open-tools-hub', handleOpenToolsHub);
      window.removeEventListener('open-network-tools-dialog', handleOpenToolsHub);
      window.removeEventListener('tools-hub:select', handleSelectTool);
    };
  }, [getAllTabs, setSshTabs, setLastOpenedTabKey, setOnCreateActivateTabKey, setOpenTabOrder, filteredTabs, activeTabIndex]);

  // 22. Reactivación automática de rdpTabs
  useEffect(() => {
    if (activatingNowRef.current || onCreateActivateTabKey || lastOpenedTabKey) return;
    if (rdpTabs.length > 0) {
      const allTabs = getAllTabs();
      const lastRdpTab = rdpTabs[rdpTabs.length - 1];
      const rdpTabIndex = allTabs.findIndex(tab => tab.key === lastRdpTab.key);
      if (rdpTabIndex !== -1) {
        setActiveTabIndex(rdpTabIndex);
      }
    }
  }, [rdpTabs, onCreateActivateTabKey, lastOpenedTabKey, openTabOrder, activatingNowRef, getAllTabs, setActiveTabIndex]);

  // 23. Auto-guardar contraseña correcta de SSH
  useEffect(() => {
    const handlePasswordCorrect = (event) => {
      const { originalKey, password } = event.detail;
      if (!originalKey || !password) return;

      setNodes(prevNodes => {
        const updatePasswordInNodes = (nodesList) => {
          return nodesList.map(node => {
            if (node.key === originalKey) {
              return {
                ...node,
                data: {
                  ...node.data,
                  password: password
                }
              };
            }
            if (node.children && node.children.length > 0) {
              return {
                ...node,
                children: updatePasswordInNodes(node.children)
              };
            }
            return node;
          });
        };
        return updatePasswordInNodes(prevNodes);
      });

      try {
        const node = findNodeByKey(nodes, originalKey);
        if (node && node.data) {
          const oldConnection = connectionStore.helpers.fromSidebarNode(node);
          const newConnection = connectionStore.helpers.fromSidebarNode({
            ...node,
            data: {
              ...node.data,
              password: password
            }
          });
          connectionStore.updateFavoriteOnEdit(oldConnection, newConnection);
          connectionStore.recordRecent(newConnection);
        }
      } catch (e) {
        console.warn('Error actualizando stores de conexión tras password manual:', e);
      }

      if (toast?.current?.show) {
        toast.current.show({
          severity: 'success',
          summary: i18n.t('session.tabs.passwordSaved'),
          detail: i18n.t('session.tabs.passwordUpdated'),
          life: 3000
        });
      }
    };

    window.addEventListener('ssh:password-correct', handlePasswordCorrect);
    return () => window.removeEventListener('ssh:password-correct', handlePasswordCorrect);
  }, [nodes, setNodes, findNodeByKey, toast]);

  // 24. Zoom de fuente con Ctrl + rueda de ratón en terminales
  useEffect(() => {
    const handleWheel = (e) => {
      if (!e.ctrlKey) return;

      const target = e.target;
      const el = target instanceof Element ? target : (target?.nodeType === 3 ? target.parentElement : null);
      if (!el) return;

      const isOverTerminal = Boolean(
        el.closest?.('.xterm') ||
        el.closest?.('.terminal-outer-padding') ||
        el.closest?.('.terminal-container') ||
        el.closest?.('.terminal-frame') ||
        el.closest?.('.xterm-screen') ||
        el.closest?.('.xterm-viewport') ||
        el.closest?.('[class*="terminal"]') ||
        el.closest?.('[class*="xterm"]') ||
        el.classList?.contains('xterm') ||
        el.classList?.contains('terminal-outer-padding')
      );

      if (!isOverTerminal) return;

      e.preventDefault();
      e.stopPropagation();

      const delta = e.deltaY < 0 ? 1 : (e.deltaY > 0 ? -1 : 0);
      if (delta === 0) return;
      const step = 1;

      const updateFontSize = (currentSize, setter, storageKey, min = 8, max = 32) => {
        const parsed = parseInt(currentSize, 10);
        const validCurrent = isNaN(parsed) ? 14 : parsed;
        const newSize = Math.max(min, Math.min(max, validCurrent + (delta * step)));
        if (newSize !== validCurrent) {
          if (typeof setter === 'function') {
            setter(newSize);
          }
          localStorage.setItem(storageKey, newSize.toString());
          if (storageKey === 'basicapp_font_size' || storageKey === 'basicapp_terminal_font_size') {
            localStorage.setItem('basicapp_font_size', newSize.toString());
            localStorage.setItem('basicapp_terminal_font_size', newSize.toString());
            try {
              document.documentElement.style.setProperty('--terminal-font-size', `${newSize}px`);
            } catch { }
          }
          window.dispatchEvent(new CustomEvent('localStorageChange', {
            detail: { key: storageKey, value: newSize.toString() }
          }));
          window.dispatchEvent(new CustomEvent('font-size-changed', {
            detail: { fontSize: newSize, storageKey }
          }));
          window.dispatchEvent(new CustomEvent('terminal-settings-changed', {
            detail: { [storageKey]: newSize, fontSize: newSize }
          }));
          window.dispatchEvent(new StorageEvent('storage', {
            key: storageKey,
            newValue: newSize.toString()
          }));
        }
        return newSize;
      };

      const currentSSHSize = parseInt(fontSize, 10) || parseInt(localStorage.getItem('basicapp_font_size'), 10) || 14;
      updateFontSize(currentSSHSize, setFontSize, 'basicapp_font_size');

      const currentLocalSize = parseInt(localFontSize, 10) || parseInt(localStorage.getItem('basicapp_local_terminal_font_size'), 10) || 14;
      updateFontSize(currentLocalSize, setLocalFontSize, 'basicapp_local_terminal_font_size');

      const currentLinuxSize = parseInt(localStorage.getItem('nodeterm_linux_font_size') || localFontSize || '14', 10);
      const newLinuxSize = updateFontSize(currentLinuxSize, () => { }, 'nodeterm_linux_font_size');
      window.dispatchEvent(new CustomEvent('terminal-settings-changed', {
        detail: { linuxFontSize: newLinuxSize }
      }));

      const currentDockerSize = parseInt(dockerFontSize, 10) || parseInt(localStorage.getItem('nodeterm_docker_font_size'), 10) || 14;
      updateFontSize(currentDockerSize, setDockerFontSize, 'nodeterm_docker_font_size');
    };

    document.addEventListener('wheel', handleWheel, { passive: false, capture: true });
    return () => {
      document.removeEventListener('wheel', handleWheel, { capture: true });
    };
  }, [fontSize, setFontSize, localFontSize, setLocalFontSize, dockerFontSize, setDockerFontSize]);

  return {
    promoteAndActivateTab,
    activateTabSynchronously,
    handleOpenEditConnectionTab,
    handleSyncActiveEditTabFromSidebar,
    handleOpenNewConnectionTab,
    openEditSSHDialog,
    openEditRdpDialog,
    openEditVncDialog,
    openEditFileConnectionDialog,
    openEditSSHTunnelDialog,
    handleEditConnectionFromUsers
  };
};

export default useGlobalAppEvents;
