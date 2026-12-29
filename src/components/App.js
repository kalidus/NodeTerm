import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import { useTabManagement } from '../hooks/useTabManagement';
import { useConnectionManagement } from '../hooks/useConnectionManagement';
import { useSidebarManagement } from '../hooks/useSidebarManagement';
import { useThemeManagement } from '../hooks/useThemeManagement';
import { useDragAndDrop } from '../hooks/useDragAndDrop';
import localStorageSyncService from '../services/LocalStorageSyncService';
import { setVaultEncryptedItem } from '../shared/vault-write';
import { VAULT_ALLOW_SHRINK_KEYS_META } from '../shared/vault-shrink-guard';
import { consumeNextVaultShrink } from '../utils/vaultAllowShrink';
import { waitForVaultSyncIfNeeded } from '../utils/waitForVaultSync';
import { publishHomeSessions } from '../utils/homeSessionBus';
import { setHomeTabActive } from '../utils/homeTabActiveBus';
import { migrateWallixBastionInTree, mergeWallixBastionFromIncoming } from '../utils/wallixBastion';
import { isSecretEntry } from '../services/terminalAgentState';
import { broadcastDestinationIds, findTabOwningTerminal, findTerminalNode } from '../utils/broadcastMembership';
import { resolveActiveSshSession } from '../utils/activeSshSession';
import { resolvePtyChannel } from '../utils/localPtyChannel';

import { loadSavedTabTheme } from '../utils/tabThemeLoader';
import i18n from '../i18n';
import ErrorBoundary from './ErrorBoundary';

import { useStatusBarSettings } from '../hooks/useStatusBarSettings';
import { useSessionManagement } from '../hooks/useSessionManagement';
import { useDialogManagement } from '../hooks/useDialogManagement';
import { useContextMenuManagement } from '../hooks/useContextMenuManagement';
import { useWindowManagement } from '../hooks/useWindowManagement';
import { useTreeManagement } from '../hooks/useTreeManagement';
import { useFormHandlers } from '../hooks/useFormHandlers';
import { useSplitManagement } from '../hooks/useSplitManagement';
import { useTreeOperations } from '../hooks/useTreeOperations';
import { useTabRendering } from '../hooks/useTabRendering';
import { useTabSurfaces } from '../hooks/useTabSurfaces';
import { getAllFolders } from '../utils/treeFolders';
import { useRecordingManagement } from '../hooks/useRecordingManagement';
import { Splitter, SplitterPanel } from 'primereact/splitter';
import { Card } from 'primereact/card';
import { Toast } from 'primereact/toast';
import { Button } from 'primereact/button';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { appConfirm } from './ui/AppConfirm';
import { TabView, TabPanel } from 'primereact/tabview';

import { ContextMenu } from 'primereact/contextmenu';
import TreeContextMenu from './contextmenus/TreeContextMenu';
import { themes } from '../themes';


// Componentes modulares de la aplicación
import { AppHeader, AppModals } from './app/index';
import MinimalModeExitButton from './MinimalModeExitButton';
import TabBarRestoreButton from './TabBarRestoreButton';
import { useMcpAgentBridge } from '../hooks/useMcpAgentBridge';
import { useVaultSession, readConnectionDecryptCache, writeConnectionDecryptCache } from '../hooks/useVaultSession';
import { useGlobalAppEvents } from '../hooks/useGlobalAppEvents';
import { useAppChromeLayout } from '../hooks/useAppChromeLayout';

import vaultKeyring from '../services/VaultKeyring';
import {
  loadVisibleConnectionTrees,
  savePartitionedConnectionTrees,
  saveActiveVaultConnectionTree,
  loadVaultConnectionTree,
  stripVaultRootNodes,
  listRegisteredExtraVaults
} from '../utils/extraConnectionVaults';
import { isMultiVaultEnabled } from '../utils/multiVaultFlag';
import {
  getActiveConnectionVaultId,
  setVisibleConnectionVaultIds,
  toggleVisibleConnectionVault,
  DEFAULT_VAULT_ID
} from '../utils/activeConnectionVault';
import { connectionVaultStorageKey, isVaultRoot } from '../shared/vault-connection-trees';
import {
  seedEmptyDomainVaultBlobs,
  removeExtraVaultLocalStorageKeys,
  saveActiveVaultDomainTree,
  loadVaultDomainTree
} from '../utils/extraDomainVaults';
import ExtraVaultUnlockDialog from './vault/ExtraVaultUnlockDialog';
import CreateExtraVaultDialog from './vault/CreateExtraVaultDialog';
import {
  getConnectionSearchShortcut,
  matchesShortcut,
  shouldIgnoreShortcutTarget,
} from '../utils/keyboardShortcuts';
import {
  insertNodesIntoVaultTree,
  buildVaultFolderOptions
} from '../utils/importIntoVaultTree';
import connectionStore, { recordRecent, toggleFavorite, addGroupToFavorites, removeGroupFromFavorites, isGroupFavorite, recordRecentPassword, helpers as connectionHelpers } from '../utils/connectionStore';
import {
  loadDocumentTree,
  loadDocumentTreeVisible,
  saveDocumentTree
} from '../utils/documentStore';
import { terminalAgentBridge } from '../services/TerminalAgentBridge';
import {
  getTabTypeAndIndex,
  moveTabToFirst,
  handleTerminalContextMenu,
  handleGuacamoleCreateTab
} from '../utils/tabEventHandlers';
import TabContextMenu from './contextmenus/TabContextMenu';
import TerminalContextMenu from './contextmenus/TerminalContextMenu';
import OverflowMenu from './contextmenus/OverflowMenu';
import TabHeader from './TabHeader';
import TabContentRenderer from './TabContentRenderer';
import MainContentArea from './MainContentArea';
import {
  STORAGE_KEYS,
  GROUP_KEYS,
  THEME_DEFAULTS,
  TAB_INDEXES,
  EVENT_NAMES,
  TAB_TYPES,
  CONNECTION_STATUS
} from '../utils/constants';
import { LazyDialogsManager, TabChunkFallback, preloadHeavyTabChunks } from './tabLoaders';
import { loadXtermModules } from '../utils/xtermLoader';
import { isHomeButtonLocked as readHomeButtonLocked } from '../utils/homeTabDefaults';

const App = () => {
  const [showImportDialog, setShowImportDialog] = React.useState(false);
  const [showExportDialog, setShowExportDialog] = React.useState(false);
  const [showImportExportDialog, setShowImportExportDialog] = React.useState(false);
  const [showWallixRefreshDialog, setShowWallixRefreshDialog] = React.useState(false);
  const [wallixRefreshNode, setWallixRefreshNode] = React.useState(null);
  const resizeTimeoutRef = useRef(null);
  const [showImportWizard, setShowImportWizard] = React.useState(false);
  const [isAppReady, setIsAppReady] = React.useState(false);
  const [isLoadingConnections, setIsLoadingConnections] = React.useState(true);
  const hasLoadedNodesRef = useRef(false);
  const [importPreset, setImportPreset] = React.useState(null);
  const [documentFolderOptions, setDocumentFolderOptions] = React.useState([]);
  const toast = useRef(null);

  const {
    secureStorage,
    needsUnlock,
    needsMasterKeySetup,
    masterKey,
    showCloudRestoreMasterKey,
    setShowCloudRestoreMasterKey,
    cloudRestoreVaults,
    extraVaultUnlock,
    setExtraVaultUnlock,
    showCreateExtraVault,
    setShowCreateExtraVault,
    visibleVaultIds,
    setVisibleVaultIds,
    visibleVaultIdsRef,
    handleUnlockSuccess,
    handleMasterKeySetupSuccess,
    handleCloudRestoreMasterKeySuccess,
    handleMasterPasswordConfigured,
    handleMasterPasswordChanged
  } = useVaultSession({ setIsAppReady, toast });

  React.useEffect(() => {
    if (showImportWizard) {
      const loadDocFolders = async () => {
        try {
          const loaded = isMultiVaultEnabled()
            ? await loadDocumentTreeVisible(secureStorage, masterKey)
            : { nodes: await loadDocumentTree(secureStorage, masterKey) };
          const list = buildVaultFolderOptions(loaded.nodes || [], {
            folderPredicate: (n) => n && n.type === 'document-folder'
          });
          setDocumentFolderOptions(list);
        } catch (error) {
          console.error('Error loading document folders for import wizard:', error);
        }
      };
      loadDocFolders();
    }
  }, [showImportWizard, secureStorage, masterKey]);

  const {
    titleBarCollapsed,
    handleToggleTitleBar,
    tabBarCollapsed,
    mainFrameHeaderCollapsed,
    setMainFrameHeaderCollapsed,
    isMinimalMode,
  } = useAppChromeLayout();

  // 🚀 OPTIMIZACIÓN: Cargar tema de pestañas de forma diferida para no bloquear el render inicial
  useEffect(() => {
    // Función para inicializar todos los temas de forma robusta
    const initializeAllThemes = async () => {
      try {
        // Inicializando temas

        // 1. Cargar tema de tabs (ligero, puede ejecutarse inmediatamente)
        loadSavedTabTheme();

        // 🚀 OPTIMIZACIÓN: Diferir importaciones pesadas usando requestIdleCallback
        // Esto permite que la UI se renderice primero
        const loadThemes = async () => {
          // 2. Importar y aplicar temas UI y status bar
          const { themeManager } = await import('../utils/themeManager');
          const { statusBarThemeManager } = await import('../utils/statusBarThemeManager');

          // 3. Aplicar temas con verificación (await para asegurar carga)
          // Preferir cargar desde archivo compartido (sync)
          await themeManager.loadSharedTheme({ skipTransition: true });
          if (statusBarThemeManager.loadSharedTheme) {
            await statusBarThemeManager.loadSharedTheme();
          } else {
            statusBarThemeManager.loadSavedTheme();
          }

          // 4. Verificar que los temas se aplicaron (la ventana sigue oculta hasta renderer-ready)
          const rootStyles = getComputedStyle(document.documentElement);
          const dialogBg = rootStyles.getPropertyValue('--ui-dialog-bg');
          const sidebarBg = rootStyles.getPropertyValue('--ui-sidebar-bg');

          if (!dialogBg || dialogBg === 'initial' || dialogBg === '' ||
            !sidebarBg || sidebarBg === 'initial' || sidebarBg === '') {
            console.warn('[Theme] Failsafe: Tema no cargado, aplicando Nord');
            themeManager.applyTheme('Nord', { skipTransition: true });
            statusBarThemeManager.applyTheme('Night Owl');
          }
        };

        // Diferir carga pesada usando requestIdleCallback si está disponible
        if (window.requestIdleCallback) {
          requestIdleCallback(() => {
            loadThemes().catch(err => {
              console.error('[THEME] Error cargando temas:', err);
            });
          }, { timeout: 300 });
        } else {
          // Fallback: usar setTimeout con delay mínimo
          setTimeout(() => {
            loadThemes().catch(err => {
              console.error('[THEME] Error cargando temas:', err);
            });
          }, 50);
        }

      } catch (error) {
        console.error('[THEME] Error inicializando temas:', error);
      }
    };

    // Ejecutar inicialización (solo carga ligera inmediatamente)
    initializeAllThemes();
  }, []);

  // Inicializar sistema de internacionalización (i18n)
  useEffect(() => {
    i18n.init().catch(err => {
      console.error('[App] Error inicializando i18n:', err);
    });
  }, []);

  const rendererReadySentRef = useRef(false);

  // La splash de Electron sigue encima hasta que el shell (o el desbloqueo) está pintado y tematizado.
  useLayoutEffect(() => {
    if (!isAppReady || rendererReadySentRef.current) return;
    let cancelled = false;

    const revealWhenPainted = async () => {
      try {
        const { themeManager } = await import('../utils/themeManager');
        const { statusBarThemeManager } = await import('../utils/statusBarThemeManager');
        const savedTheme = localStorage.getItem('ui_theme');
        if (savedTheme && !themeManager.getCurrentTheme()) {
          themeManager._applyThemeInternal(savedTheme, false, {
            preserveSidebarFontColor: true,
            skipTransition: true,
          });
        }
        await Promise.race([
          themeManager.loadSharedTheme({ skipTransition: true }),
          new Promise((resolve) => setTimeout(resolve, 150)),
        ]);
        if (typeof statusBarThemeManager.loadSavedTheme === 'function') {
          statusBarThemeManager.loadSavedTheme();
        }
        const { whenLayoutCssReady } = await import('../utils/appearanceLayout');
        const { whenTabLayoutCssReady } = await import('../utils/tabThemeLoader');
        const { loadAnimatedThemesCss, themeNeedsAnimationCss, frameStyleNeedsSkinCss, loadTerminalFrameSkinCss, loadStoredTreeThemeCss } = await import('../utils/deferredAppStyles');
        const { getCurrentTerminalFrameStyle, getCurrentHomeTabFrameStyle } = await import('../utils/terminalFrameStyle');
        await Promise.all([whenLayoutCssReady(), whenTabLayoutCssReady(), loadStoredTreeThemeCss()]);
        if (frameStyleNeedsSkinCss(getCurrentTerminalFrameStyle()) || frameStyleNeedsSkinCss(getCurrentHomeTabFrameStyle())) {
          await loadTerminalFrameSkinCss();
        }
        const activeTheme = themeManager.getCurrentTheme();
        if (themeNeedsAnimationCss(activeTheme)) {
          await loadAnimatedThemesCss(activeTheme.colors.animationType);
          themeManager.applyAnimations(activeTheme);
        }
        const vaultNeedsAuthCss = Boolean(!masterKey && (needsUnlock || needsMasterKeySetup || showCloudRestoreMasterKey));
        if (vaultNeedsAuthCss) {
          await import('./UnlockDialog');
          if (needsMasterKeySetup) await import('./MasterKeySetupForm');
        }
        if (document.body) document.body.classList.remove('theme-transitioning');
      } catch (err) {
        console.warn('[App] Tema de arranque:', err);
      }

      if (cancelled || rendererReadySentRef.current) return;

      const splash = document.getElementById('boot-splash');
      if (splash) splash.style.display = 'none';

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (cancelled || rendererReadySentRef.current) return;
          rendererReadySentRef.current = true;
          if (window.electron && window.electron.ipcRenderer) {
            window.electron.ipcRenderer.send('app:renderer-ready');
          }
        });
      });
    };

    revealWhenPainted();
    return () => { cancelled = true; };
  }, [isAppReady]);

  const [dialogsManagerArmed, setDialogsManagerArmed] = useState(false);

  // Precarga en idle largo: no competir con Home (terminal SSH ya espera 8s)
  useEffect(() => {
    if (!isAppReady) return;
    const useIdle = typeof requestIdleCallback === 'function';
    preloadHeavyTabChunks().catch((err) => {
      console.warn('[App] Precalentado de pestanas:', err);
    });
    const idleId = useIdle
      ? requestIdleCallback(() => {
          setDialogsManagerArmed(true);
          import('./DialogsManager').catch((err) => {
            console.warn('[App] Precalentado DialogsManager:', err);
          });
          loadXtermModules().catch((err) => {
            console.warn('[App] Precalentado xterm:', err);
          });
        }, { timeout: 8000 })
      : setTimeout(() => {
          setDialogsManagerArmed(true);
          import('./DialogsManager').catch((err) => {
            console.warn('[App] Precalentado DialogsManager:', err);
          });
          loadXtermModules().catch((err) => {
            console.warn('[App] Precalentado xterm:', err);
          });
        }, 8000);
    return () => {
      if (useIdle) {
        try { cancelIdleCallback(idleId); } catch (_) {}
      } else {
        clearTimeout(idleId);
      }
    };
  }, [isAppReady]);

  // One-shot: con vault, purgar árbol en claro y forzar rewrite de app-data sin claves legacy de sync
  useEffect(() => {
    if (!isAppReady) return;
    const PURGE_FLAG = 'nodeterm_purged_legacy_sync_v1';
    try {
      if (localStorage.getItem(PURGE_FLAG)) return;
      if (localStorage.getItem('connections_encrypted')) {
        localStorage.removeItem(STORAGE_KEYS.TREE_DATA);
      }
      localStorage.setItem(PURGE_FLAG, '1');
      localStorageSyncService.forceSync();
    } catch (_) {
      /* noop */
    }
  }, [isAppReady]);



  // Inicializar window.toast para acceso global
  useEffect(() => {
    const updateToast = () => {
      if (toast.current) {
        window.toast = { current: toast.current };
      }
    };

    // Actualizar inmediatamente
    updateToast();

    // Actualizar periódicamente hasta que toast esté disponible
    const interval = setInterval(() => {
      if (toast.current) {
        updateToast();
        clearInterval(interval);
      }
    }, 100);

    // Limpiar después de 5 segundos si no se inicializa
    setTimeout(() => clearInterval(interval), 5000);

    return () => clearInterval(interval);
  }, []);

  // Actualizar contador de passwords (vaults visibles)
  useEffect(() => {
    const updatePasswordsCount = async () => {
      try {
        let count = 0;
        const walk = (list) =>
          Array.isArray(list)
            ? list.reduce(
                (acc, n) =>
                  acc +
                  (n?.data?.type === 'password' ? 1 : 0) +
                  (Array.isArray(n?.children) ? walk(n.children) : 0),
                0
              )
            : 0;

        try {
          const { loadPasswordTree } = await import('../utils/passwordStore');
          const loaded = await loadPasswordTree(secureStorage, masterKey);
          count = walk(loaded.nodes || []);
        } catch {
          /* noop */
        }

        if (!isNaN(count) && count >= 0) {
          try {
            localStorage.setItem('passwords_count', String(count));
          } catch {
            /* noop */
          }
        }
      } catch {
        /* noop */
      }
    };

    updatePasswordsCount();
  }, [masterKey, secureStorage, visibleVaultIds]);

  // Handler para actualizar la contraseña de un usuario en todas sus conexiones
  const handleUpdateUserPassword = useCallback((username, newPassword, nodeIds = null) => {
    const WALLIX_PATTERN = /^(.+)@(.+)@(.+):(.+):(.+)$/;
    const getBastionTargetUser = (str) => {
      if (!str) return null;
      const m = str.match(WALLIX_PATTERN);
      if (m) return m[5];
      const i = str.lastIndexOf(':');
      return i !== -1 && i < str.length - 1 ? str.substring(i + 1) : str;
    };
    const getEffectiveUser = (n) => {
      if (n.data?.useBastionWallix && n.data?.bastionUser) {
        return getBastionTargetUser(n.data.bastionUser);
      }
      const rawUser = n.data?.user || n.data?.username;
      if (rawUser && WALLIX_PATTERN.test(rawUser)) {
        return getBastionTargetUser(rawUser);
      }
      return rawUser;
    };
    const updateNodesRecursive = (list) => list.map(n => {
      const effectiveUser = getEffectiveUser(n);
      const shouldUpdate = effectiveUser === username && (nodeIds === null || nodeIds.includes(n.key));
      return {
        ...n,
        ...(shouldUpdate ? { data: { ...n.data, password: newPassword } } : {}),
        children: n.children ? updateNodesRecursive(n.children) : n.children,
      };
    });
    setNodes(prev => updateNodesRecursive(prev));
  }, [setNodes]);

  // Lógica unificada de importación con deduplicación/merge y actualización de fuentes vinculadas
  const unifiedHandleImportComplete = async (importResult) => {
    const normalizeExact = (v) => (v || '').toString().trim().toLowerCase();
    const normalizeLabel = (v) => {
      const s = (v || '').toString();
      return s
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    };
    const isFolder = (node) => !!(node && (node.droppable || (node.children && node.children.length)));
    const isConnection = (node) => !!(node && node.data && (node.data.type === 'ssh' || node.data.type === 'rdp'));
    const makeConnKey = (node) => {
      if (!node || !node.data) return null;
      if (node.data.type === 'ssh') {
        return [normalizeExact(node.data.host), normalizeExact(node.data.port), normalizeExact(node.data.user)].join('|');
      }
      if (node.data.type === 'rdp') {
        return [normalizeExact(node.data.server), normalizeExact(node.data.port), normalizeExact(node.data.username)].join('|');
      }
      return null;
    };
    const deepCopyLocal = (obj) => JSON.parse(JSON.stringify(obj));

    const mergeChildren = (targetChildren, incomingChildren) => {
      const result = Array.isArray(targetChildren) ? deepCopyLocal(targetChildren) : [];
      const existingFolderIdxByNorm = new Map();
      const existingConnKeySet = new Set();

      for (let i = 0; i < result.length; i++) {
        const it = result[i];
        if (isFolder(it)) {
          existingFolderIdxByNorm.set(normalizeLabel(it.label), i);
        } else if (isConnection(it)) {
          const k = makeConnKey(it);
          if (k) existingConnKeySet.add(k);
        }
      }

      let addedConnections = 0;
      let addedFolders = 0;

      const appendUnique = (node) => {
        if (isFolder(node)) {
          const norm = normalizeLabel(node.label);
          if (existingFolderIdxByNorm.has(norm)) {
            const idx = existingFolderIdxByNorm.get(norm);
            const existing = result[idx];
            const mergeRes = mergeChildren(existing.children || [], node.children || []);
            existing.children = mergeRes.children;
            addedConnections += mergeRes.addedConnections;
            addedFolders += mergeRes.addedFolders;
          } else {
            const newFolder = deepCopyLocal(node);
            newFolder.children = newFolder.children || [];
            result.push(newFolder);
            existingFolderIdxByNorm.set(norm, result.length - 1);
            addedFolders += 1;
          }
        } else if (isConnection(node)) {
          const k = makeConnKey(node);
          if (k && !existingConnKeySet.has(k)) {
            result.push(node);
            existingConnKeySet.add(k);
            addedConnections += 1;
          }
        }
      };

      for (const inc of incomingChildren || []) {
        appendUnique(inc);
      }

      return { children: result, addedConnections, addedFolders };
    };

    if (!importResult) {
      toast.current?.show({ severity: 'warn', summary: i18n.t('common.appToasts.noData'), detail: i18n.t('common.appToasts.noConnectionsImport'), life: 3000 });
      return;
    }

    // Estructura con carpetas
    if (importResult.structure && Array.isArray(importResult.structure.nodes) && importResult.structure.nodes.length > 0) {
      const toAdd = (importResult.structure.nodes || []).map((n, idx) => ({
        ...n,
        key: n.key || `folder_${Date.now()}_${idx}_${Math.floor(Math.random() * 1e6)}`,
        uid: n.uid || `folder_${Date.now()}_${idx}_${Math.floor(Math.random() * 1e6)}`
      }));

      const createContainerFolder = !!importResult.createContainerFolder;
      const containerLabel = importResult.containerFolderName || `mRemoteNG imported - ${new Date().toLocaleDateString()}`;
      const overwrite = !!importResult.overwrite;
      const nodesCopy = deepCopyLocal(nodes || []);
      let addedConnections = 0;
      let addedFolders = 0;

      if (createContainerFolder) {
        if (overwrite) {
          const idx = nodesCopy.findIndex(n => isFolder(n) && normalizeLabel(n.label) === normalizeLabel(containerLabel));
          if (idx !== -1) {
            const container = nodesCopy[idx];
            const mergeResult = mergeChildren(container.children || [], toAdd);
            container.children = mergeResult.children;
            addedConnections += mergeResult.addedConnections;
            addedFolders += mergeResult.addedFolders;
          } else {
            const containerKey = `import_container_${Date.now()}`;
            const mergeResult = mergeChildren([], toAdd);
            nodesCopy.push({
              key: containerKey,
              uid: containerKey,
              label: containerLabel,
              droppable: true,
              children: mergeResult.children,
              createdAt: new Date().toISOString(),
              isUserCreated: true,
              imported: true,
              importedFrom: 'mRemoteNG'
            });
            addedConnections += mergeResult.addedConnections;
            addedFolders += mergeResult.addedFolders;
          }
        } else {
          const containerKey = `import_container_${Date.now()}`;
          nodesCopy.push({
            key: containerKey,
            uid: containerKey,
            label: containerLabel,
            droppable: true,
            children: toAdd,
            createdAt: new Date().toISOString(),
            isUserCreated: true,
            imported: true,
            importedFrom: 'mRemoteNG'
          });
          const countInside = (arr) => {
            let folders = 0, conns = 0;
            for (const it of arr || []) {
              if (isFolder(it)) { folders += 1; const r = countInside(it.children); folders += r.folders; conns += r.conns; }
              else if (isConnection(it)) conns += 1;
            }
            return { folders, conns };
          };
          const r = countInside(toAdd);
          addedConnections += r.conns;
          addedFolders += r.folders;
        }
      } else {
        if (overwrite) {
          const mergeResult = mergeChildren(nodesCopy, toAdd);
          nodesCopy.length = 0;
          nodesCopy.push(...mergeResult.children);
          addedConnections += mergeResult.addedConnections;
          addedFolders += mergeResult.addedFolders;
        } else {
          nodesCopy.push(...toAdd);
          const countInside = (arr) => {
            let folders = 0, conns = 0;
            for (const it of arr || []) {
              if (isFolder(it)) { folders += 1; const r = countInside(it.children); folders += r.folders; conns += r.conns; }
              else if (isConnection(it)) conns += 1;
            }
            return { folders, conns };
          };
          const r = countInside(toAdd);
          addedConnections += r.conns;
          addedFolders += r.folders;
        }
      }

      setNodes(nodesCopy);

      // Registrar/actualizar fuente vinculada con id estable
      if (importResult.linkFile && (importResult.linkedFilePath || importResult.linkedFileName)) {
        const sources = JSON.parse(localStorage.getItem('IMPORT_SOURCES') || '[]');
        const stableId = importResult.linkedFilePath || importResult.linkedFileName;

        // Usar hash del sistema de archivos para alinear con el poller y evitar banners falsos
        let osHash = importResult.linkedFileHash || null;
        try {
          const h = await window.electron?.import?.getFileHash?.(importResult.linkedFilePath);
          if (h?.ok && h?.hash) osHash = h.hash;
        } catch { }

        const newSource = {
          id: stableId,
          fileName: importResult.linkedFileName || null,
          filePath: importResult.linkedFilePath || null,
          fileHash: osHash,
          lastNotifiedHash: osHash,
          lastCheckedAt: Date.now(),
          intervalMs: Number(importResult.pollInterval) || 30000,
          options: {
            // Básicas (compatibilidad con UI existente)
            overwrite: !!importResult.overwrite,
            createContainerFolder: !!importResult.createContainerFolder,
            containerFolderName: importResult.containerFolderName || importResult.linkedContainerFolderName || null,
            // Específicas de modo vinculado (usadas por el banner)
            linkedOverwrite: !!importResult.linkedOverwrite,
            linkedCreateContainerFolder: !!importResult.linkedCreateContainerFolder,
            linkedContainerFolderName: importResult.linkedContainerFolderName || importResult.containerFolderName || null
          }
        };
        // Reemplazar cualquier entrada que coincida por id, ruta o nombre
        const filtered = sources.filter(s => !(
          (stableId && s.id === stableId) ||
          (newSource.filePath && s.filePath === newSource.filePath) ||
          (newSource.fileName && s.fileName === newSource.fileName)
        ));
        filtered.push(newSource);
        localStorage.setItem('IMPORT_SOURCES', JSON.stringify(filtered));
      }

      toast.current?.show({ severity: 'success', summary: i18n.t('common.appToasts.importSuccess'), detail: i18n.t('common.appToasts.addedFolders', { connections: addedConnections, folders: addedFolders }), life: 5000 });
      return;
    }

    // Lista plana
    const importedConnections = importResult.connections || importResult;
    if (!Array.isArray(importedConnections) || importedConnections.length === 0) {
      toast.current?.show({ severity: 'warn', summary: i18n.t('common.appToasts.noData'), detail: i18n.t('common.appToasts.noConnectionsImport'), life: 3000 });
      return;
    }

    const createContainerFolder = !!importResult.createContainerFolder;
    const containerLabel = importResult.containerFolderName || `mRemoteNG imported - ${new Date().toLocaleDateString()}`;
    const overwrite = !!importResult.overwrite;
    const nodesCopy = deepCopyLocal(nodes || []);
    let addedConnections = 0;

    if (createContainerFolder) {
      const idx = nodesCopy.findIndex(n => isFolder(n) && normalizeLabel(n.label) === normalizeLabel(containerLabel));
      if (overwrite) {
        const existingChildren = idx !== -1 ? (nodesCopy[idx].children || []) : [];
        const mergeResult = mergeChildren(existingChildren, importedConnections);
        if (idx !== -1) nodesCopy[idx].children = mergeResult.children; else {
          const containerKey = `import_container_${Date.now()}`;
          nodesCopy.push({ key: containerKey, uid: containerKey, label: containerLabel, droppable: true, children: mergeResult.children, createdAt: new Date().toISOString(), isUserCreated: true, imported: true, importedFrom: 'mRemoteNG' });
        }
        addedConnections += mergeResult.addedConnections;
      } else {
        const childrenToAdd = importedConnections;
        if (idx !== -1) nodesCopy[idx].children = (nodesCopy[idx].children || []).concat(childrenToAdd); else {
          const containerKey = `import_container_${Date.now()}`;
          nodesCopy.push({ key: containerKey, uid: containerKey, label: containerLabel, droppable: true, children: childrenToAdd, createdAt: new Date().toISOString(), isUserCreated: true, imported: true, importedFrom: 'mRemoteNG' });
        }
        addedConnections += childrenToAdd.length;
      }
    } else {
      const rootFolderLabel = `Importadas de mRemoteNG (${new Date().toLocaleDateString()})`;
      const idx = nodesCopy.findIndex(n => isFolder(n) && normalizeLabel(n.label) === normalizeLabel(rootFolderLabel));
      if (overwrite) {
        if (idx !== -1) {
          const mergeResult = mergeChildren(nodesCopy[idx].children || [], importedConnections);
          nodesCopy[idx].children = mergeResult.children;
          addedConnections += mergeResult.addedConnections;
        } else {
          const importFolderKey = `imported_folder_${Date.now()}`;
          const mergeResult = mergeChildren([], importedConnections);
          nodesCopy.push({ key: importFolderKey, label: rootFolderLabel, droppable: true, children: mergeResult.children, uid: importFolderKey, createdAt: new Date().toISOString(), isUserCreated: true, imported: true, importedFrom: 'mRemoteNG' });
          addedConnections += mergeResult.addedConnections;
        }
      } else {
        const importFolderKey = `imported_folder_${Date.now()}`;
        nodesCopy.push({ key: importFolderKey, label: rootFolderLabel, droppable: true, children: importedConnections, uid: importFolderKey, createdAt: new Date().toISOString(), isUserCreated: true, imported: true, importedFrom: 'mRemoteNG' });
        addedConnections += importedConnections.length;
      }
    }

    setNodes(nodesCopy);

    // Registrar/actualizar fuente vinculada
    if (importResult.linkFile && (importResult.linkedFilePath || importResult.linkedFileName)) {
      const sources = JSON.parse(localStorage.getItem('IMPORT_SOURCES') || '[]');
      const stableId = importResult.linkedFilePath || importResult.linkedFileName;
      // Alinear SIEMPRE con hash del OS para que el poller no dispare banner al iniciar
      let osHash = importResult.linkedFileHash || null;
      try {
        const h = await window.electron?.import?.getFileHash?.(importResult.linkedFilePath);
        if (h?.ok && h?.hash) osHash = h.hash;
      } catch { }
      const newSource = {
        id: stableId,
        fileName: importResult.linkedFileName || null,
        filePath: importResult.linkedFilePath || null,
        fileHash: osHash,
        lastNotifiedHash: osHash,
        lastCheckedAt: Date.now(),
        intervalMs: Number(importResult.pollInterval) || 30000,
        options: {
          overwrite: !!importResult.overwrite,
          createContainerFolder: !!importResult.createContainerFolder,
          containerFolderName: importResult.containerFolderName || null
        }
      };
      const filtered = sources.filter(s => !(
        (stableId && s.id === stableId) ||
        (newSource.filePath && s.filePath === newSource.filePath) ||
        (newSource.fileName && s.fileName === newSource.fileName)
      ));
      filtered.push(newSource);
      localStorage.setItem('IMPORT_SOURCES', JSON.stringify(filtered));
    }

    toast.current?.show({ severity: 'success', summary: i18n.t('common.appToasts.importSuccess'), detail: i18n.t('common.appToasts.addedCount', { count: addedConnections }), life: 5000 });
  };

  // Función para manejar la importación completa (estructura + conexiones)
  const handleImportComplete = async (importResult) => {
    try {
      if (!importResult) {
        toast.current?.show({
          severity: 'warn',
          summary: i18n.t('common.appToasts.noData'),
          detail: i18n.t('common.appToasts.noConnectionsImport'),
          life: 3000
        });
        return;
      }

      // Soporte específico para importar notas desde Joplin
      if (importResult.metadata?.source === 'Joplin') {
        const targetVaultId = importResult.targetVaultId || getActiveConnectionVaultId() || DEFAULT_VAULT_ID;
        const activeVaultId = getActiveConnectionVaultId() || DEFAULT_VAULT_ID;
        const loaded = isMultiVaultEnabled()
          ? await loadDocumentTreeVisible(secureStorage, masterKey)
          : { nodes: await loadDocumentTree(secureStorage, masterKey), multiRoot: false };
        const currentTree = Array.isArray(loaded.nodes) ? loaded.nodes : [];
        const newNodes = importResult.structure?.nodes || [];
        let targetKey = importResult.targetBaseFolderKey || 'ROOT';
        const createContainer = importResult.createContainerFolder === true && !!importResult.containerFolderName;
        const containerLabel = importResult.containerFolderName || i18n.t('common.appToasts.joplinImported');
        const overwrite = importResult.overwrite === true;

        const containerize = (children) => ({
          key: `import_doc_container_${Date.now()}`,
          label: containerLabel,
          type: 'document-folder',
          droppable: true,
          children: children,
          data: {
            type: 'document-folder',
            createdAt: Date.now()
          }
        });

        const finalNodes = createContainer ? [containerize(newNodes)] : newNodes;
        const hasRoots = currentTree.some(isVaultRoot);
        const useOffVaultSave =
          isMultiVaultEnabled() &&
          ((!hasRoots && String(targetVaultId) !== String(activeVaultId)) ||
            (hasRoots && !currentTree.some((n) => isVaultRoot(n) && (n.data?.vaultId || n.vaultId) === targetVaultId)));

        const mergeDocs = (existing, incoming) =>
          overwrite ? [...incoming] : [...(existing || []), ...incoming];

        if (useOffVaultSave) {
          let baseNodes = [];
          if (targetVaultId === DEFAULT_VAULT_ID) {
            baseNodes = await loadDocumentTree(secureStorage, masterKey);
          } else {
            const vaultTree = await loadVaultDomainTree('documents', targetVaultId, masterKey, secureStorage);
            if (vaultTree.locked) {
              throw new Error(i18n.t('common.appToasts.docsVaultLocked'));
            }
            baseNodes = vaultTree.nodes || [];
          }
          const merged = insertNodesIntoVaultTree(baseNodes, finalNodes, {
            targetVaultId,
            targetFolderKey: 'ROOT',
            overwrite,
            mergeFn: mergeDocs
          });
          await saveActiveVaultDomainTree(
            'documents',
            merged.tree,
            targetVaultId,
            masterKey,
            secureStorage
          );
        } else {
          const inserted = insertNodesIntoVaultTree(currentTree, finalNodes, {
            targetVaultId,
            targetFolderKey: targetKey,
            overwrite,
            mergeFn: (existing, incoming) =>
              overwrite
                ? [...incoming, ...(existing || []).filter((n) =>
                    !incoming.some((i) => (i.label || '') === (n.label || ''))
                  )]
                : [...(existing || []), ...incoming]
          });
          if (!inserted.inserted) {
            throw new Error(i18n.t('common.appToasts.notesInsertFailed'));
          }
          await saveDocumentTree(inserted.tree, secureStorage, masterKey);
        }

        // Expandir las carpetas recién importadas y la carpeta destino automáticamente
        try {
          const keysToExpand = [];
          if (targetKey !== 'ROOT') {
            keysToExpand.push(targetKey);
          }
          const collectFolderKeys = (nodesList) => {
            for (const n of nodesList) {
              if (n.type === 'document-folder') {
                keysToExpand.push(n.key);
                if (n.children) collectFolderKeys(n.children);
              }
            }
          };
          collectFolderKeys(finalNodes);

          let savedExp = {};
          try {
            const stored = localStorage.getItem('documents_expanded_keys');
            if (stored) savedExp = JSON.parse(stored);
          } catch (e) {}

          for (const k of keysToExpand) {
            savedExp[k] = true;
          }
          localStorage.setItem('documents_expanded_keys', JSON.stringify(savedExp));
        } catch (e) {
          console.error('Error expanding imported folder keys:', e);
        }

        window.dispatchEvent(new CustomEvent('documents-storage-updated'));

        return {
          success: true,
          stats: {
            notes: importResult.structure?.noteCount || 0,
            folders: importResult.structure?.folderCount || 0
          }
        };
      }

      // Helper para eliminar duplicados cuando overwrite=true
      const normalizeLabel = (v) => {
        const s = (v || '').toString();
        return s
          .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
      };

      const removeConflictsAndAdd = (existingNodes, incomingNodes) => {
        if (!Array.isArray(existingNodes) || !Array.isArray(incomingNodes)) {
          return [...(existingNodes || []), ...(incomingNodes || [])];
        }

        // Crear un Set con los nombres normalizados de los nodos entrantes
        const incomingLabels = new Set();
        incomingNodes.forEach(node => {
          if (node && node.label) {
            incomingLabels.add(normalizeLabel(node.label));
          }
        });

        // Filtrar los nodos existentes, eliminando los que tienen conflicto
        const filteredExisting = existingNodes.filter(node => {
          if (!node || !node.label) return true;
          return !incomingLabels.has(normalizeLabel(node.label));
        });

        // Retornar existentes filtrados + nuevos (los nuevos tienen prioridad)
        return [...filteredExisting, ...incomingNodes];
      };

      // Carpeta destino: raíz por defecto o una seleccionada en el diálogo
      const ROOT_VALUE = 'ROOT';
      const baseTargetKey = importResult?.linkFile
        ? (importResult?.linkedTargetFolderKey || ROOT_VALUE)
        : (importResult?.targetBaseFolderKey || ROOT_VALUE);
      const targetVaultId =
        importResult?.targetVaultId || getActiveConnectionVaultId() || DEFAULT_VAULT_ID;
      const activeVaultId = getActiveConnectionVaultId() || DEFAULT_VAULT_ID;

      // Opciones específicas según el modo (manual vs vinculado)
      const isLinkedMode = !!importResult?.linkFile;
      const finalCreateContainerFolder = isLinkedMode
        ? (importResult?.linkedCreateContainerFolder === true)
        : (importResult?.createContainerFolder === true);
      // Respetar exactamente el nombre del modo vinculado si viene informado; no aplicar fallback
      const finalContainerLabel = isLinkedMode
        ? (importResult?.linkedContainerFolderName ?? importResult?.containerFolderName ?? '')
        : (importResult?.containerFolderName ?? '');
      const finalOverwrite = isLinkedMode
        ? (importResult?.linkedOverwrite === true)
        : (importResult?.overwrite === true);

      const containerize = (children) => ({
        key: `import_container_${Date.now()}`,
        uid: `import_container_${Date.now()}_${Math.floor(Math.random() * 1e6)}`,
        label: finalContainerLabel,
        droppable: true,
        children: children,
        createdAt: new Date().toISOString(),
        isUserCreated: true,
        imported: true,
        importedFrom: importResult?.metadata?.source || 'mRemoteNG',
        data: importResult?.metadata?.source === 'Wallix' ? {
            wallixUrl: importResult.metadata.wallixUrl,
            wallixUsername: importResult.metadata.wallixUsername,
            wallixRdpClientType: importResult.metadata.wallixRdpClientType || 'web-rdp'
        } : {}
      });

      const prepareNodesForInsert = (nodesToInsert) => {
        if (importResult?.metadata?.source === 'Wallix') {
          return [{
            key: `import_container_${Date.now()}`,
            uid: `import_container_${Date.now()}_${Math.floor(Math.random() * 1e6)}`,
            label: finalContainerLabel || `Wallix - ${new Date().toLocaleDateString()}`,
            droppable: true,
            children: nodesToInsert,
            createdAt: new Date().toISOString(),
            isUserCreated: true,
            imported: true,
            importedFrom: 'Wallix',
            data: {
              wallixUrl: importResult.metadata.wallixUrl,
              wallixUsername: importResult.metadata.wallixUsername,
              wallixRdpClientType: importResult.metadata.wallixRdpClientType || 'web-rdp'
            }
          }];
        }
        if (finalCreateContainerFolder) {
          return [containerize(nodesToInsert)];
        }
        return nodesToInsert;
      };

      const loadFlatConnectionVaultNodes = async (vaultId) => {
        if (vaultId === DEFAULT_VAULT_ID) {
          if (masterKey && secureStorage) {
            try {
              const encryptedData = localStorage.getItem('connections_encrypted');
              if (encryptedData) {
                const decrypted = await secureStorage.decryptData(JSON.parse(encryptedData), masterKey);
                return stripVaultRootNodes(Array.isArray(decrypted) ? decrypted : []);
              }
            } catch (e) {
              console.warn('[Import] No se pudo leer vault principal:', e?.message || e);
            }
          }
          return stripVaultRootNodes(Array.isArray(nodes) ? nodes : []);
        }
        const loaded = await loadVaultConnectionTree(vaultId, masterKey, secureStorage);
        if (loaded.locked) {
          throw new Error(i18n.t('common.appToasts.vaultLocked'));
        }
        return loaded.nodes || [];
      };

      const insertIntoTarget = async (nodesToInsert) => {
        const prepared = prepareNodesForInsert(nodesToInsert);
        const prevList = Array.isArray(nodes) ? nodes : [];
        const hasRoots = prevList.some(isVaultRoot);
        const vaultRootMissing =
          hasRoots &&
          !prevList.some(
            (n) => isVaultRoot(n) && String(n.data?.vaultId || n.vaultId) === String(targetVaultId)
          );
        const needsOffVault =
          isMultiVaultEnabled() &&
          ((!hasRoots && String(targetVaultId) !== String(activeVaultId)) || vaultRootMissing);

        if (needsOffVault) {
          const baseNodes = await loadFlatConnectionVaultNodes(targetVaultId);
          const merged = insertNodesIntoVaultTree(baseNodes, prepared, {
            targetVaultId,
            targetFolderKey: 'ROOT',
            overwrite: finalOverwrite,
            mergeFn: removeConflictsAndAdd
          });
          const saved = await saveActiveVaultConnectionTree(
            merged.tree,
            targetVaultId,
            masterKey,
            secureStorage,
            { allowShrink: true }
          );
          if (!saved.ok) {
            throw new Error(saved.reason || i18n.t('common.appToasts.vaultSaveFailed'));
          }
          return;
        }

        const inserted = insertNodesIntoVaultTree(prevList, prepared, {
          targetVaultId,
          targetFolderKey: baseTargetKey,
          overwrite: finalOverwrite,
          mergeFn: removeConflictsAndAdd
        });
        if (!inserted.inserted) {
          const baseNodes = await loadFlatConnectionVaultNodes(targetVaultId);
          const merged = insertNodesIntoVaultTree(baseNodes, prepared, {
            targetVaultId,
            targetFolderKey: 'ROOT',
            overwrite: finalOverwrite,
            mergeFn: removeConflictsAndAdd
          });
          const saved = await saveActiveVaultConnectionTree(
            merged.tree,
            targetVaultId,
            masterKey,
            secureStorage,
            { allowShrink: true }
          );
          if (!saved.ok) {
            throw new Error(saved.reason || i18n.t('common.appToasts.vaultSaveFailed'));
          }
          return;
        }
        setNodes(inserted.tree);
      };

      let addedFolders = 0;
      let addedConnections = 0;

      // Si tenemos estructura con carpetas
      if (importResult.structure && Array.isArray(importResult.structure.nodes) && importResult.structure.nodes.length > 0) {
        console.log('📁 Importando estructura con carpetas:', importResult.structure.folderCount, 'folders');
        const toAdd = (importResult.structure.nodes || []).map((n, idx) => ({
          ...n,
          key: n.key || `folder_${Date.now()}_${idx}_${Math.floor(Math.random() * 1e6)}`,
          uid: n.uid || `folder_${Date.now()}_${idx}_${Math.floor(Math.random() * 1e6)}`
        }));

        await insertIntoTarget(toAdd);

        addedFolders = importResult.structure.folderCount || 0;
        addedConnections = importResult.structure.connectionCount || 0;
        toast.current?.show({
          severity: 'success',
          summary: i18n.t('common.appToasts.importSuccess'),
          detail: i18n.t('common.appToasts.importedFolders', { connections: addedConnections, folders: addedFolders }),
          life: 5000
        });
        return;
      }

      // Lista plana
      const importedConnections = importResult.connections || importResult;
      if (!Array.isArray(importedConnections) || importedConnections.length === 0) {
        toast.current?.show({
          severity: 'warn',
          summary: i18n.t('common.appToasts.noData'),
          detail: i18n.t('common.appToasts.noConnectionsImport'),
          life: 3000
        });
        return;
      }

      await insertIntoTarget(importedConnections);
      toast.current?.show({
        severity: 'success',
        summary: i18n.t('common.appToasts.importSuccess'),
        detail: i18n.t('common.appToasts.importedCount', { count: importedConnections.length }),
        life: 5000
      });

      console.log('✅ handleImportComplete COMPLETADO EXITOSAMENTE');

    } catch (error) {
      console.error('❌ Error al procesar importación:', error);
      console.error('❌ Stack trace:', error.stack);
      console.error('❌ Error details:', {
        name: error.name,
        message: error.message,
        stack: error.stack
      });
      toast.current?.show({
        severity: 'error',
        summary: i18n.t('common.appToasts.importError'),
        detail: i18n.t('common.appToasts.importSidebarError'),
        life: 5000
      });
    }
  };


  // --- REFREZCO INTELIGENTE WALLIX ---
  const handleRefreshWallixComplete = (result, containerNodeKey, options = {}) => {
    if (!result || !result.structure || !result.structure.flatConnections) return;
    const { removeDeleted = true } = options;
    
    setNodes(prev => {
        const nodesCopy = JSON.parse(JSON.stringify(prev || []));
        const newConnections = result.structure.flatConnections;
        const existingWallixKeys = new Set();
        
        const normalizeStr = (str) => (str || '').toLowerCase().trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
        
        // Tras editar, el proxy suele vivir en bastionUser; user/username pueden ser el target corto
        const getWallixProxyKey = (nodeData) => {
            if (!nodeData) return null;
            const proxyStr = nodeData.bastionUser || nodeData.user || nodeData.username || '';
            return proxyStr ? normalizeStr(proxyStr) : null;
        };
        
        const traverseAndCollect = (nodeList) => {
            nodeList.forEach(n => {
                const proxyStr = (n.data?.bastionUser || n.data?.user || n.data?.username || '');
                const isWallixFormat = proxyStr.includes('@') && proxyStr.includes(':');
                if (!n.droppable && (n.importedFrom === 'Wallix' || isWallixFormat)) {
                    const key = getWallixProxyKey(n.data);
                    if (key) existingWallixKeys.add(key);
                }
                if (n.children) traverseAndCollect(n.children);
            });
        };
        traverseAndCollect(nodesCopy);
        
        console.log(`[Wallix Sync] Encontradas ${existingWallixKeys.size} conexiones existentes en el árbol.`);
        if (existingWallixKeys.size < 20) {
            console.log('[Wallix Sync] Muestra de llaves existentes:', Array.from(existingWallixKeys));
        }
        
        const containerNode = findNodeByKey(nodesCopy, containerNodeKey);
        if (!containerNode) {
            toast.current?.show({ severity: 'error', summary: 'Error', detail: i18n.t('common.appToasts.wallixRootMissing'), life: 3000 });
            return prev;
        }

        if (!containerNode.data) containerNode.data = {};
        if (result.metadata?.wallixUrl) containerNode.data.wallixUrl = result.metadata.wallixUrl;
        if (result.metadata?.wallixUsername) containerNode.data.wallixUsername = result.metadata.wallixUsername;
        if (result.metadata?.wallixRdpClientType) {
          containerNode.data.wallixRdpClientType = result.metadata.wallixRdpClientType;
        }
        
        if (!containerNode.children) containerNode.children = [];
        let inserted = 0;
        let updated = 0;
        const incomingKeys = new Set();
        
        newConnections.forEach(incomingNode => {
           const incomingKey = getWallixProxyKey(incomingNode.data);
           if (!incomingKey) return; // sin proxy key, saltar
           incomingKeys.add(incomingKey);

           if (existingWallixKeys.has(incomingKey)) {
               const updateLabel = (list) => {
                   for (let i = 0; i < list.length; i++) {
                       let n = list[i];
                       const existingKey = getWallixProxyKey(n.data);
                       const proxyStr = (n.data?.bastionUser || n.data?.user || n.data?.username || '');
                       const isWallixFormat = proxyStr.includes('@') && proxyStr.includes(':');
                       if (!n.droppable && (n.importedFrom === 'Wallix' || isWallixFormat) && existingKey === incomingKey) {
                           n.label = incomingNode.label;
                           if (n.data && incomingNode.data) {
                               n.data.name = incomingNode.data.name;
                               n.data = mergeWallixBastionFromIncoming(n.data, incomingNode.data);
                               if (!n.importedFrom) n.importedFrom = 'Wallix';
                           }
                           updated++;
                       }
                       if (n.children) updateLabel(n.children);
                   }
               };
               updateLabel(nodesCopy);
               return;
           }
           
           // verdaderamente nuevo
           console.log(`[Wallix Sync] NUEVO: ${incomingKey}`);
           
           let targetGroupName = i18n.t('common.appToasts.wallixNewFolder');
           const originalGroup = result.structure.nodes.find(g => 
               g.children && g.children.some(child => child.data.host === incomingNode.data.host && child.data.user === incomingNode.data.user)
           );
           
           if (originalGroup) {
               targetGroupName = originalGroup.label;
           }

           let subFolder = containerNode.children.find(c => c.droppable && c.label === targetGroupName);
           
           if (!subFolder) {
               subFolder = {
                   key: `wallix_sub_${Date.now()}_${Math.random()}`,
                   uid: `wallix_sub_${Date.now()}_${Math.random()}`,
                   label: targetGroupName,
                   droppable: true,
                   createdAt: new Date().toISOString(),
                   isUserCreated: true,
                   imported: true,
                   importedFrom: 'Wallix',
                   children: []
               };
               containerNode.children.push(subFolder);
           }
           
           if (!subFolder.children) subFolder.children = [];
           subFolder.children.push(incomingNode);
           inserted++;
        });

        let removed = 0;
        if (removeDeleted && incomingKeys.size > 0 && containerNode.children) {
            const pruneDeleted = (list) => {
                return list.filter(n => {
                    if (n.droppable) {
                        if (n.children) {
                            n.children = pruneDeleted(n.children);
                        }
                        if (n.importedFrom === 'Wallix' && (!n.children || n.children.length === 0)) {
                            return false;
                        }
                        return true;
                    }
                    const proxyStr = (n.data?.bastionUser || n.data?.user || n.data?.username || '');
                    const isWallixFormat = proxyStr.includes('@') && proxyStr.includes(':');
                    if (n.importedFrom === 'Wallix' || isWallixFormat) {
                        const key = getWallixProxyKey(n.data);
                        if (key && !incomingKeys.has(key)) {
                            removed++;
                            return false;
                        }
                    }
                    return true;
                });
            };
            containerNode.children = pruneDeleted(containerNode.children);
        }

        const detailParts = [i18n.t('common.appToasts.wallixUpdated', { count: updated }), i18n.t('common.appToasts.wallixInserted', { count: inserted })];
        if (removed > 0) {
            detailParts.push(i18n.t('common.appToasts.wallixRemoved', { count: removed }));
        }

        toast.current?.show({ 
             severity: 'success', 
             summary: i18n.t('common.appToasts.wallixRefresh'), 
             detail: i18n.t('common.appToasts.wallixDone', { parts: detailParts.join(', ') }), 
             life: 6000 
         });
         return nodesCopy;
     });
   };

  // Ref al árbol del vault (también usado por useConnectionManagement más abajo)
  const connectionTreeRef = useRef([]);

  // Usar el hook de gestión de pestañas
  const {
    sshTabs, setSshTabs, rdpTabs, setRdpTabs, guacamoleTabs, setGuacamoleTabs,
    fileExplorerTabs, setFileExplorerTabs, homeTabs, setHomeTabs,
    lastOpenedTabKey, setLastOpenedTabKey, onCreateActivateTabKey, setOnCreateActivateTabKey,
    activatingNowRef, openTabOrder, setOpenTabOrder, activeTabIndex, setActiveTabIndex,
    pendingExplorerSession, setPendingExplorerSession, tabGroups, setTabGroups,
    activeGroupId, setActiveGroupId, groupActiveIndices, setGroupActiveIndices,
    showCreateGroupDialog, setShowCreateGroupDialog, newGroupName, setNewGroupName,
    selectedGroupColor, setSelectedGroupColor, tabContextMenu, setTabContextMenu,
    tabDistros, setTabDistros,
    GROUP_COLORS, getNextGroupColor, getAllTabs, getTabsInGroup, getFilteredTabs,
    handleLoadGroupFromFavorites: handleLoadGroupFromFavoritesRaw,
    createNewGroup, deleteGroup, moveTabToGroup, groupTabsBySection, cleanupTabDistro,
    handleTabContextMenu, handleTabClose, handleToggleBroadcast, handleToggleBroadcastTarget,
    releaseTabByKey, patchTabByKey, adoptTab
  } = useTabManagement(toast, {
    cleanupTabDistro,
    setSshConnectionStatus,
    terminalRefs,
    GROUP_KEYS
  });

  // Home llama onLoadGroup sin nodes; inyectar el árbol del vault
  const handleLoadGroupFromFavorites = useCallback(
    (groupConnection, nodesArg) => handleLoadGroupFromFavoritesRaw(
      groupConnection,
      (Array.isArray(nodesArg) && nodesArg.length > 0) ? nodesArg : connectionTreeRef.current
    ),
    [handleLoadGroupFromFavoritesRaw]
  );

  const filteredTabs = useMemo(() => {
    return getFilteredTabs();
  }, [getFilteredTabs]);

  useEffect(() => {
    const tabs = getAllTabs().filter((tab) => tab && tab.type !== 'home');
    const active = filteredTabs[activeTabIndex];
    publishHomeSessions({
      tabs,
      activeKey: active?.key || lastOpenedTabKey || null
    });
  }, [getAllTabs, filteredTabs, activeTabIndex, lastOpenedTabKey]);

  useEffect(() => {
    const activate = (event) => {
      const key = event.detail?.key;
      if (!key) return;
      if (activeGroupId !== null) {
        setActiveGroupId(null);
      }
      const tabs = getTabsInGroup(null);
      const idx = tabs.findIndex((t) => t.key === key);
      if (idx !== -1) {
        setActiveTabIndex(idx);
      }
    };
    const closeTab = (event) => {
      const key = event.detail?.key;
      if (key) handleTabClose?.(key);
    };
    window.addEventListener('home-activate-tab', activate);
    window.addEventListener('home-close-tab', closeTab);
    return () => {
      window.removeEventListener('home-activate-tab', activate);
      window.removeEventListener('home-close-tab', closeTab);
    };
  }, [activeGroupId, getTabsInGroup, handleTabClose, setActiveGroupId, setActiveTabIndex]);

  // Usar el hook de gestión de conexiones
  const {
    onOpenSSHConnection,
    onOpenRdpConnection,
    onOpenVncConnection,
    onOpenFileConnection,
    onOpenSSHTunnel,
    openFileExplorer
  } = useConnectionManagement({
    activeGroupId, setActiveGroupId, activeTabIndex, setActiveTabIndex,
    setGroupActiveIndices, setLastOpenedTabKey, setOnCreateActivateTabKey,
    setOpenTabOrder, filteredTabs, sshTabs, setSshTabs, rdpTabs, setRdpTabs, toast,
    getConnectionTree: () => connectionTreeRef.current
  });

  // Usar el hook de gestión de temas
  const {
    fontFamily, setFontFamily, fontSize, setFontSize,
    localFontFamily, setLocalFontFamily, localFontSize, setLocalFontSize,
    availableFonts, terminalTheme, setTerminalTheme, statusBarTheme, setStatusBarTheme,
    localPowerShellTheme, setLocalPowerShellTheme, localLinuxTerminalTheme, setLocalLinuxTerminalTheme,
    localDockerTerminalTheme, setLocalDockerTerminalTheme,
    dockerFontFamily, setDockerFontFamily,
    dockerFontSize, setDockerFontSize,
    uiTheme, setUiTheme, availableThemes, iconTheme, setIconTheme,
    iconThemeSidebar, setIconThemeSidebar, iconSize, setIconSize,
    folderIconSize, setFolderIconSize, connectionIconSize, setConnectionIconSize,
    explorerFont, setExplorerFont,
    explorerFontSize, setExplorerFontSize, explorerColorTheme, setExplorerColorTheme,
    uiFont, setUiFont,
    uiFontSize, setUiFontSize,
    sidebarFont, setSidebarFont, sidebarFontSize, setSidebarFontSize, sidebarFontColor, setSidebarFontColor,
    treeTheme, setTreeTheme,
    sessionActionIconTheme, setSessionActionIconTheme,
    iconThemeSidebarColorMode, setIconThemeSidebarColorMode,
    iconThemeSidebarColor, setIconThemeSidebarColor,
    iconThemeColorMode, setIconThemeColorMode,
    iconThemeColor, setIconThemeColor,
    sessionActionIconColorMode, setSessionActionIconColorMode,
    sessionActionIconColor, setSessionActionIconColor,

    // Utility
    reloadThemes
  } = useThemeManagement();


  // Listen for Docker settings changes
  useEffect(() => {
    const handleStorageChange = (e) => {
      if (e.key === 'localDockerTerminalTheme') {
        setLocalDockerTerminalTheme(e.newValue || 'Default Dark');
      } else if (e.key === 'nodeterm_docker_font_family') {
        const newValue = e.newValue || localStorage.getItem('nodeterm_docker_font_family') || localFontFamily || 'Consolas';
        setDockerFontFamily(newValue);
      } else if (e.key === 'nodeterm_docker_font_size') {
        const saved = e.newValue || localStorage.getItem('nodeterm_docker_font_size');
        const newValue = saved ? parseInt(saved, 10) : (localFontSize || 14);
        setDockerFontSize(newValue);
      }
    };
    window.addEventListener('storage', handleStorageChange);
    // Also listen for custom events (for same-window updates)
    const handleCustomStorageChange = (e) => {
      if (e.detail?.key === 'localDockerTerminalTheme') {
        setLocalDockerTerminalTheme(e.detail.value || 'Default Dark');
      } else if (e.detail?.key === 'nodeterm_docker_font_family') {
        const newValue = e.detail.value || localStorage.getItem('nodeterm_docker_font_family') || localFontFamily || 'Consolas';
        setDockerFontFamily(newValue);
      } else if (e.detail?.key === 'nodeterm_docker_font_size') {
        const saved = e.detail.value || localStorage.getItem('nodeterm_docker_font_size');
        const newValue = saved ? parseInt(saved, 10) : (localFontSize || 14);
        setDockerFontSize(newValue);
      }
    };
    window.addEventListener('localStorageChange', handleCustomStorageChange);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('localStorageChange', handleCustomStorageChange);
    };
  }, [localFontFamily, localFontSize]);

  // Split management hook - debe estar antes de useDragAndDrop
  const {
    openInSplit,
    openLocalInSplit,
    handleCloseSplitPanel
  } = useSplitManagement({
    activeGroupId,
    setActiveGroupId,
    activeTabIndex,
    setActiveTabIndex,
    setGroupActiveIndices,
    sshTabs,
    setSshTabs,
    homeTabs,
    fileExplorerTabs,
    toast,
    disconnectSSHSession,
    getFilteredTabs
  });

  // Usar el hook de drag & drop
  const {
    draggedTabIndex, dragOverTabIndex, dragStartTimer,
    handleTabDragStart, handleTabDragOver, handleTabDragLeave,
    handleTabDrop, handleTabDragEnd,
    draggedSSHNodeRef // Ref para almacenar nodo SSH arrastrado desde sidebar
  } = useDragAndDrop({
    getFilteredTabs,
    openTabOrder,
    setOpenTabOrder,
    setActiveTabIndex,
    openInSplit // Pasar función para crear splits desde drag & drop
  });

  // Exponer el ref globalmente para que Sidebar pueda usarlo
  useEffect(() => {
    if (draggedSSHNodeRef) {
      window.draggedSSHNodeRef = draggedSSHNodeRef;
    }
    return () => {
      if (window.draggedSSHNodeRef === draggedSSHNodeRef) {
        delete window.draggedSSHNodeRef;
      }
    };
  }, [draggedSSHNodeRef]);

  // Context menus antes de session wrappers (hideTerminalContextMenu real)
  const {
    terminalContextMenu, setTerminalContextMenu,
    showOverflowMenu, setShowOverflowMenu,
    overflowMenuPosition, setOverflowMenuPosition,
    treeContextMenu, setTreeContextMenu,
    treeContextMenuRef,
    showTerminalContextMenu, hideTerminalContextMenu,
    showOverflowMenuAt, hideOverflowMenu,
    onNodeContextMenu: onNodeContextMenuHook,
    onTreeAreaContextMenu: onTreeAreaContextMenuHook,
    hideContextMenu
  } = useContextMenuManagement();

  // Items para el menú de desbordamiento de pestañas
  const overflowMenuItems = useMemo(() => [], []);

  // Usar el hook de gestión de sesiones
  const {
    terminalRefs, activeListenersRef, sessionManager,
    sshConnectionStatus, setSshConnectionStatus,
    handleCopyFromTerminal: copyFromTerminal, handlePasteToTerminal: pasteToTerminal, handleSelectAllTerminal: selectAllTerminal, handleClearTerminal: clearTerminal,
    handleCopyFromTerminalWrapper, handlePasteToTerminalWrapper, handleSelectAllTerminalWrapper, handleClearTerminalWrapper,
    handleUnblockFormsWrapper,
    cleanupTerminalRef, disconnectSSHSession, disconnectSplitSession, disconnectRDPSession,
    resizeTerminals, reloadSessionsFromStorage
  } = useSessionManagement(toast, {
    sshTabs,
    setTabDistros,
    resizeTimeoutRef,
    hideTerminalContextMenu
  });

  const [focusedSshTabId, setFocusedSshTabId] = useState(null);
  const [readySshTabIds, setReadySshTabIds] = useState(() => new Set());

  useEffect(() => {
    const onFocus = (event) => {
      const tabId = event?.detail?.tabId;
      if (tabId != null) setFocusedSshTabId(tabId);
    };
    window.addEventListener('ssh-terminal-focus', onFocus);
    return () => window.removeEventListener('ssh-terminal-focus', onFocus);
  }, []);

  useEffect(() => {
    const ipc = window.electron?.ipcRenderer;
    if (!ipc?.on) return undefined;
    const remember = (tabId, ready) => {
      if (tabId == null) return;
      setReadySshTabIds((prev) => {
        const key = String(tabId);
        const has = prev.has(key);
        if (ready && has) return prev;
        if (!ready && !has) return prev;
        const next = new Set(prev);
        if (ready) next.add(key);
        else next.delete(key);
        return next;
      });
    };
    const onReady = (data) => remember(data?.tabId, true);
    const onDown = (data) => remember(data?.tabId, false);
    const offReady = ipc.on('ssh-connection-ready', onReady);
    const offDown = ipc.on('ssh-connection-disconnected', onDown);
    return () => {
      if (typeof offReady === 'function') offReady();
      if (typeof offDown === 'function') offDown();
    };
  }, []);


  // Recording management hook
  const {
    recordingTabs,
    startRecording,
    stopRecording,
    isRecording,
    getRecordingInfo,
    pauseRecording,
    resumeRecording,
    cleanupRecording
  } = useRecordingManagement(toast);

  // Recording handlers
  const handleStartRecording = useCallback(async (tabKey) => {
    const tab = sshTabs.find(t => t.key === tabKey);
    if (!tab || !tab.sshConfig) {
      console.warn('No se encontró tab SSH para grabar:', tabKey);
      return;
    }

    await startRecording(tabKey, tab);
  }, [sshTabs, startRecording]);

  const handleStopRecording = useCallback(async (tabKey) => {
    await stopRecording(tabKey);
  }, [stopRecording]);

  // Usar el hook de gestión del sidebar
  const {
    nodes, setNodes, reloadNodes, isExternalReloadRef, updateTreeHash,
    selectedNode, setSelectedNode,
    isGeneralTreeMenu, setIsGeneralTreeMenu,
    selectedNodeKey, setSelectedNodeKey,
    sidebarFilter, setSidebarFilter,
    sidebarCallbacksRef,
    parseWallixUser,
    getActiveConnectionIds,
    getOpenSessionNodeKeys,
    findAllConnections,
    getTreeContextMenuItems,
    getGeneralTreeContextMenuItems,
    // Expansion state (moved from useWindowManagement)
    expandedKeys, setExpandedKeys,
    allExpanded, setAllExpanded,
    toggleExpandAll
  } = useSidebarManagement(toast, {
    activeGroupId, setActiveGroupId, activeTabIndex, setActiveTabIndex,
    setGroupActiveIndices, setSshTabs, setLastOpenedTabKey, setOnCreateActivateTabKey,
    setOpenTabOrder, getFilteredTabs, openFileExplorer, openInSplit, onOpenRdpConnection, onOpenVncConnection,
    homeTabs, fileExplorerTabs, sshTabs
  });

  // Mantener el árbol disponible para reconectar desde Home/recientes (credenciales del vault)
  connectionTreeRef.current = nodes || [];

  const [connectionSearchPaletteOpen, setConnectionSearchPaletteOpen] = React.useState(false);
  const connectionSearchPaletteOpenRef = useRef(false);
  const connectionSearchShortcutRef = useRef(getConnectionSearchShortcut());
  const lastConnectionSearchToggleAtRef = useRef(0);
  connectionSearchPaletteOpenRef.current = connectionSearchPaletteOpen;

  const closeConnectionSearchPalette = useCallback(() => {
    setConnectionSearchPaletteOpen(false);
    setSidebarFilter('');
  }, [setSidebarFilter]);

  const toggleConnectionSearchPalette = useCallback(() => {
    const now = Date.now();
    if (now - lastConnectionSearchToggleAtRef.current < 200) {
      return;
    }
    lastConnectionSearchToggleAtRef.current = now;

    setConnectionSearchPaletteOpen((open) => {
      if (open) {
        setSidebarFilter('');
      }
      return !open;
    });
  }, [setSidebarFilter]);

  React.useEffect(() => {
    const syncShortcut = () => {
      const shortcut = getConnectionSearchShortcut();
      connectionSearchShortcutRef.current = shortcut;
      window.electron?.setConnectionSearchShortcut?.(shortcut);
    };

    syncShortcut();
    window.addEventListener('settings-updated', syncShortcut);
    const handleStorage = (event) => {
      if (event.key === STORAGE_KEYS.CONNECTION_SEARCH_SHORTCUT) {
        syncShortcut();
      }
    };
    window.addEventListener('storage', handleStorage);

    return () => {
      window.removeEventListener('settings-updated', syncShortcut);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  React.useEffect(() => {
    const isShortcutCaptureActive = () => (
      document.body.dataset.capturingShortcut === 'true'
      || document.querySelector('[data-capturing-shortcut="true"]')
    );

    const handleKeyDown = (event) => {
      if (isShortcutCaptureActive()) {
        return;
      }

      if (
        matchesShortcut(event, connectionSearchShortcutRef.current)
        || ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && String(event.key).toLowerCase() === 'k')
      ) {
        const paletteOpen = connectionSearchPaletteOpenRef.current;
        if (!paletteOpen && shouldIgnoreShortcutTarget(event.target, event) && String(event.key).toLowerCase() !== 'k') {
          return;
        }

        event.preventDefault();
        event.stopPropagation();
        toggleConnectionSearchPalette();
      }
    };

    const handleShortcutFromMain = () => {
      if (isShortcutCaptureActive()) {
        return;
      }

      const target = document.activeElement;
      const paletteOpen = connectionSearchPaletteOpenRef.current;
      if (!paletteOpen && shouldIgnoreShortcutTarget(target, null)) {
        return;
      }

      toggleConnectionSearchPalette();
    };

    let shortcutFromMainListener;
    shortcutFromMainListener = window.electron?.onConnectionSearchShortcut?.(handleShortcutFromMain);
    window.addEventListener('keydown', handleKeyDown, true);
    const openPalette = () => toggleConnectionSearchPalette();
    window.addEventListener('open-command-palette', openPalette);

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.electron?.offConnectionSearchShortcut?.(shortcutFromMainListener);
      window.removeEventListener('open-command-palette', openPalette);
    };
  }, [toggleConnectionSearchPalette]);



  // Storage key moved to constants

  // Tras crear una pestaña marcada para activación, fijar activeTabIndex al índice real y limpiar la marca
  useEffect(() => {
    if (!onCreateActivateTabKey) return;
    // Asegurar estar en Home
    if (activeGroupId !== null) {
      const currentGroupKey = activeGroupId || GROUP_KEYS.DEFAULT;
      setGroupActiveIndices(prev => ({ ...prev, [currentGroupKey]: activeTabIndex }));
      setActiveGroupId(null);
    }
    const timer = setTimeout(() => {
      try {
        const filtered = getTabsInGroup(null);
        const idx = filtered.findIndex(t => t.key === onCreateActivateTabKey);
        if (idx !== -1) {
          activatingNowRef.current = true;
          setActiveTabIndex(idx);
          setTimeout(() => { activatingNowRef.current = false; }, 400);
        }
      } finally {
        setOnCreateActivateTabKey(null);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [onCreateActivateTabKey, homeTabs, sshTabs, rdpTabs, guacamoleTabs, fileExplorerTabs, activeGroupId, activeTabIndex]);







  // StatusBar settings hook
  const {
    statusBarIconTheme,
    setStatusBarIconTheme,
    statusBarPollingInterval,
    setStatusBarPollingInterval,
    statusBarLayout,
    setStatusBarLayout,
    updateStatusBarFromSync
  } = useStatusBarSettings();

  // Dialog management hook
  const {
    // Estados de diálogos
    showSSHDialog, setShowSSHDialog,
    showRdpDialog, setShowRdpDialog,
    showFolderDialog, setShowFolderDialog,
    showEditSSHDialog, setShowEditSSHDialog,
    showEditFolderDialog, setShowEditFolderDialog,
    showSettingsDialog, setShowSettingsDialog,
    showSyncDialog, setShowSyncDialog,

    showUnifiedConnectionDialog, setShowUnifiedConnectionDialog,
    showFileConnectionDialog, setShowFileConnectionDialog,
    showProtocolSelectionDialog, setShowProtocolSelectionDialog,
    showNetworkToolsDialog, setShowNetworkToolsDialog,
    showSSHTunnelDialog, setShowSSHTunnelDialog,
    // Estados de formularios SSH
    sshName, setSSHName,
    sshHost, setSSHHost,
    sshUser, setSSHUser,
    sshPassword, setSSHPassword,
    sshRemoteFolder, setSSHRemoteFolder,
    sshPort, setSSHPort,
    sshTargetFolder, setSSHTargetFolder,
    sshAutoCopyPassword, setSSHAutoCopyPassword,
    sshX11Forwarding, setSSHX11Forwarding,
    sshAgentForwarding, setSSHAgentForwarding,
    sshAutoRecording, setSSHAutoRecording,
    sshPersistSession, setSSHPersistSession,
    sshTmuxSessionName, setSSHTmuxSessionName,
    sshProxyJumpEnabled, setSSHProxyJumpEnabled,
    sshJumpHost, setSSHJumpHost,
    sshJumpPort, setSSHJumpPort,
    sshJumpUser, setSSHJumpUser,
    sshJumpAuthMethod, setSSHJumpAuthMethod,
    sshJumpPassword, setSSHJumpPassword,
    sshJumpPrivateKey, setSSHJumpPrivateKey,
    sshHostKeyPolicy, setSSHHostKeyPolicy,
    sshDescription, setSSHDescription,
    sshIcon, setSSHIcon,
    sshAuthMethod, setSSHAuthMethod,
    sshPrivateKey, setSSHPrivateKey,
    // Estados de formularios Edit SSH
    editSSHNode, setEditSSHNode,
    editSSHName, setEditSSHName,
    editSSHHost, setEditSSHHost,
    editSSHUser, setEditSSHUser,
    editSSHPassword, setEditSSHPassword,
    editSSHRemoteFolder, setEditSSHRemoteFolder,
    editSSHPort, setEditSSHPort,
    editSSHAutoCopyPassword, setEditSSHAutoCopyPassword,
    editSSHX11Forwarding, setEditSSHX11Forwarding,
    editSSHAgentForwarding, setEditSSHAgentForwarding,
    editSSHAutoRecording, setEditSSHAutoRecording,
    editSSHPersistSession, setEditSSHPersistSession,
    editSSHTmuxSessionName, setEditSSHTmuxSessionName,
    editSSHProxyJumpEnabled, setEditSSHProxyJumpEnabled,
    editSSHJumpHost, setEditSSHJumpHost,
    editSSHJumpPort, setEditSSHJumpPort,
    editSSHJumpUser, setEditSSHJumpUser,
    editSSHJumpAuthMethod, setEditSSHJumpAuthMethod,
    editSSHJumpPassword, setEditSSHJumpPassword,
    editSSHJumpPrivateKey, setEditSSHJumpPrivateKey,
    editSSHHostKeyPolicy, setEditSSHHostKeyPolicy,
    editSSHDescription, setEditSSHDescription,
    editSSHIcon, setEditSSHIcon,
    editSSHAuthMethod, setEditSSHAuthMethod,
    editSSHPrivateKey, setEditSSHPrivateKey,
    // Estados de formularios RDP
    rdpName, setRdpName,
    rdpServer, setRdpServer,
    rdpUsername, setRdpUsername,
    rdpPassword, setRdpPassword,
    rdpPort, setRdpPort,
    rdpClientType, setRdpClientType,
    rdpGuacSecurity, setRdpGuacSecurity,
    rdpTargetFolder, setRdpTargetFolder,
    rdpNodeData, setRdpNodeData,
    editingRdpNode, setEditingRdpNode,
    vncNodeData, setVncNodeData,
    editingVncNode, setEditingVncNode,
    // Estados de formularios Archivos (SFTP/FTP/SCP)
    fileConnectionName, setFileConnectionName,
    fileConnectionHost, setFileConnectionHost,
    fileConnectionUser, setFileConnectionUser,
    fileConnectionPassword, setFileConnectionPassword,
    fileConnectionPort, setFileConnectionPort,
    fileConnectionProtocol, setFileConnectionProtocol,
    fileConnectionRemoteFolder, setFileConnectionRemoteFolder,
    fileConnectionTargetFolder, setFileConnectionTargetFolder,
    editingFileConnectionNode, setEditingFileConnectionNode,
    // Estados de formularios Folder
    folderName, setFolderName,
    folderColor, setFolderColor,
    folderIcon, setFolderIcon,
    parentNodeKey, setParentNodeKey,
    editFolderNode, setEditFolderNode,
    editFolderName, setEditFolderName,
    editFolderColor, setEditFolderColor,
    editFolderIcon, setEditFolderIcon,
    // Funciones de utilidad
    resetSSHForm, resetRDPForm, resetFolderForm,
    resetEditSSHForm, resetEditFolderForm,
    resetSSHTunnelForm,
    openSSHDialog, openRDPDialog, openFolderDialog, openSSHTunnelDialog,
    closeSSHDialogWithReset, closeRDPDialogWithReset, closeFolderDialogWithReset,
    closeEditSSHDialogWithReset, closeEditFolderDialogWithReset, closeSSHTunnelDialogWithReset,
    editingSSHTunnelNode, setEditingSSHTunnelNode
  } = useDialogManagement();

  const anyDialogsManagerOpen = !!(
    showSSHDialog ||
    showRdpDialog ||
    showFolderDialog ||
    showEditSSHDialog ||
    showEditFolderDialog ||
    showSettingsDialog ||
    showSyncDialog ||
    showCreateGroupDialog ||
    showUnifiedConnectionDialog ||
    showFileConnectionDialog ||
    showProtocolSelectionDialog ||
    showNetworkToolsDialog ||
    showSSHTunnelDialog
  );

  useEffect(() => {
    if (anyDialogsManagerOpen) {
      setDialogsManagerArmed(true);
    }
  }, [anyDialogsManagerOpen]);

  // Window management hook
  const {
    // Estados de ventana y sidebar
    sidebarVisible, setSidebarVisible,
    sidebarCollapsed, setSidebarCollapsed,
    // Funciones de resize
    handleResize, handleResizeThrottled
    // Funciones de expansión (moved to useSidebarManagement)
    // toggleExpandAll
  } = useWindowManagement({
    getFilteredTabs,
    activeTabIndex,
    resizeTerminals,
    nodes,
    resizeTimeoutRef // Pasar referencia compartida
  });

  // Tree management hook
  const {
    // Utilidades básicas
    deepCopy, generateNextKey,
    // Funciones de búsqueda
    findNodeByKey, findParentNodeAndIndex, findParentNodeAndIndexByUID, findNodeByProperties,
    // Funciones de manipulación
    removeNodeByKey, cloneTreeWithUpdatedNode, deleteNode: deleteNodeFromTree, onDragDrop: onDragDropTree,
    // Funciones de confirmación
    confirmDeleteNode
  } = useTreeManagement({ toast, confirmDialog });



  // Tree operations hook
  const {
    draggedNodeKey,
    setDraggedNodeKey,
    generateUniqueKey,
    getDefaultNodes,
    regenerateKeys,
    updateNodesWithKeys,
    findNodeByUID,
    handleDropToRoot,
    onDragDrop
  } = useTreeOperations({
    nodes,
    setNodes,
    toast,
    deepCopy,
    findParentNodeAndIndex,
    onDragDropTree
  });

  // Form handlers hook (movido aquí para tener acceso a generateUniqueKey y parseWallixUser)
  const {
    createNewFolder,
    createNewSSH,
    createNewRdp,
    createNewSSHTunnel,
    openEditSSHTunnelDialog: originalOpenEditSSHTunnelDialog,
    duplicateSSHTunnel,
    saveEditSSH,
    saveEditFolder,
    openEditSSHDialog: originalOpenEditSSHDialog,
    openNewRdpDialog,
    openNewVncDialog,
    closeRdpDialog,
    openEditRdpDialog: originalOpenEditRdpDialog,
    openEditVncDialog: originalOpenEditVncDialog,
    handleSaveRdpToSidebar,
    handleSaveVncToSidebar,
    handleSaveFileConnectionToSidebar,
    openEditFileConnectionDialog: originalOpenEditFileConnectionDialog,
    openNewUnifiedConnectionDialog,
    createNewPasswordEntry,
    handleSaveSshToSidebar,
    handleSaveSSHTunnelToSidebar
  } = useFormHandlers({
    toast,
    setShowRdpDialog,
    setShowEditSSHDialog,
    setShowEditFolderDialog,

    setShowUnifiedConnectionDialog,
    setShowFileConnectionDialog,
    setShowProtocolSelectionDialog,
    // Estados SSH para creación
    sshName, setSSHName, sshHost, setSSHHost, sshUser, setSSHUser,
    sshPassword, setSSHPassword, sshRemoteFolder, setSSHRemoteFolder,
    sshPort, setSSHPort, sshTargetFolder, setSSHTargetFolder,
    sshAutoCopyPassword, setSSHAutoCopyPassword,
    sshX11Forwarding, sshAgentForwarding, sshAutoRecording, sshPersistSession, sshTmuxSessionName,
    sshProxyJumpEnabled, sshJumpHost, sshJumpPort, sshJumpUser, sshJumpAuthMethod, sshJumpPassword, sshJumpPrivateKey, sshHostKeyPolicy,
    sshDescription,
    sshIcon,
    sshAuthMethod, sshPrivateKey,
    closeSSHDialogWithReset,
    // Estados SSH para edición
    editSSHNode, setEditSSHNode,
    editSSHName, setEditSSHName,
    editSSHHost, setEditSSHHost,
    editSSHUser, setEditSSHUser,
    editSSHPassword, setEditSSHPassword,
    editSSHRemoteFolder, setEditSSHRemoteFolder,
    editSSHPort, setEditSSHPort,
    editSSHAutoCopyPassword, setEditSSHAutoCopyPassword,
    editSSHX11Forwarding, editSSHAgentForwarding, editSSHAutoRecording, editSSHPersistSession, editSSHTmuxSessionName,
    editSSHProxyJumpEnabled, editSSHJumpHost, editSSHJumpPort, editSSHJumpUser, editSSHJumpAuthMethod, editSSHJumpPassword, editSSHJumpPrivateKey, editSSHHostKeyPolicy,
    editSSHDescription, setEditSSHDescription,
    editSSHIcon, setEditSSHIcon,
    editSSHAuthMethod, setEditSSHAuthMethod,
    editSSHPrivateKey, setEditSSHPrivateKey,
    closeEditSSHDialogWithReset,
    // Estados RDP
    rdpName, setRdpName,
    rdpServer, setRdpServer,
    rdpUsername, setRdpUsername,
    rdpPassword, setRdpPassword,
    rdpPort, setRdpPort,
    rdpClientType, setRdpClientType,
    rdpTargetFolder, setRdpTargetFolder,
    rdpNodeData, setRdpNodeData,
    editingRdpNode, setEditingRdpNode,
    vncNodeData, setVncNodeData,
    editingVncNode, setEditingVncNode,
    // Estados Archivos (SFTP/FTP/SCP)
    fileConnectionName, setFileConnectionName,
    fileConnectionHost, setFileConnectionHost,
    fileConnectionUser, setFileConnectionUser,
    fileConnectionPassword, setFileConnectionPassword,
    fileConnectionPort, setFileConnectionPort,
    fileConnectionProtocol, setFileConnectionProtocol,
    fileConnectionRemoteFolder, setFileConnectionRemoteFolder,
    fileConnectionTargetFolder, setFileConnectionTargetFolder,
    editingFileConnectionNode, setEditingFileConnectionNode,
    // Estados Folder
    folderName, parentNodeKey,
    editFolderNode, setEditFolderNode,
    editFolderName, setEditFolderName,
    closeFolderDialogWithReset,
    // Estados SSH Tunnel
    setShowSSHTunnelDialog,
    closeSSHTunnelDialogWithReset,
    editingSSHTunnelNode,
    setEditingSSHTunnelNode,
    // Utilidades
    nodes, setNodes,
    findNodeByKey, findParentNodeAndIndex, deepCopy, generateUniqueKey, parseWallixUser,
    rdpTabs, setRdpTabs
  });

  // Tab rendering hook
  const {
    renderGroupTabs,
    renderGroupsInlineToggle,
    groupsInline
  } = useTabRendering({
    tabGroups,
    activeGroupId,
    setActiveGroupId,
    activeTabIndex,
    setActiveTabIndex,
    groupActiveIndices,
    setGroupActiveIndices,
    getTabsInGroup,
    tabContextMenu,
    setTabContextMenu,
    moveTabToGroup,
    deleteGroup,
    toast,
    titleBarCollapsed,
    mainFrameHeaderCollapsed
  });



  // Context menu for nodes (usando el hook)
  const onNodeContextMenu = (event, node) => {
    onNodeContextMenuHook(event, node, setSelectedNode, setIsGeneralTreeMenu);
  };

  // Context menu for tree area (general) (usando el hook)
  const onTreeAreaContextMenu = (event) => {
    onTreeAreaContextMenuHook(event, setSelectedNode, setIsGeneralTreeMenu);
  };



  // Carga del vault principal (sin setState); usado por loadNodes multi/single.
  const loadMainConnectionNodesInternal = useCallback(async () => {
    await waitForVaultSyncIfNeeded('connections_encrypted', 5000);

    const encryptedData = localStorage.getItem('connections_encrypted');
    if (!masterKey && encryptedData) {
      return [];
    }
    const cache = readConnectionDecryptCache();
    const isCacheHit =
      encryptedData &&
      encryptedData === cache.dataStr &&
      masterKey === cache.key &&
      cache.result;

    if (masterKey) {
      // LS con nodos es la fuente: un .bin más grande no debe reintroducir borrados.
      // Disco solo si LS falta, no descifra, o descifra a [].
      let lsNodes = null;
      if (encryptedData) {
        try {
          let decrypted;
          let migrated;
          if (isCacheHit && cache.migrated) {
            decrypted = cache.result;
            migrated = cache.migrated;
          } else {
            decrypted = isCacheHit
              ? cache.result
              : await secureStorage.decryptData(JSON.parse(encryptedData), masterKey);
            if (decrypted) {
              migrated = stripVaultRootNodes(migrateWallixBastionInTree(decrypted));
              writeConnectionDecryptCache({
                dataStr: encryptedData,
                key: masterKey,
                result: decrypted,
                migrated
              });
            }
          }
          if (decrypted) {
            lsNodes = stripVaultRootNodes(migrated);
          } else {
            console.error('[loadNodes] Decryption failed');
          }
        } catch (e) {
          console.error('[loadNodes] Decryption failed:', e?.message || e);
        }
      }

      if (Array.isArray(lsNodes) && lsNodes.length > 0) {
        return lsNodes;
      }

      if (window.electron?.appdata?.getVault) {
        try {
          const fromDisk = await window.electron.appdata.getVault('connections_encrypted');
          if (fromDisk) {
            const decryptedDisk = await secureStorage.decryptData(
              JSON.parse(fromDisk),
              masterKey
            );
            if (decryptedDisk) {
              const migratedDisk = stripVaultRootNodes(
                migrateWallixBastionInTree(decryptedDisk)
              );
              const diskNodes = Array.isArray(migratedDisk) ? migratedDisk : [];
              if (diskNodes.length > 0) {
                const wroteDisk = setVaultEncryptedItem('connections_encrypted', fromDisk);
                if (wroteDisk.ok) {
                  writeConnectionDecryptCache({
                    dataStr: fromDisk,
                    key: masterKey,
                    result: decryptedDisk,
                    migrated: migratedDisk
                  });
                }
                return diskNodes;
              }
            }
          }
        } catch (e) {
          console.warn('[loadNodes] getVault connections falló:', e?.message || e);
        }
      }

      if (lsNodes) return lsNodes;

      const savedNodes = localStorage.getItem(STORAGE_KEYS.TREE_DATA);
      if (savedNodes) {
        const parsed = JSON.parse(savedNodes);
        const migratedNodes = Array.isArray(parsed) ? parsed : [parsed];
        const encrypted = await secureStorage.encryptData(migratedNodes, masterKey);
        const encStr = JSON.stringify(encrypted);
        const wrote = setVaultEncryptedItem('connections_encrypted', encStr);
        if (wrote.ok) {
          localStorage.removeItem(STORAGE_KEYS.TREE_DATA);
          localStorageSyncService.debouncedSync({ connections_encrypted: encStr });
        }
        return stripVaultRootNodes(migrateWallixBastionInTree(migratedNodes));
      }
      return getDefaultNodes();
    }

    const savedNodes = localStorage.getItem(STORAGE_KEYS.TREE_DATA);
    if (savedNodes) {
      let loadedNodes = JSON.parse(savedNodes);
      if (!Array.isArray(loadedNodes)) loadedNodes = [loadedNodes];
      const migrateNodes = (list) =>
        list.map((node) => {
          const migratedNode = { ...node };
          if (node.data && node.data.type === 'ssh') migratedNode.droppable = false;
          if (node.children && node.children.length > 0) {
            migratedNode.children = migrateNodes(node.children);
          }
          return migratedNode;
        });
      return stripVaultRootNodes(migrateWallixBastionInTree(migrateNodes(loadedNodes)));
    }
    return getDefaultNodes();
  }, [masterKey, secureStorage, getDefaultNodes]);

  // Función para cargar nodos (centralizada para permitir recargas externas)
  const loadNodes = useCallback(async () => {
    try {
      const multiOn = isMultiVaultEnabled();
      const visibleIds = multiOn
        ? visibleVaultIdsRef.current || [DEFAULT_VAULT_ID]
        : [DEFAULT_VAULT_ID];

      if (!hasLoadedNodesRef.current) {
        setIsLoadingConnections(true);
      }

      // Sync de blobs visibles
      for (const id of visibleIds) {
        await waitForVaultSyncIfNeeded(connectionVaultStorageKey(id), 5000);
      }

      if (multiOn) {
        const loaded = await loadVisibleConnectionTrees(
          visibleIds,
          masterKey,
          secureStorage,
          { migrateMainNodes: loadMainConnectionNodesInternal }
        );

        // Si el único visible está bloqueado → pedir unlock
        if (
          visibleIds.length === 1 &&
          visibleIds[0] !== DEFAULT_VAULT_ID &&
          loaded.lockedVaultIds?.includes(visibleIds[0])
        ) {
          isExternalReloadRef.current = true;
          setNodes(loaded.nodes || []);
          hasLoadedNodesRef.current = true;
          setIsLoadingConnections(false);
          const extras = await listRegisteredExtraVaults();
          const meta = extras.find((v) => v.id === visibleIds[0]);
          setExtraVaultUnlock({
            vault: {
              id: visibleIds[0],
              name: meta?.name || visibleIds[0],
              icon: meta?.icon
            },
            mode: 'unlock'
          });
          return;
        }

        const nextTree = Array.isArray(loaded.nodes) ? loaded.nodes : [];
        setNodes((prev) => {
          if (prev === nextTree) return prev;
          isExternalReloadRef.current = true;
          return nextTree;
        });
        hasLoadedNodesRef.current = true;
        setIsLoadingConnections(false);
        return;
      }

      // Flag off: solo principal, plano
      const mainNodes = await loadMainConnectionNodesInternal();
      const nextTree = stripVaultRootNodes(mainNodes);
      setNodes((prev) => {
        if (prev === nextTree) return prev;
        isExternalReloadRef.current = true;
        return nextTree;
      });
      hasLoadedNodesRef.current = true;
    } catch (error) {
      console.error('Error loading nodes:', error);
      isExternalReloadRef.current = true;
      const locked = !masterKey && (
        localStorage.getItem('connections_encrypted')
        || localStorage.getItem('passwords_encrypted')
        || localStorage.getItem('documents_encrypted')
      );
      setNodes(locked ? [] : getDefaultNodes());
      hasLoadedNodesRef.current = true;
    } finally {
      const hasEncrypted = localStorage.getItem('connections_encrypted')
        || localStorage.getItem('passwords_encrypted')
        || localStorage.getItem('documents_encrypted');
      if (hasEncrypted && !masterKey) {
        setIsLoadingConnections(false);
      } else if (
        window.electron?.appdata &&
        !localStorageSyncService._initialized &&
        !hasEncrypted &&
        !hasLoadedNodesRef.current
      ) {
        // Seguir en loading hasta primer sync
      } else {
        setIsLoadingConnections(false);
      }
    }
  }, [
    masterKey,
    secureStorage,
    getDefaultNodes,
    visibleVaultIds,
    loadMainConnectionNodesInternal
  ]);

  // Carga inicial y cuando cambia la masterKey / vaults visibles
  useEffect(() => {
    if (!masterKey) {
      hasLoadedNodesRef.current = false;
    }
    loadNodes();
  }, [loadNodes, masterKey, visibleVaultIds]);

  // Save nodes to localStorage whenever they change (CON ENCRIPTACIÓN Y SYNC)
  // Sin allowShrink aquí: el guard anti-wipe debe actuar. allowShrink solo en
  // borrados masivos intencionales (Wallix / import merge).
  useEffect(() => {
    const saveNodes = async () => {
      if (nodes.length === 0) return;

      // Evitar guardar si el cambio viene de una recarga externa (loop prevention)
      if (isExternalReloadRef.current) {
        isExternalReloadRef.current = false;
        return;
      }

      // Vault cifrado en disco: no sobrescribir con árbol en claro hasta desbloquear clave maestra
      if (!masterKey && localStorage.getItem('connections_encrypted')) {
        return;
      }

      const notifySaveRejected = (reason) => {
        console.error('[App] Guardado conexiones rechazado:', reason);
        toast.current?.show({
          severity: 'error',
          summary: i18n.t('common.appToasts.saveFailed'),
          detail:
            reason === 'catastrophic_shrink'
              ? i18n.t('common.appToasts.saveShrink')
              : i18n.t('common.appToasts.saveTreeError', { reason: reason || i18n.t('common.appToasts.unknown') }),
          life: 6000
        });
      };

      try {
        // allowShrink solo si un borrado intencional (Sidebar-Delete / Wallix) lo pidió
        const allowShrink = consumeNextVaultShrink();
        const shrinkOpts = allowShrink ? { allowShrink: true } : {};

        if (isMultiVaultEnabled()) {
          const saved = await savePartitionedConnectionTrees(
            nodes,
            masterKey,
            secureStorage,
            shrinkOpts
          );
          if (!saved.ok) {
            notifySaveRejected(saved.reason);
            return;
          }
          localStorage.removeItem(STORAGE_KEYS.TREE_DATA);
          if (saved.wroteMain && saved.syncPayload?.connections_encrypted) {
            writeConnectionDecryptCache({
              dataStr: saved.syncPayload.connections_encrypted,
              key: masterKey,
              result: saved.mainNodes,
              migrated: saved.mainNodes
            });
          }
          if (updateTreeHash) {
            updateTreeHash(JSON.stringify(saved.mainNodes || nodes));
          }
          return;
        }

        const flat = stripVaultRootNodes(nodes);
        const nodesStr = JSON.stringify(flat);

        if (masterKey) {
          const encrypted = await secureStorage.encryptData(flat, masterKey);
          const encryptedStr = JSON.stringify(encrypted);
          const wrote = setVaultEncryptedItem('connections_encrypted', encryptedStr, shrinkOpts);
          if (!wrote.ok) {
            notifySaveRejected(wrote.reason);
            return;
          }
          localStorage.removeItem(STORAGE_KEYS.TREE_DATA);

          writeConnectionDecryptCache({
            dataStr: encryptedStr,
            key: masterKey,
            result: flat,
            migrated: flat
          });

          localStorageSyncService.updateCache('connections_encrypted', encryptedStr);
          const syncPayload = {
            connections_encrypted: encryptedStr,
            [STORAGE_KEYS.TREE_DATA]: null
          };
          if (allowShrink) {
            syncPayload[VAULT_ALLOW_SHRINK_KEYS_META] = ['connections_encrypted'];
          }
          localStorageSyncService.debouncedSync(syncPayload);
        } else {
          localStorage.setItem(STORAGE_KEYS.TREE_DATA, nodesStr);
          localStorageSyncService.updateCache(STORAGE_KEYS.TREE_DATA, nodesStr);
          localStorageSyncService.debouncedSync({ [STORAGE_KEYS.TREE_DATA]: nodesStr });
        }

        if (updateTreeHash) updateTreeHash(nodesStr);
      } catch (error) {
        console.error('Error saving nodes:', error);
        toast.current?.show({
          severity: 'error',
          summary: i18n.t('common.appToasts.saveFailed'),
          detail: error?.message || i18n.t('common.appToasts.saveTreeFailed'),
          life: 6000
        });
      }
    };

    saveNodes();
  }, [nodes, masterKey, secureStorage, updateTreeHash, isExternalReloadRef]);

  const flushVisibleVaults = useCallback(async () => {
    try {
      if (!nodes?.length) return;
      if (!masterKey && !nodes.some(isVaultRoot)) return;
      await savePartitionedConnectionTrees(nodes, masterKey, secureStorage);
    } catch (e) {
      console.warn('[App] flush vaults:', e?.message || e);
    }
  }, [nodes, masterKey, secureStorage]);

  const toggleVisibleVault = useCallback(
    async (vaultId, enabled) => {
      await flushVisibleVaults();
      const next = toggleVisibleConnectionVault(vaultId, enabled);
      visibleVaultIdsRef.current = next;
      setVisibleVaultIds(next);
      hasLoadedNodesRef.current = false;
    },
    [flushVisibleVaults]
  );

  /** Compat: deja un solo vault visible (lock/delete). */
  const switchActiveVault = useCallback(
    async (vaultId) => {
      await flushVisibleVaults();
      const next = setVisibleConnectionVaultIds([vaultId || DEFAULT_VAULT_ID]);
      visibleVaultIdsRef.current = next;
      setVisibleVaultIds(next);
      hasLoadedNodesRef.current = false;
    },
    [flushVisibleVaults]
  );

  // === Vaults extra (conexiones): eventos UI ===
  useEffect(() => {
    const showToastMsg = (severity, summary, detail) => {
      try {
        toast?.current?.show?.({ severity, summary, detail, life: 3500 });
      } catch (_) {
        /* noop */
      }
    };

    const onUnlockRequest = (ev) => {
      const detail = ev?.detail || {};
      const vaultId = detail.vaultId || detail.id;
      if (!vaultId) return;
      setExtraVaultUnlock({
        vault: { id: vaultId, name: detail.name, icon: detail.icon },
        mode: 'unlock'
      });
    };

    const onLockRequest = (ev) => {
      const vaultId = ev?.detail?.vaultId;
      if (!vaultId) return;
      vaultKeyring.lock(vaultId);
      const visible = visibleVaultIdsRef.current || [];
      if (visible.includes(vaultId)) {
        if (visible.length === 1) {
          switchActiveVault(DEFAULT_VAULT_ID);
        } else {
          toggleVisibleVault(vaultId, false);
        }
      }
      showToastMsg('info', i18n.t('common.appToasts.vault'), i18n.t('common.appToasts.vaultLockedSessions'));
    };

    const onCreateRequest = () => setShowCreateExtraVault(true);

    const onDeleteRequest = async (ev) => {
      const { vaultId, name } = ev?.detail || {};
      if (!vaultId) return;
      const ok = await appConfirm({
        header: i18n.t('common.appToasts.deleteVault'),
        message: i18n.t('common.appToasts.deleteVaultMessage', { name: name || vaultId }),
        acceptLabel: i18n.t('common.appToasts.delete'),
        rejectLabel: i18n.t('common.appToasts.cancel'),
        acceptClassName: 'p-button-danger'
      });
      if (!ok) return;
      try {
        vaultKeyring.lock(vaultId);
        const res = await window.electron?.vaults?.delete?.({ vaultId });
        if (!res?.success) throw new Error(res?.error || 'Error');
        removeExtraVaultLocalStorageKeys(vaultId);
        const visible = visibleVaultIdsRef.current || [];
        if (visible.includes(vaultId)) {
          if (visible.length === 1) {
            await switchActiveVault(DEFAULT_VAULT_ID);
          } else {
            await toggleVisibleVault(vaultId, false);
          }
        }
        showToastMsg('success', i18n.t('common.appToasts.vault'), i18n.t('common.appToasts.vaultDeleted'));
      } catch (e) {
        showToastMsg('error', i18n.t('common.appToasts.vault'), e?.message || i18n.t('common.appToasts.vaultDeleteFailed'));
      }
    };

    const onReloadExtras = () => {
      if (typeof loadNodes === 'function') loadNodes();
    };

    const onFocusHomeAuth = () => {
      setActiveGroupId(null);
      setActiveTabIndex(0);
    };

    const onFocusHomeTab = () => {
      setActiveGroupId(null);
      setActiveTabIndex(0);
    };

    window.addEventListener('request-unlock-extra-vault', onUnlockRequest);
    window.addEventListener('request-lock-extra-vault', onLockRequest);
    window.addEventListener('request-create-extra-vault', onCreateRequest);
    window.addEventListener('request-delete-extra-vault', onDeleteRequest);
    window.addEventListener('extra-vaults-reload', onReloadExtras);
    window.addEventListener('focus-vault-unlock', onFocusHomeAuth);
    window.addEventListener('focus-master-key-setup', onFocusHomeAuth);
    window.addEventListener('focus-home-tab', onFocusHomeTab);
    return () => {
      window.removeEventListener('request-unlock-extra-vault', onUnlockRequest);
      window.removeEventListener('request-lock-extra-vault', onLockRequest);
      window.removeEventListener('request-create-extra-vault', onCreateRequest);
      window.removeEventListener('request-delete-extra-vault', onDeleteRequest);
      window.removeEventListener('extra-vaults-reload', onReloadExtras);
      window.removeEventListener('focus-vault-unlock', onFocusHomeAuth);
      window.removeEventListener('focus-master-key-setup', onFocusHomeAuth);
      window.removeEventListener('focus-home-tab', onFocusHomeTab);
    };
  }, [loadNodes, switchActiveVault, toggleVisibleVault, setActiveGroupId, setActiveTabIndex]);

  const handleExtraVaultUnlocked = useCallback(
    async (vaultId) => {
      if (!vaultId) return;
      // Tras desbloquear desde el selector: marcar visible (si aún no lo está)
      const visible = visibleVaultIdsRef.current || [];
      if (!visible.includes(vaultId)) {
        await toggleVisibleVault(vaultId, true);
      } else {
        hasLoadedNodesRef.current = false;
        loadNodes();
      }
    },
    [toggleVisibleVault, loadNodes]
  );

  // API MCP / API Server: window.nodeterm_integration y ciclo de vida PTY
  useMcpAgentBridge({
    nodes,
    masterKey,
    secureStorage,
    sshTabs,
    activeTabIndex,
    activeGroupId,
    getAllTabs,
    getFilteredTabs,
    onOpenSSHConnection,
    setLastOpenedTabKey,
    setOnCreateActivateTabKey,
    setActiveTabIndex,
    setGroupActiveIndices,
    terminalRefs
  });


  const {
    openEditSSHDialog,
    openEditRdpDialog,
    openEditVncDialog,
    openEditFileConnectionDialog,
    openEditSSHTunnelDialog,
    handleEditConnectionFromUsers,
    handleSyncActiveEditTabFromSidebar
  } = useGlobalAppEvents({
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
    setShowNetworkToolsDialog,
    rdpTabs,
    findNodeByKey,
    toast,
    fontSize,
    setFontSize,
    localFontSize,
    setLocalFontSize,
    dockerFontSize,
    setDockerFontSize
  });

  // === FUNCIONES DE SINCRONIZACIÓN ===
  // Función para exportar el árbol de sesiones a JSON
  const exportTreeToJson = useCallback(() => {
    try {
      const treeData = {
        nodes: nodes,
        timestamp: new Date().toISOString(),
        version: '1.0'
      };
      return JSON.stringify(treeData, null, 2);
    } catch (error) {
      console.error('[SYNC] Error exportando árbol:', error);
      throw new Error(i18n.t('common.appToasts.exportTreeError', { message: error.message }));
    }
  }, [nodes]);

  // Función para importar el árbol de sesiones desde JSON
  const importTreeFromJson = useCallback((treeJson) => {
    try {
      if (!treeJson || typeof treeJson !== 'string') {
        throw new Error(i18n.t('common.appToasts.invalidTreeJson'));
      }

      const treeData = JSON.parse(treeJson);
      let nodes = null;

      // Manejar diferentes formatos de estructura
      if (Array.isArray(treeData)) {
        // Formato directo: array de nodos
        nodes = treeData;
      } else if (treeData.nodes && Array.isArray(treeData.nodes)) {
        // Formato con wrapper: { nodes: [...] }
        nodes = treeData.nodes;
      } else {
        throw new Error(i18n.t('common.appToasts.invalidTree'));
      }

      // Migrar nodos si es necesario
      const migrateNodes = (nodes) => {
        return nodes.map(node => {
          const migratedNode = { ...node };
          if (node.data && node.data.type === 'ssh') {
            migratedNode.droppable = false;
          }
          if (node.children && node.children.length > 0) {
            migratedNode.children = migrateNodes(node.children);
          }
          return migratedNode;
        });
      };

      const migratedNodes = migrateWallixBastionInTree(migrateNodes(nodes));
      const hasEncryptedVault = !!localStorage.getItem('connections_encrypted');

      // El árbol en Nextcloud está sanitizado (sin contraseñas); las credenciales están en connections_encrypted
      if (hasEncryptedVault) {
        isExternalReloadRef.current = true;
        window.dispatchEvent(new CustomEvent('connections-synced-from-cloud', { detail: { source: 'tree-import-skipped' } }));
        return true;
      }

      isExternalReloadRef.current = true;
      setNodes(migratedNodes);
      localStorage.setItem(STORAGE_KEYS.TREE_DATA, JSON.stringify(migratedNodes));

      return true;
    } catch (error) {
      console.error('[SYNC] Error importando árbol:', error);
      throw new Error(i18n.t('common.appToasts.importTreeError', { message: error.message }));
    }
  }, [setNodes, isExternalReloadRef]);

  // === FUNCIONES MEMOIZADAS PARA OPTIMIZAR RENDERS ===
  // Estas funciones se crean una sola vez y no cambian entre renders
  const memoizedTabHandlers = useCallback(() => ({
    onTabDragStart: handleTabDragStart,
    onTabDragOver: handleTabDragOver,
    onTabDragLeave: handleTabDragLeave,
    onTabDrop: handleTabDrop,
    onTabDragEnd: handleTabDragEnd,
    onTabContextMenu: handleTabContextMenu,
    onTabClose: handleTabClose
  }), [handleTabDragStart, handleTabDragOver, handleTabDragLeave, handleTabDrop, handleTabDragEnd, handleTabContextMenu, handleTabClose]);

  const tabHandlers = memoizedTabHandlers();

  // === CÁLCULOS MEMOIZADOS ===
  // Memoizar cálculos costosos que se hacen en cada render
  const activeTab = filteredTabs[activeTabIndex] || null;

  const activeSshSession = useMemo(
    () => resolveActiveSshSession(activeTab, focusedSshTabId, sshConnectionStatus, readySshTabIds),
    [activeTab, focusedSshTabId, sshConnectionStatus, readySshTabIds]
  );

  const isHomeTabActive = useMemo(() => {
    return activeTab?.type === TAB_TYPES.HOME || activeTab?.type === 'home';
  }, [activeTab]);

  useEffect(() => {
    setHomeTabActive(isHomeTabActive);
  }, [isHomeTabActive]);

  const localTerminalBg = useMemo(() => {
    return themes[localLinuxTerminalTheme]?.theme?.background || THEME_DEFAULTS.BACKGROUND;
  }, [localLinuxTerminalTheme]);

  // Implementación de Broadcast: solo entre miembros del split que contiene el origen
  const handleBroadcastData = useCallback((originTabId, data) => {
    if (!originTabId || !data) return;

    const broadcastTab = findTabOwningTerminal(getAllTabs(), originTabId);
    if (!broadcastTab || !broadcastTab.isBroadcastActive) return;

    let termIds = broadcastDestinationIds(broadcastTab, originTabId);

    // Modo contraseña: solo reenviar a paneles que también tienen prompt de secreto
    if (isSecretEntry(originTabId)) {
      termIds = termIds.filter((id) => isSecretEntry(id));
    }

    if (termIds.length === 0) return;

    for (const termId of termIds) {
      const node = findTerminalNode(broadcastTab, termId);
      const channel = resolvePtyChannel(node);
      if (channel) {
        window.electron.ipcRenderer.send(`${channel}:data:${termId}`, data);
      } else {
        window.electron.ipcRenderer.send('ssh:data', { tabId: termId, data });
      }
    }
  }, [getAllTabs]);

  // Claves de nodos del sidebar con al menos una pestaña abierta
  const openSessionNodeKeys = useMemo(() => {
    if (getOpenSessionNodeKeys) {
      return getOpenSessionNodeKeys(sshTabs, rdpTabs, guacamoleTabs, fileExplorerTabs);
    }
    return new Set();
  }, [getOpenSessionNodeKeys, sshTabs, rdpTabs, guacamoleTabs, fileExplorerTabs]);

  // === PROPS MEMOIZADAS PARA SIDEBAR ===
  // Memoizar props que no cambian frecuentemente
  const memoizedSidebarProps = useMemo(() => ({
    isLoading: isLoadingConnections,
    nodes,
    setNodes,
    sidebarCollapsed,
    setSidebarCollapsed,
    allExpanded,
    toggleExpandAll,
    expandedKeys,
    setExpandedKeys,
    setShowCreateGroupDialog,
    setShowSettingsDialog,
    showUnifiedConnectionDialog,
    setShowUnifiedConnectionDialog,
    iconTheme: iconThemeSidebar,
    setIconTheme: setIconThemeSidebar,
    iconSize: iconSize,
    folderIconSize: folderIconSize,
    connectionIconSize: connectionIconSize,
    explorerFont: uiFont || sidebarFont,
    setExplorerFont: setUiFont,
    explorerFontSize: sidebarFontSize,
    setExplorerFontSize: setSidebarFontSize,
    explorerFontColor: sidebarFontColor,
    setExplorerFontColor: setSidebarFontColor,
    uiTheme: uiTheme || 'Light',
    setIconSize: setIconSize,
    showToast: toast.current && toast.current.show ? toast.current.show : undefined,
    confirmDialog: confirmDialog,
    onOpenSSHConnection,
    onOpenVncConnection,
    onNodeContextMenu,
    onTreeAreaContextMenu,
    hideContextMenu,
    sidebarCallbacksRef,
    selectedNodeKey,
    setSelectedNodeKey,
    hasActiveSshSession: activeTab && (activeTab.type === 'terminal' || activeTab.type === 'split'),
    onOpenFileExplorer: openFileExplorer,
    openSessionNodeKeys,
    onSyncActiveEditTab: handleSyncActiveEditTabFromSidebar,

    // Props para conexiones (sin estado de formularios SSH/RDP:
    // viven en App/diálogos; incluirlos invalidaba React.memo del Tree en cada tecla)
    getAllFolders,
    createNewSSH,
    saveEditSSH,
    openEditSSHDialog,
    handleSaveRdpToSidebar,

    // Encriptación
    masterKey,
    secureStorage,
    vaultLocked: Boolean((needsUnlock || showCloudRestoreMasterKey) && !masterKey),

    // Tema del árbol
    treeTheme,
    setTreeTheme,

    // Tema de iconos de acción
    sessionActionIconTheme,
    setSessionActionIconTheme,

    // Callbacks para diálogos de importar/exportar
    onShowImportDialog: setShowImportDialog,
    onShowExportDialog: setShowExportDialog,
    onShowImportExportDialog: setShowImportExportDialog,
    onShowImportWizard: setShowImportWizard,
    handleImportComplete,
    isExternalReloadRef,
    updateTreeHash,
    onOpenWallixRefresh: (node) => {
      setWallixRefreshNode(node);
      setShowWallixRefreshDialog(true);
    },
    activeSshSession
  }), [
    isLoadingConnections, nodes, setNodes, sidebarCollapsed, setSidebarCollapsed, allExpanded, toggleExpandAll,
    expandedKeys, setExpandedKeys, setShowCreateGroupDialog, setShowSettingsDialog,
    iconThemeSidebar, setIconThemeSidebar, iconSize, setIconSize, sidebarFont, setSidebarFont, sidebarFontSize, setSidebarFontSize, sidebarFontColor, setSidebarFontColor, terminalTheme, treeTheme, setTreeTheme, sessionActionIconTheme, setSessionActionIconTheme,
    toast, confirmDialog, onOpenSSHConnection, onNodeContextMenu, onTreeAreaContextMenu, hideContextMenu,
    sidebarCallbacksRef, selectedNodeKey, setSelectedNodeKey, activeTab, openFileExplorer, openSessionNodeKeys,
    handleSyncActiveEditTabFromSidebar,
    activeSshSession,

    // Dependencias para conexiones
    getAllFolders, createNewSSH, saveEditSSH, openEditSSHDialog, handleSaveRdpToSidebar,

    // Dependencias de encriptación
    masterKey, secureStorage, needsUnlock, showCloudRestoreMasterKey,

    // Dependencias de diálogos
    setShowImportDialog, setShowExportDialog, setShowImportExportDialog, setShowImportWizard,
    setWallixRefreshNode, setShowWallixRefreshDialog,
    handleImportComplete
  ]);

  // === PROPS MEMOIZADAS PARA TABHEADER ===
  // Memoizar props que no cambian frecuentemente
  const memoizedTabProps = useMemo(() => ({
    tabDistros,
    dragStartTimer,
    draggedTabIndex
  }), [tabDistros, dragStartTimer, draggedTabIndex]);

  // === PROPS MEMOIZADAS PARA TABCONTENTRENDERER ===
  // Calcular activeIds para el HomeTab
  const activeIds = useMemo(() => {
    if (getActiveConnectionIds) {
      return getActiveConnectionIds(sshTabs, rdpTabs, guacamoleTabs, fileExplorerTabs);
    }
    return new Set();
  }, [getActiveConnectionIds, sshTabs, rdpTabs, guacamoleTabs, fileExplorerTabs]);

  // Memoizar props que no cambian frecuentemente
  const memoizedContentRendererProps = useMemo(() => ({
    // HomeTab props
    onCreateSSHConnection: onOpenSSHConnection,
    onOpenSSHTunnel,
    openFolderDialog,
    onOpenRdpConnection,
    onOpenVncConnection,
    handleLoadGroupFromFavorites,
    openEditRdpDialog,
    openEditSSHDialog,
    onEditConnection: handleEditConnectionFromUsers,
    nodes,
    localFontFamily,
    localFontSize,
    // Tab activation props
    setActiveTabIndex,
    setLastOpenedTabKey,
    setOnCreateActivateTabKey,
    setGroupActiveIndices,
    setOpenTabOrder,
    activeGroupId,
    activeTabIndex,
    filteredTabs,
    localLinuxTerminalTheme,
    setLocalLinuxTerminalTheme,
    localPowerShellTheme,
    setLocalPowerShellTheme,
    localDockerTerminalTheme,
    dockerFontFamily,
    dockerFontSize,
    // FileExplorer props
    iconTheme,
    explorerFont,
    explorerColorTheme,
    setExplorerColorTheme,
    explorerFontSize,
    // SplitLayout props
    fontFamily,
    fontSize,
    terminalTheme,
    handleTerminalContextMenu,
    showTerminalContextMenu,
    terminalRefs,
    statusBarIconTheme,
    handleCloseSplitPanel,
    openInSplit,
    // RDP props
    rdpTabs,
    findNodeByKey,
    // Recording props
    setSshTabs,
    // Active connections
    activeIds,
    handleToggleBroadcast,
    handleToggleBroadcastTarget,
    handleBroadcastData,
    masterKey,
    secureStorage,
    needsMasterKeySetup,
    onMasterKeySetupSuccess: handleMasterKeySetupSuccess,
    needsUnlock: needsUnlock || showCloudRestoreMasterKey,
    onVaultUnlockSuccess: showCloudRestoreMasterKey
      ? handleCloudRestoreMasterKeySuccess
      : handleUnlockSuccess,
    unlockHint: showCloudRestoreMasterKey
      ? i18n.t('common.appToasts.cloudBackupHint')
      : '',
    // Edit connection tab handlers
    onOpenFileConnection,
    handleSaveSshToSidebar,
    handleSaveRdpToSidebar,
    handleSaveVncToSidebar,
    handleSaveFileConnectionToSidebar,
    handleSaveSSHTunnelToSidebar,
    handleTabClose
  }), [
    onOpenSSHConnection, openFolderDialog, onOpenRdpConnection, onOpenVncConnection, onOpenFileConnection, handleLoadGroupFromFavorites,
    openEditRdpDialog, openEditSSHDialog, handleEditConnectionFromUsers, nodes, localFontFamily, localFontSize,
    localLinuxTerminalTheme, setLocalLinuxTerminalTheme, localPowerShellTheme, setLocalPowerShellTheme, localDockerTerminalTheme, dockerFontFamily, dockerFontSize, iconTheme, explorerFont,
    explorerColorTheme, setExplorerColorTheme, explorerFontSize, fontFamily, fontSize, terminalTheme,
    handleTerminalContextMenu, showTerminalContextMenu,
    terminalRefs, statusBarIconTheme, handleCloseSplitPanel, openInSplit, rdpTabs, findNodeByKey,
    setSshTabs, activeIds, handleToggleBroadcast, handleToggleBroadcastTarget, handleBroadcastData,
    masterKey, secureStorage, needsMasterKeySetup, handleMasterKeySetupSuccess,
    needsUnlock, showCloudRestoreMasterKey, handleUnlockSuccess, handleCloudRestoreMasterKeySuccess,
    handleSaveSshToSidebar, handleSaveRdpToSidebar, handleSaveVncToSidebar,
    handleSaveFileConnectionToSidebar, handleSaveSSHTunnelToSidebar, handleTabClose, filteredTabs
  ]);

  // Memoizar props para la pestaña de configuración
  const settingsTabProps = useMemo(() => ({
    availableThemes,
    availableFonts,
    fontFamily,
    setFontFamily,
    fontSize,
    setFontSize,
    localFontFamily,
    setLocalFontFamily,
    localFontSize,
    setLocalFontSize,
    terminalTheme,
    setTerminalTheme,
    statusBarTheme,
    setStatusBarTheme,
    localPowerShellTheme,
    setLocalPowerShellTheme,
    localLinuxTerminalTheme,
    setLocalLinuxTerminalTheme,
    localDockerTerminalTheme,
    dockerFontFamily,
    setDockerFontFamily,
    dockerFontSize,
    setDockerFontSize,
    uiTheme,
    setUiTheme,
    iconTheme,
    setIconTheme,
    iconThemeSidebar,
    setIconThemeSidebar,
    iconSize,
    setIconSize,
    folderIconSize,
    setFolderIconSize,
    connectionIconSize,
    setConnectionIconSize,
    explorerFont,
    setExplorerFont,
    explorerFontSize,
    setExplorerFontSize,
    explorerColorTheme,
    setExplorerColorTheme,
    sidebarFont,
    setSidebarFont,
    sidebarFontSize,
    setSidebarFontSize,
    sidebarFontColor,
    setSidebarFontColor,
    treeTheme,
    setTreeTheme,
    sessionActionIconTheme,
    setSessionActionIconTheme,
    iconThemeSidebarColorMode,
    setIconThemeSidebarColorMode,
    iconThemeSidebarColor,
    setIconThemeSidebarColor,
    iconThemeColorMode,
    setIconThemeColorMode,
    iconThemeColor,
    setIconThemeColor,
    sessionActionIconColorMode,
    setSessionActionIconColorMode,
    sessionActionIconColor,
    setSessionActionIconColor,
    statusBarIconTheme,
    setStatusBarIconTheme,
    statusBarPollingInterval,
    setStatusBarPollingInterval,
    statusBarLayout,
    setStatusBarLayout,
    exportTreeToJson,
    importTreeFromJson,
    sessionManager,
    onMasterPasswordConfigured: handleMasterPasswordConfigured,
    nodes,
    onUpdateUserPassword: handleUpdateUserPassword,
    onEditConnection: handleEditConnectionFromUsers,
    // Necesarios para Import Wizard (Wallix etc.) desde pestana Configuracion embebida
    handleImportComplete,
    toast,
    masterKey,
    secureStorage,
    setNodes,
  }), [
    availableThemes, availableFonts, fontFamily, setFontFamily, fontSize, setFontSize,
    localFontFamily, setLocalFontFamily, localFontSize, setLocalFontSize, terminalTheme, setTerminalTheme,
    statusBarTheme, setStatusBarTheme, localPowerShellTheme, setLocalPowerShellTheme,
    localLinuxTerminalTheme, setLocalLinuxTerminalTheme, localDockerTerminalTheme, dockerFontFamily, setDockerFontFamily,
    dockerFontSize, setDockerFontSize, uiTheme, setUiTheme, iconTheme, setIconTheme,
    iconThemeSidebar, setIconThemeSidebar, iconSize, setIconSize, folderIconSize, setFolderIconSize,
    connectionIconSize, setConnectionIconSize, explorerFont, setExplorerFont, explorerFontSize, setExplorerFontSize,
    explorerColorTheme, setExplorerColorTheme, sidebarFont, setSidebarFont, sidebarFontSize, setSidebarFontSize,
    sidebarFontColor, setSidebarFontColor, treeTheme, setTreeTheme, sessionActionIconTheme, setSessionActionIconTheme,
    iconThemeSidebarColorMode, setIconThemeSidebarColorMode, iconThemeSidebarColor, setIconThemeSidebarColor,
    iconThemeColorMode, setIconThemeColorMode, iconThemeColor, setIconThemeColor,
    sessionActionIconColorMode, setSessionActionIconColorMode, sessionActionIconColor, setSessionActionIconColor,
    statusBarIconTheme, setStatusBarIconTheme, statusBarPollingInterval, setStatusBarPollingInterval,
    statusBarLayout, setStatusBarLayout,
    exportTreeToJson, importTreeFromJson, sessionManager, handleMasterPasswordConfigured, nodes,
    handleUpdateUserPassword, handleEditConnectionFromUsers,
    handleImportComplete, toast, masterKey, secureStorage, setNodes
  ]);

  const tabSurfaces = useTabSurfaces({
    getAllTabs,
    getFilteredTabs,
    activeTabIndex,
    releaseTabByKey,
    contentProps: memoizedContentRendererProps,
    settingsTabProps,
    isRecordingTab: isRecording,
    isMinimalMode,
    titleBarCollapsed,
    tabBarCollapsed,
    extraHandlers: {
      onStartRecording: handleStartRecording,
      onStopRecording: handleStopRecording,
      handleTabClose,
      patchTab: patchTabByKey,
      adoptTab,
      onToggleBroadcast: handleToggleBroadcast,
      groupedTabs: { homeTabs, sshTabs, rdpTabs, guacamoleTabs, fileExplorerTabs }
    }
  });

  if (!isAppReady) {
    return <div style={{ background: '#1e1e1e', height: '100vh', width: '100vw' }} />;
  }

  return (
    <ErrorBoundary>
      <div className="app-container">
        <MinimalModeExitButton isMinimalMode={isMinimalMode} />
        <TabBarRestoreButton visible={tabBarCollapsed && titleBarCollapsed && !isMinimalMode} />
        {/* Barra superior / TitleBar */}
        <AppHeader
          titleBarCollapsed={titleBarCollapsed}
          isMinimalMode={isMinimalMode}
          sidebarFilter={sidebarFilter}
          setSidebarFilter={setSidebarFilter}
          nodes={nodes}
          onOpenSSHConnection={onOpenSSHConnection}
          onOpenRdpConnection={onOpenRdpConnection}
          onOpenVncConnection={onOpenVncConnection}
          setShowImportDialog={setShowImportDialog}
          setShowExportDialog={setShowExportDialog}
          setShowImportExportDialog={setShowImportExportDialog}
          setShowImportWizard={setShowImportWizard}
          masterKey={masterKey}
          needsUnlock={needsUnlock}
          needsMasterKeySetup={needsMasterKeySetup}
          secureStorage={secureStorage}
          setImportPreset={setImportPreset}
          openEditSSHDialog={openEditSSHDialog}
          openEditRdpDialog={openEditRdpDialog}
          openNewVncDialog={openNewVncDialog}
          sidebarCallbacksRef={sidebarCallbacksRef}
          handleImportComplete={handleImportComplete}
          handleToggleTitleBar={handleToggleTitleBar}
          iconTheme={iconTheme}
          expandedKeys={expandedKeys}
          sidebarCollapsed={sidebarCollapsed}
          sidebarVisible={sidebarVisible}
          mainFrameHeaderCollapsed={mainFrameHeaderCollapsed}
          tabBarCollapsed={tabBarCollapsed}
          visibleVaultIds={visibleVaultIds}
          onToggleVault={toggleVisibleVault}
          onRequestUnlockVault={(vault) => {
            if (!vault?.id) return;
            setExtraVaultUnlock({ vault, mode: 'unlock' });
          }}
          onRequestCreateVault={() => setShowCreateExtraVault(true)}
          hasOpenSessions={activeIds.size > 0}
        />

        {dialogsManagerArmed && (
        <React.Suspense fallback={<TabChunkFallback />}>
        <LazyDialogsManager
          // Referencias
          toast={toast}

          // Temas
          availableThemes={availableThemes}
          availableFonts={availableFonts}
          fontFamily={fontFamily}
          setFontFamily={setFontFamily}
          fontSize={fontSize}
          setFontSize={setFontSize}
          localFontFamily={localFontFamily}
          setLocalFontFamily={setLocalFontFamily}
          localFontSize={localFontSize}
          setLocalFontSize={setLocalFontSize}
          terminalTheme={terminalTheme}
          setTerminalTheme={setTerminalTheme}
          statusBarTheme={statusBarTheme}
          setStatusBarTheme={setStatusBarTheme}
          localPowerShellTheme={localPowerShellTheme}
          setLocalPowerShellTheme={setLocalPowerShellTheme}
          localLinuxTerminalTheme={localLinuxTerminalTheme}
          setLocalLinuxTerminalTheme={setLocalLinuxTerminalTheme}
          localDockerTerminalTheme={localDockerTerminalTheme}
          setLocalDockerTerminalTheme={setLocalDockerTerminalTheme}
          dockerFontFamily={dockerFontFamily}
          setDockerFontFamily={setDockerFontFamily}
          dockerFontSize={dockerFontSize}
          setDockerFontSize={setDockerFontSize}
          uiTheme={uiTheme}
          setUiTheme={setUiTheme}
          iconTheme={iconTheme}
          setIconTheme={setIconTheme}
          iconThemeSidebar={iconThemeSidebar}
          setIconThemeSidebar={setIconThemeSidebar}
          iconSize={iconSize}
          setIconSize={setIconSize}
          folderIconSize={folderIconSize}
          setFolderIconSize={setFolderIconSize}
          connectionIconSize={connectionIconSize}
          setConnectionIconSize={setConnectionIconSize}
          explorerFont={explorerFont}
          setExplorerFont={setExplorerFont}
          explorerFontSize={explorerFontSize}
          setExplorerFontSize={setExplorerFontSize}
          explorerColorTheme={explorerColorTheme}
          setExplorerColorTheme={setExplorerColorTheme}
          uiFont={uiFont}
          setUiFont={setUiFont}
          uiFontSize={uiFontSize}
          setUiFontSize={setUiFontSize}
          sidebarFont={sidebarFont}
          setSidebarFont={setSidebarFont}
          sidebarFontSize={sidebarFontSize}
          setSidebarFontSize={setSidebarFontSize}
          sidebarFontColor={sidebarFontColor}
          setSidebarFontColor={setSidebarFontColor}
          treeTheme={treeTheme}
          setTreeTheme={setTreeTheme}
          sessionActionIconTheme={sessionActionIconTheme}
          setSessionActionIconTheme={setSessionActionIconTheme}
          iconThemeSidebarColorMode={iconThemeSidebarColorMode}
          setIconThemeSidebarColorMode={setIconThemeSidebarColorMode}
          iconThemeSidebarColor={iconThemeSidebarColor}
          setIconThemeSidebarColor={setIconThemeSidebarColor}
          iconThemeColorMode={iconThemeColorMode}
          setIconThemeColorMode={setIconThemeColorMode}
          iconThemeColor={iconThemeColor}
          setIconThemeColor={setIconThemeColor}
          sessionActionIconColorMode={sessionActionIconColorMode}
          setSessionActionIconColorMode={setSessionActionIconColorMode}
          sessionActionIconColor={sessionActionIconColor}
          setSessionActionIconColor={setSessionActionIconColor}
          statusBarIconTheme={statusBarIconTheme}
          setStatusBarIconTheme={setStatusBarIconTheme}
          statusBarPollingInterval={statusBarPollingInterval}
          setStatusBarPollingInterval={setStatusBarPollingInterval}
          statusBarLayout={statusBarLayout}
          setStatusBarLayout={setStatusBarLayout}

          // Estados de diálogos
          showSSHDialog={showSSHDialog}
          setShowSSHDialog={setShowSSHDialog}
          showRdpDialog={showRdpDialog}
          setShowRdpDialog={setShowRdpDialog}
          showFolderDialog={showFolderDialog}
          setShowFolderDialog={setShowFolderDialog}
          showEditSSHDialog={showEditSSHDialog}
          setShowEditSSHDialog={setShowEditSSHDialog}
          showEditFolderDialog={showEditFolderDialog}
          setShowEditFolderDialog={setShowEditFolderDialog}
          showSettingsDialog={showSettingsDialog}
          setShowSettingsDialog={setShowSettingsDialog}
          showSyncDialog={showSyncDialog}
          setShowSyncDialog={setShowSyncDialog}

          showCreateGroupDialog={showCreateGroupDialog}
          setShowCreateGroupDialog={setShowCreateGroupDialog}
          showUnifiedConnectionDialog={showUnifiedConnectionDialog}
          setShowUnifiedConnectionDialog={setShowUnifiedConnectionDialog}
          showFileConnectionDialog={showFileConnectionDialog}
          setShowFileConnectionDialog={setShowFileConnectionDialog}
          showProtocolSelectionDialog={showProtocolSelectionDialog}
          setShowProtocolSelectionDialog={setShowProtocolSelectionDialog}
          showNetworkToolsDialog={showNetworkToolsDialog}
          setShowNetworkToolsDialog={setShowNetworkToolsDialog}
          showSSHTunnelDialog={showSSHTunnelDialog}
          setShowSSHTunnelDialog={setShowSSHTunnelDialog}
          createNewSSHTunnel={createNewSSHTunnel}
          editingSSHTunnelNode={editingSSHTunnelNode}
          setEditingSSHTunnelNode={setEditingSSHTunnelNode}

          // Estados de formularios SSH
          sshName={sshName}
          setSSHName={setSSHName}
          sshHost={sshHost}
          setSSHHost={setSSHHost}
          sshUser={sshUser}
          setSSHUser={setSSHUser}
          sshPassword={sshPassword}
          setSSHPassword={setSSHPassword}
          sshRemoteFolder={sshRemoteFolder}
          setSSHRemoteFolder={setSSHRemoteFolder}
          sshPort={sshPort}
          setSSHPort={setSSHPort}
          sshTargetFolder={sshTargetFolder}
          setSSHTargetFolder={setSSHTargetFolder}
          sshAutoCopyPassword={sshAutoCopyPassword}
          setSSHAutoCopyPassword={setSSHAutoCopyPassword}
          sshX11Forwarding={sshX11Forwarding}
          setSSHX11Forwarding={setSSHX11Forwarding}
          sshAgentForwarding={sshAgentForwarding}
          setSSHAgentForwarding={setSSHAgentForwarding}
          sshAutoRecording={sshAutoRecording}
          setSSHAutoRecording={setSSHAutoRecording}
          sshPersistSession={sshPersistSession}
          setSSHPersistSession={setSSHPersistSession}
          sshTmuxSessionName={sshTmuxSessionName}
          setSSHTmuxSessionName={setSSHTmuxSessionName}
          sshProxyJumpEnabled={sshProxyJumpEnabled}
          setSSHProxyJumpEnabled={setSSHProxyJumpEnabled}
          sshJumpHost={sshJumpHost}
          setSSHJumpHost={setSSHJumpHost}
          sshJumpPort={sshJumpPort}
          setSSHJumpPort={setSSHJumpPort}
          sshJumpUser={sshJumpUser}
          setSSHJumpUser={setSSHJumpUser}
          sshJumpAuthMethod={sshJumpAuthMethod}
          setSSHJumpAuthMethod={setSSHJumpAuthMethod}
          sshJumpPassword={sshJumpPassword}
          setSSHJumpPassword={setSSHJumpPassword}
          sshJumpPrivateKey={sshJumpPrivateKey}
          setSSHJumpPrivateKey={setSSHJumpPrivateKey}
          sshHostKeyPolicy={sshHostKeyPolicy}
          setSSHHostKeyPolicy={setSSHHostKeyPolicy}
          sshDescription={sshDescription}
          setSSHDescription={setSSHDescription}
          sshIcon={sshIcon}
          setSSHIcon={setSSHIcon}
          sshAuthMethod={sshAuthMethod}
          setSSHAuthMethod={setSSHAuthMethod}
          sshPrivateKey={sshPrivateKey}
          setSSHPrivateKey={setSSHPrivateKey}

          // Estados de formularios Edit SSH
          editSSHName={editSSHName}
          setEditSSHName={setEditSSHName}
          editSSHHost={editSSHHost}
          setEditSSHHost={setEditSSHHost}
          editSSHUser={editSSHUser}
          setEditSSHUser={setEditSSHUser}
          editSSHPassword={editSSHPassword}
          setEditSSHPassword={setEditSSHPassword}
          editSSHRemoteFolder={editSSHRemoteFolder}
          setEditSSHRemoteFolder={setEditSSHRemoteFolder}
          editSSHPort={editSSHPort}
          setEditSSHPort={setEditSSHPort}
          editSSHAutoCopyPassword={editSSHAutoCopyPassword}
          setEditSSHAutoCopyPassword={setEditSSHAutoCopyPassword}
          editSSHX11Forwarding={editSSHX11Forwarding}
          setEditSSHX11Forwarding={setEditSSHX11Forwarding}
          editSSHAgentForwarding={editSSHAgentForwarding}
          setEditSSHAgentForwarding={setEditSSHAgentForwarding}
          editSSHAutoRecording={editSSHAutoRecording}
          setEditSSHAutoRecording={setEditSSHAutoRecording}
          editSSHPersistSession={editSSHPersistSession}
          setEditSSHPersistSession={setEditSSHPersistSession}
          editSSHTmuxSessionName={editSSHTmuxSessionName}
          setEditSSHTmuxSessionName={setEditSSHTmuxSessionName}
          editSSHProxyJumpEnabled={editSSHProxyJumpEnabled}
          setEditSSHProxyJumpEnabled={setEditSSHProxyJumpEnabled}
          editSSHJumpHost={editSSHJumpHost}
          setEditSSHJumpHost={setEditSSHJumpHost}
          editSSHJumpPort={editSSHJumpPort}
          setEditSSHJumpPort={setEditSSHJumpPort}
          editSSHJumpUser={editSSHJumpUser}
          setEditSSHJumpUser={setEditSSHJumpUser}
          editSSHJumpAuthMethod={editSSHJumpAuthMethod}
          setEditSSHJumpAuthMethod={setEditSSHJumpAuthMethod}
          editSSHJumpPassword={editSSHJumpPassword}
          setEditSSHJumpPassword={setEditSSHJumpPassword}
          editSSHJumpPrivateKey={editSSHJumpPrivateKey}
          setEditSSHJumpPrivateKey={setEditSSHJumpPrivateKey}
          editSSHHostKeyPolicy={editSSHHostKeyPolicy}
          setEditSSHHostKeyPolicy={setEditSSHHostKeyPolicy}
          editSSHDescription={editSSHDescription}
          setEditSSHDescription={setEditSSHDescription}
          editSSHIcon={editSSHIcon}
          setEditSSHIcon={setEditSSHIcon}
          editSSHAuthMethod={editSSHAuthMethod}
          setEditSSHAuthMethod={setEditSSHAuthMethod}
          editSSHPrivateKey={editSSHPrivateKey}
          setEditSSHPrivateKey={setEditSSHPrivateKey}

          // Estados para modo edición
          editSSHNode={editSSHNode}
          setEditSSHNode={setEditSSHNode}

          // Estados de formularios RDP
          rdpName={rdpName}
          setRdpName={setRdpName}
          rdpServer={rdpServer}
          setRdpServer={setRdpServer}
          rdpUsername={rdpUsername}
          setRdpUsername={setRdpUsername}
          rdpPassword={rdpPassword}
          setRdpPassword={setRdpPassword}
          rdpPort={rdpPort}
          setRdpPort={setRdpPort}
          rdpClientType={rdpClientType}
          setRdpClientType={setRdpClientType}
          rdpGuacSecurity={rdpGuacSecurity}
          setRdpGuacSecurity={setRdpGuacSecurity}
          rdpTargetFolder={rdpTargetFolder}
          rdpNodeData={rdpNodeData}
          setRdpNodeData={setRdpNodeData}
          editingRdpNode={editingRdpNode}
          setEditingRdpNode={setEditingRdpNode}
          vncNodeData={vncNodeData}
          setVncNodeData={setVncNodeData}
          editingVncNode={editingVncNode}
          setEditingVncNode={setEditingVncNode}

          // Estados de formularios Archivos (SFTP/FTP/SCP)
          fileConnectionName={fileConnectionName}
          setFileConnectionName={setFileConnectionName}
          fileConnectionHost={fileConnectionHost}
          setFileConnectionHost={setFileConnectionHost}
          fileConnectionUser={fileConnectionUser}
          setFileConnectionUser={setFileConnectionUser}
          fileConnectionPassword={fileConnectionPassword}
          setFileConnectionPassword={setFileConnectionPassword}
          fileConnectionPort={fileConnectionPort}
          setFileConnectionPort={setFileConnectionPort}
          fileConnectionProtocol={fileConnectionProtocol}
          setFileConnectionProtocol={setFileConnectionProtocol}
          fileConnectionRemoteFolder={fileConnectionRemoteFolder}
          setFileConnectionRemoteFolder={setFileConnectionRemoteFolder}
          fileConnectionTargetFolder={fileConnectionTargetFolder}
          setFileConnectionTargetFolder={setFileConnectionTargetFolder}
          editingFileConnectionNode={editingFileConnectionNode}
          setEditingFileConnectionNode={setEditingFileConnectionNode}

          // Estados de formularios Folder
          folderName={folderName}
          setFolderName={setFolderName}
          folderColor={folderColor}
          setFolderColor={setFolderColor}
          folderIcon={folderIcon}
          setFolderIcon={setFolderIcon}
          parentNodeKey={parentNodeKey}
          editFolderNode={editFolderNode}
          editFolderName={editFolderName}
          setEditFolderName={setEditFolderName}
          editFolderColor={editFolderColor}
          setEditFolderColor={setEditFolderColor}
          editFolderIcon={editFolderIcon}
          setEditFolderIcon={setEditFolderIcon}

          // Estados de formularios Group
          newGroupName={newGroupName}
          setNewGroupName={setNewGroupName}
          selectedGroupColor={selectedGroupColor}
          setSelectedGroupColor={setSelectedGroupColor}
          GROUP_COLORS={GROUP_COLORS}

          // Funciones
          createNewSSH={createNewSSH}
          createNewFolder={createNewFolder}
          createNewRdp={createNewRdp}
          saveEditSSH={saveEditSSH}
          saveEditFolder={saveEditFolder}
          createNewGroup={createNewGroup}
          handleSaveRdpToSidebar={handleSaveRdpToSidebar}
          handleSaveVncToSidebar={handleSaveVncToSidebar}
          handleSaveFileConnectionToSidebar={handleSaveFileConnectionToSidebar}
          // Exponer globalmente para acceso directo
          onFileConnectionSave={(fileData) => {
            if (handleSaveFileConnectionToSidebar) {
              handleSaveFileConnectionToSidebar(fileData, false, null);
            }
          }}
          closeRdpDialog={closeRdpDialog}
          getAllFolders={getAllFolders}
          nodes={nodes}
          setNodes={setNodes}

          // Funciones de sincronización
          exportTreeToJson={exportTreeToJson}
          importTreeFromJson={importTreeFromJson}
          sessionManager={sessionManager}

          // Encriptación
          onMasterPasswordConfigured={handleMasterPasswordConfigured}
          onMasterPasswordChanged={handleMasterPasswordChanged}
          onUpdateUserPassword={handleUpdateUserPassword}
          onEditConnection={handleEditConnectionFromUsers}
          secureStorage={secureStorage}
          masterKey={masterKey}
          handleImportComplete={handleImportComplete}
        />

        <MainContentArea
          settingsTabProps={settingsTabProps}
          openInSplit={openInSplit}
          openLocalInSplit={openLocalInSplit}
          setSurfaceHostNode={tabSurfaces.setSurfaceHostNode}
          deferToSurfaceHost={tabSurfaces.deferToSurfaceHost}
          isTabSurfaceHosted={tabSurfaces.isTabSurfaceHosted}
          // Sidebar props
          sidebarCollapsed={sidebarCollapsed}
          setSidebarCollapsed={setSidebarCollapsed}
          sidebarVisible={sidebarVisible}
          handleResize={handleResize}
          handleResizeThrottled={handleResizeThrottled}
          memoizedSidebarProps={memoizedSidebarProps}

          // Tab management props
          homeTabs={homeTabs}
          sshTabs={sshTabs}
          setSshTabs={setSshTabs}
          fileExplorerTabs={fileExplorerTabs}
          rdpTabs={rdpTabs}
          guacamoleTabs={guacamoleTabs}
          activeGroupId={activeGroupId}
          setActiveGroupId={setActiveGroupId}
          getTabsInGroup={getTabsInGroup}
          activeTabIndex={activeTabIndex}
          setActiveTabIndex={setActiveTabIndex}
          activatingNowRef={activatingNowRef}
          setGroupActiveIndices={setGroupActiveIndices}
          setLastOpenedTabKey={setLastOpenedTabKey}
          setOnCreateActivateTabKey={setOnCreateActivateTabKey}
          GROUP_KEYS={GROUP_KEYS}

          // Tab rendering props
          renderGroupTabs={renderGroupTabs}
          renderGroupsInlineToggle={renderGroupsInlineToggle}
          groupsInline={groupsInline}
          filteredTabs={filteredTabs}
          setOpenTabOrder={setOpenTabOrder}

          // Tab header props
          memoizedTabProps={memoizedTabProps}
          tabHandlers={tabHandlers}
          dragOverTabIndex={dragOverTabIndex}

          // Content renderer props
          memoizedContentRendererProps={memoizedContentRendererProps}

          // Context menu props
          tabContextMenu={tabContextMenu}
          setTabContextMenu={setTabContextMenu}
          terminalContextMenu={terminalContextMenu}
          setTerminalContextMenu={setTerminalContextMenu}
          showOverflowMenu={showOverflowMenu}
          setShowOverflowMenu={setShowOverflowMenu}
          overflowMenuPosition={overflowMenuPosition}
          overflowMenuItems={overflowMenuItems}

          // Tab context menu props
          tabGroups={tabGroups}
          moveTabToGroup={moveTabToGroup}
          groupTabsBySection={groupTabsBySection}
          setShowCreateGroupDialog={setShowCreateGroupDialog}
          isGroupFavorite={isGroupFavorite}
          addGroupToFavorites={addGroupToFavorites}
          removeGroupFromFavorites={removeGroupFromFavorites}
          deleteGroup={deleteGroup}
          toast={toast}
          handleToggleBroadcast={handleToggleBroadcast}
          handleToggleBroadcastTarget={handleToggleBroadcastTarget}
          getAllTabs={getAllTabs}

          // Selected node props
          selectedNodeKey={selectedNodeKey}

          // Terminal handlers
          handleCopyFromTerminalWrapper={handleCopyFromTerminalWrapper}
          handlePasteToTerminalWrapper={handlePasteToTerminalWrapper}
          handleSelectAllTerminalWrapper={handleSelectAllTerminalWrapper}
          handleClearTerminalWrapper={handleClearTerminalWrapper}

          // Recording handlers
          handleStartRecording={handleStartRecording}
          handleStopRecording={handleStopRecording}
          isRecordingTab={isRecording}
          recordingTabs={recordingTabs}

          // Theme props
          isHomeTabActive={isHomeTabActive}
          localTerminalBg={localTerminalBg}

          // Active sessions info
          activeIds={activeIds}

          // Global connection search
          sidebarFilter={sidebarFilter}
          setSidebarFilter={setSidebarFilter}
          allNodes={nodes}
          findAllConnections={findAllConnections}
          onOpenSSHConnection={onOpenSSHConnection}
          onOpenRdpConnection={onOpenRdpConnection}
          onOpenVncConnection={onOpenVncConnection}
          onEditConnection={handleEditConnectionFromUsers}
          openEditSSHDialog={openEditSSHDialog}
          openEditRdpDialog={openEditRdpDialog}
          expandedKeys={expandedKeys}
          masterKey={masterKey}
          secureStorage={secureStorage}
          iconTheme={iconTheme}

          // Sync settings props
          updateThemesFromSync={reloadThemes}
          updateStatusBarFromSync={updateStatusBarFromSync}
          exportTreeToJson={exportTreeToJson}
          importTreeFromJson={importTreeFromJson}
          sessionManager={sessionManager}
          mainFrameHeaderCollapsed={mainFrameHeaderCollapsed}
          setMainFrameHeaderCollapsed={setMainFrameHeaderCollapsed}
          titleBarCollapsed={titleBarCollapsed}
          tabBarCollapsed={tabBarCollapsed}
          isMinimalMode={isMinimalMode}
        />
        </React.Suspense>
        )}

        {/* Menú contextual del árbol de la sidebar */}
        <TreeContextMenu
          treeContextMenu={treeContextMenu}
          onClose={hideContextMenu}
          items={
            treeContextMenu?.isGeneral
              ? getGeneralTreeContextMenuItems()
              : getTreeContextMenuItems(treeContextMenu?.node || selectedNode)
          }
        />

        <ExtraVaultUnlockDialog
          visible={!!extraVaultUnlock}
          vault={extraVaultUnlock?.vault}
          mode={extraVaultUnlock?.mode || 'unlock'}
          onHide={() => setExtraVaultUnlock(null)}
          onSuccess={(vaultId) => handleExtraVaultUnlocked(vaultId)}
          showToast={(severity, summary, detail) => {
            toast?.current?.show?.({ severity, summary, detail, life: 3500 });
          }}
        />
        <CreateExtraVaultDialog
          visible={showCreateExtraVault}
          onHide={() => setShowCreateExtraVault(false)}
          onCreated={async (vault) => {
            if (vault?.id && secureStorage && vaultKeyring.getKey(vault.id)) {
              try {
                await seedEmptyDomainVaultBlobs(vault.id, secureStorage);
              } catch (e) {
                console.warn('[App] empty vault seed:', e?.message || e);
              }
              await switchActiveVault(vault.id);
              window.dispatchEvent(new CustomEvent('extra-vaults-reload'));
              return;
            }
            await loadNodes();
          }}
          showToast={(severity, summary, detail) => {
            toast?.current?.show?.({ severity, summary, detail, life: 3500 });
          }}
        />

        {/* Diálogos modales y overlays globales */}
        <AppModals
          needsUnlock={needsUnlock}
          handleUnlockSuccess={handleUnlockSuccess}
          secureStorage={secureStorage}
          showCloudRestoreMasterKey={showCloudRestoreMasterKey}
          cloudRestoreVaults={cloudRestoreVaults}
          handleCloudRestoreMasterKeySuccess={handleCloudRestoreMasterKeySuccess}
          setShowCloudRestoreMasterKey={setShowCloudRestoreMasterKey}
          connectionSearchPaletteOpen={connectionSearchPaletteOpen}
          closeConnectionSearchPalette={closeConnectionSearchPalette}
          sidebarFilter={sidebarFilter}
          setSidebarFilter={setSidebarFilter}
          nodes={nodes}
          findAllConnections={findAllConnections}
          onOpenSSHConnection={onOpenSSHConnection}
          onOpenRdpConnection={onOpenRdpConnection}
          onOpenVncConnection={onOpenVncConnection}
          openEditSSHDialog={openEditSSHDialog}
          openEditRdpDialog={openEditRdpDialog}
          expandedKeys={expandedKeys}
          masterKey={masterKey}
          iconTheme={iconTheme}
          showImportDialog={showImportDialog}
          setShowImportDialog={setShowImportDialog}
          handleImportComplete={handleImportComplete}
          toast={toast}
          importPreset={importPreset}
          showExportDialog={showExportDialog}
          setShowExportDialog={setShowExportDialog}
          showImportExportDialog={showImportExportDialog}
          setShowImportExportDialog={setShowImportExportDialog}
          setNodes={setNodes}
          showImportWizard={showImportWizard}
          setShowImportWizard={setShowImportWizard}
          documentFolderOptions={documentFolderOptions}
          showWallixRefreshDialog={showWallixRefreshDialog}
          setShowWallixRefreshDialog={setShowWallixRefreshDialog}
          wallixRefreshNode={wallixRefreshNode}
          handleRefreshWallixComplete={handleRefreshWallixComplete}
          setShowSettingsDialog={setShowSettingsDialog}
        />
      </div>
    </ErrorBoundary>
  );
};

// confirmDialog global con la API unificada appConfirm (salida manual de formularios: menú app)
if (typeof window !== 'undefined') {
  window.confirmDialog = (options) => appConfirm(options);
}

export default App;
