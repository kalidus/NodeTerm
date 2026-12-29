import { useState, useRef, useCallback, useEffect } from 'react';
import connectionStore, { helpers as connectionHelpers, sidebarFolderFavoriteFromNode } from '../utils/connectionStore';
import localStorageSyncService from '../services/LocalStorageSyncService';
import { STORAGE_KEYS, GROUP_KEYS } from '../utils/constants';
import { MAX_SPLIT_PANES } from '../utils/splitTreeLayout';
import { writeText as clipboardWriteText } from '../utils/clipboard';
import { vaultPayloadsEquivalent } from '../shared/vault-blob-encoding';
import { setVaultEncryptedItem } from '../shared/vault-write';
import { findVaultIdForNode, isVaultRoot } from '../shared/vault-connection-trees';
import { isMultiVaultEnabled } from '../utils/multiVaultFlag';
import { getActiveConnectionVaultId } from '../utils/activeConnectionVault';
import { notifyLauncherSessionOpened } from '../utils/launcherSidebarBridge';
import { appendTab, placeNewTabInOrder } from '../utils/tabOrder';
import {
  getTopLevelFoldersForNode,
  getSiblingFoldersForNode
} from '../utils/duplicateSidebarConnection';
import { translate } from '../i18n/translate';

const DUPLICATE_SIBLING_FLAT_MAX = 20;

function buildDuplicateMenuItems(node, treeNodes, duplicateFn) {
  const topFolders = getTopLevelFoldersForNode(treeNodes, node.key);
  const siblings = getSiblingFoldersForNode(treeNodes, node.key);
  const showFlatSiblings = siblings.length > 0 && siblings.length <= DUPLICATE_SIBLING_FLAT_MAX;

  // Si listamos hermanas en plano, la principal que las contiene no debe repetirlas en flyout
  const siblingKeySet = showFlatSiblings ? new Set(siblings.map((s) => s.key)) : null;
  const principalWithListedChildren = showFlatSiblings
    ? topFolders.find((f) => (f.children || []).some((c) => siblingKeySet.has(c.key)))
    : null;

  const folderItems = [];

  if (showFlatSiblings) {
    for (const folder of siblings) {
      folderItems.push({
        label: folder.label,
        icon: 'pi pi-folder',
        command: () => duplicateFn(node, { targetParentKey: folder.key })
      });
    }
    folderItems.push({ separator: true });
    if (principalWithListedChildren) {
      folderItems.push({
        label: translate('session.sidebarMenu.inFolder', { name: principalWithListedChildren.label }),
        icon: 'pi pi-folder',
        command: () => duplicateFn(node, { targetParentKey: principalWithListedChildren.key })
      });
    }
  }

  for (const folder of topFolders) {
    if (principalWithListedChildren && folder.key === principalWithListedChildren.key) {
      continue;
    }
    if (folder.children && folder.children.length > 0) {
      folderItems.push({
        label: folder.label,
        icon: 'pi pi-folder',
        items: [
          {
            label: translate('session.sidebarMenu.inFolder', { name: folder.label }),
            icon: 'pi pi-folder',
            command: () => duplicateFn(node, { targetParentKey: folder.key })
          },
          { separator: true },
          ...folder.children.map((child) => ({
            label: child.label,
            icon: 'pi pi-folder',
            command: () => duplicateFn(node, { targetParentKey: child.key })
          }))
        ]
      });
    } else {
      folderItems.push({
        label: folder.label,
        icon: 'pi pi-folder',
        command: () => duplicateFn(node, { targetParentKey: folder.key })
      });
    }
  }

  return {
    label: translate('session.sidebarMenu.duplicate'),
    icon: 'pi pi-copy',
    items: [
      {
        label: translate('session.sidebarMenu.inThisFolder'),
        icon: 'pi pi-copy',
        command: () => duplicateFn(node)
      },
      { separator: true },
      {
        label: translate('session.sidebarMenu.root'),
        icon: 'pi pi-home',
        command: () => duplicateFn(node, { targetParentKey: null })
      },
      ...(folderItems.length ? [{ separator: true }, ...folderItems] : [])
    ]
  };
}

function normalizeTreeNodes(inputNodes) {
  const seenKeys = new Set();
  let fixedCount = 0;
  let uniqueCounter = 0;
  let changed = false;

  const normalizeNodeList = (nodeList, parentPath = 'root') => {
    if (!Array.isArray(nodeList)) return [];

    return nodeList.map((node, index) => {
      const safeNode = node && typeof node === 'object' ? { ...node } : {};
      const fallbackKey = `node_${parentPath}_${index}`;
      const candidateKey = safeNode.key != null ? String(safeNode.key) : fallbackKey;

      let uniqueKey = candidateKey;
      if (!candidateKey || seenKeys.has(candidateKey)) {
        uniqueCounter += 1;
        uniqueKey = `${fallbackKey}__dedup_${uniqueCounter}`;
        fixedCount += 1;
        changed = true;
      }

      seenKeys.add(uniqueKey);
      if (safeNode.key !== uniqueKey) {
        safeNode.key = uniqueKey;
        changed = true;
      }

      if (safeNode.uid == null || safeNode.uid === '') {
        safeNode.uid = uniqueKey;
        changed = true;
      }

      if (Array.isArray(safeNode.children)) {
        safeNode.children = normalizeNodeList(safeNode.children, `${parentPath}_${index}`);
      }

      if (safeNode.droppable && !Array.isArray(safeNode.children)) {
        safeNode.children = [];
        changed = true;
      }

      // Compatibilidad con datos legacy/importados:
      // si un nodo trae hijos pero no marca "droppable", tratarlo como carpeta.
      if (Array.isArray(safeNode.children) && safeNode.children.length > 0 && !safeNode.droppable) {
        safeNode.droppable = true;
        changed = true;
      }

      if (safeNode.droppable) {
        if (safeNode.leaf !== false) {
          safeNode.leaf = false;
          changed = true;
        }
      }

      // Evitar conflicto entre estado interno del nodo y expandedKeys controlado.
      // En Sidebar usamos expandedKeys como única fuente de verdad para expand/collapse.
      if (Object.prototype.hasOwnProperty.call(safeNode, 'expanded')) {
        delete safeNode.expanded;
        changed = true;
      }

      return safeNode;
    });
  };

  const normalized = normalizeNodeList(inputNodes);
  return { normalized, fixedCount, changed };
}

export const useSidebarManagement = (toast, tabManagementProps = {}) => {
  // === ESTADO DEL SIDEBAR ===
  const [nodes, setNodes] = useState(() => {
    // Con vault cifrado el árbol real lo carga App.loadNodes; no parsear la copia legacy en claro.
    if (localStorage.getItem('connections_encrypted')) return [];

    const saved = localStorage.getItem(STORAGE_KEYS.TREE_DATA);

    try {
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      const { normalized, fixedCount } = normalizeTreeNodes(parsed);
      if (fixedCount > 0) {
        console.warn(`[useSidebarManagement] Se normalizaron ${fixedCount} keys duplicadas/inválidas en el árbol`);
      }
      return normalized;
    } catch (error) {
      console.error('Error parsing tree data:', error);
      return [];
    }
  });

  // Ref para el flag de reload externo (evita que Sidebar re-persista datos importados)
  const isExternalReloadRef = useRef(false);

  // Ref para controlar el último mtime conocido del archivo
  const lastKnownMtimeRef = useRef(0);

  // Ref para comparar contenido y evitar re-renders innecesarios
  const lastContentHashRef = useRef(localStorage.getItem(STORAGE_KEYS.TREE_DATA) || '');

  // Ref para evitar que el polling sobrescriba cambios locales recientes que aún no se han persistido
  const lastLocalActionTimeRef = useRef(0);

  // Función para recargar nodos desde localStorage (para multi-instancia tras sync)
  const reloadNodes = useCallback(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.TREE_DATA);
      if (saved) {
        console.log('[useSidebarManagement] Recargando nodos desde localStorage...');
        isExternalReloadRef.current = true;
        const parsed = JSON.parse(saved);
        const { normalized, fixedCount } = normalizeTreeNodes(parsed);
        if (fixedCount > 0) {
          console.warn(`[useSidebarManagement] Se normalizaron ${fixedCount} keys duplicadas/inválidas durante reload`);
        }
        setNodes(normalized);
      }
    } catch (e) {
      console.error('[useSidebarManagement] Error recargando nodos:', e);
    }
  }, []);

  useEffect(() => {
    if (!window.electron?.appdata) return;

    if (window.electron.appdata.getLastModified) {
      window.electron.appdata.getLastModified().then((mtime) => {
        lastKnownMtimeRef.current = mtime;
      });
    }

    const applyRemoteAppData = async () => {
      try {
        if (typeof document !== 'undefined' && document.hidden) return;
        const now = Date.now();
        if (now - lastLocalActionTimeRef.current < 5000) {
          return;
        }

        if (window.electron.appdata.getLastModified) {
          const mtime = await window.electron.appdata.getLastModified();
          if (mtime && mtime <= lastKnownMtimeRef.current) return;
          if (mtime) lastKnownMtimeRef.current = mtime;
        }

        const allData = await window.electron.appdata.getAll();
        if (!allData) return;

        // getAll ya no incluye los blobs del vault (viven en sidecars): pedirlo bajo demanda.
        let remoteEncrypted = allData['connections_encrypted'];
        if (!remoteEncrypted && allData._vaultStamps?.connections_encrypted > 0 && window.electron.appdata.getVault) {
          remoteEncrypted = await window.electron.appdata.getVault('connections_encrypted');
        }
        const remoteJson = allData[STORAGE_KEYS.TREE_DATA];

        if (!remoteEncrypted && !remoteJson) return;

        if (remoteEncrypted) {
          const currentEncrypted = localStorage.getItem('connections_encrypted');
          if (
            remoteEncrypted !== currentEncrypted &&
            !(currentEncrypted && vaultPayloadsEquivalent(currentEncrypted, remoteEncrypted))
          ) {
            const wrote = setVaultEncryptedItem('connections_encrypted', remoteEncrypted);
            if (!wrote.ok) {
              console.error('[useSidebarManagement] Sync vault rechazado:', wrote.reason);
            } else {
              localStorageSyncService.updateCache('connections_encrypted', remoteEncrypted);
              window.dispatchEvent(new CustomEvent('encryption-data-synced'));
            }
          }
        }

        if (remoteJson && remoteJson !== lastContentHashRef.current) {
          lastContentHashRef.current = remoteJson;
          localStorage.setItem(STORAGE_KEYS.TREE_DATA, remoteJson);
          localStorageSyncService.updateCache(STORAGE_KEYS.TREE_DATA, remoteJson);

          if (!remoteEncrypted) {
            isExternalReloadRef.current = true;
            const parsed = JSON.parse(remoteJson);
            const { normalized, fixedCount } = normalizeTreeNodes(parsed);
            if (fixedCount > 0) {
              console.warn(`[useSidebarManagement] Se normalizaron ${fixedCount} keys duplicadas/invalidas en sync`);
            }
            setNodes(normalized);
          }
        }
      } catch (err) {
        console.error('[useSidebarManagement] Error aplicando app-data remoto:', err);
      }
    };

    let unsubscribe = null;
    let fallbackInterval = null;

    if (typeof window.electron.appdata.onChanged === 'function') {
      unsubscribe = window.electron.appdata.onChanged(applyRemoteAppData);
    } else {
      fallbackInterval = setInterval(applyRemoteAppData, 15000);
    }

    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        applyRemoteAppData();
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
      if (fallbackInterval) clearInterval(fallbackInterval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // Función para actualizar hash localmente (llamada por Sidebar cuando guarda)
  const updateTreeHash = useCallback((jsonStr) => {
    lastContentHashRef.current = jsonStr;
    lastLocalActionTimeRef.current = Date.now(); // Bloquea polling externo por unos segundos
  }, []);

  const [selectedNode, setSelectedNode] = useState(null);
  const [selectedNodeKey, setSelectedNodeKey] = useState(null);
  const [isGeneralTreeMenu, setIsGeneralTreeMenu] = useState(false);

  const [sidebarFilter, setSidebarFilter] = useState('');

  // === ESTADO DE EXPANSIÓN (Sincronizado) ===
  const [expandedKeys, setExpandedKeys] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.EXPANDED_KEYS);
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });

  const lastExpandedKeysHashRef = useRef(localStorage.getItem(STORAGE_KEYS.EXPANDED_KEYS) || '');
  const isExternalExpandedKeysReloadRef = useRef(false);
  const expandedKeysReloadHandleRef = useRef(null); // idle callback id o timeout id

  // Escuchar eventos de sincronización para actualizar expandedKeys
  useEffect(() => {
    const handleSettingsUpdate = (event) => {
      // Si el evento viene del sync service o es storage event
      if (event.detail?.source === 'sync' || event.key === STORAGE_KEYS.EXPANDED_KEYS) {
        try {
          const remoteExpanded = localStorage.getItem(STORAGE_KEYS.EXPANDED_KEYS);
          if (remoteExpanded && remoteExpanded !== lastExpandedKeysHashRef.current) {
            // console.log('[Sidebar] 📥 Reloading expanded keys from sync');
            lastExpandedKeysHashRef.current = remoteExpanded;
            isExternalExpandedKeysReloadRef.current = true;

            // Cancelar un reload pendiente para evitar trabajo repetido
            if (expandedKeysReloadHandleRef.current) {
              try {
                if (typeof window !== 'undefined' && typeof window.cancelIdleCallback === 'function') {
                  window.cancelIdleCallback(expandedKeysReloadHandleRef.current);
                } else {
                  clearTimeout(expandedKeysReloadHandleRef.current);
                }
              } catch (_) {
                // noop
              }
              expandedKeysReloadHandleRef.current = null;
            }

            const apply = () => {
              expandedKeysReloadHandleRef.current = null;
              setExpandedKeys(JSON.parse(remoteExpanded));
            };

            // Diferir parsing/setState para no bloquear interacciones (sidebar/tabs/resize)
            if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
              expandedKeysReloadHandleRef.current = window.requestIdleCallback(apply, { timeout: 500 });
            } else {
              expandedKeysReloadHandleRef.current = setTimeout(apply, 0);
            }
          }
        } catch (e) {
          console.error('Error reloading expanded keys', e);
        }
      }
    };

    window.addEventListener('settings-updated', handleSettingsUpdate);
    window.addEventListener('storage', handleSettingsUpdate);

    return () => {
      window.removeEventListener('settings-updated', handleSettingsUpdate);
      window.removeEventListener('storage', handleSettingsUpdate);

      if (expandedKeysReloadHandleRef.current) {
        try {
          if (typeof window !== 'undefined' && typeof window.cancelIdleCallback === 'function') {
            window.cancelIdleCallback(expandedKeysReloadHandleRef.current);
          } else {
            clearTimeout(expandedKeysReloadHandleRef.current);
          }
        } catch (_) {
          // noop
        }
        expandedKeysReloadHandleRef.current = null;
      }
    };
  }, []);

  // Persistencia de expandedKeys
  useEffect(() => {
    if (isExternalExpandedKeysReloadRef.current) {
      isExternalExpandedKeysReloadRef.current = false;
      return;
    }

    const jsonStr = JSON.stringify(expandedKeys);
    if (jsonStr === lastExpandedKeysHashRef.current) return;

    lastExpandedKeysHashRef.current = jsonStr;
    localStorage.setItem(STORAGE_KEYS.EXPANDED_KEYS, jsonStr);
    // Usar updateCache para asegurar que esté disponible para el sync service
    if (localStorageSyncService && localStorageSyncService.updateCache) {
      localStorageSyncService.updateCache(STORAGE_KEYS.EXPANDED_KEYS, jsonStr);
    }
  }, [expandedKeys]);

  // === ESTADO DE EXPANSIÓN GLOBAL ===
  const [allExpanded, setAllExpanded] = useState(false);

  // Auto-saneo en caliente: corrige nodos legacy/duplicados tras cambios locales
  useEffect(() => {
    const { normalized, fixedCount, changed } = normalizeTreeNodes(nodes || []);
    if (!changed) return;

    if (fixedCount > 0) {
      console.warn(`[useSidebarManagement] Auto-normalización aplicada (${fixedCount} keys corregidas)`);
    }

    setNodes(normalized);
  }, [nodes]);

  // Función para expandir o plegar solo las carpetas de primer nivel
  const toggleExpandAll = useCallback(() => {
    if (allExpanded) {
      setExpandedKeys({});
      setAllExpanded(false);
    } else {
      // Solo expandir carpetas de primer nivel
      const newExpandedKeys = {};

      // Solo recorrer los nodos de primer nivel (no recursivo)
      for (const node of nodes || []) {
        if (node.droppable || node.children) {
          newExpandedKeys[node.key] = true;
        }
      }

      setExpandedKeys(newExpandedKeys);
      setAllExpanded(true);
    }
  }, [allExpanded, nodes]);


  // === REFERENCIAS ===
  const sidebarCallbacksRef = useRef({});

  // === FUNCIONES AUXILIARES ===

  // Función para detectar y parsear formato Wallix
  const parseWallixUser = useCallback((userString) => {
    // Formato Wallix: usuario@dominio@servidor:protocolo:usuario_destino
    // Ejemplo: rt01119@default@ESJC-SGCT-NX02P:SSH:rt01119
    const wallixPattern = /^(.+)@(.+)@(.+):(.+):(.+)$/;
    const match = userString.match(wallixPattern);

    if (match) {
      const [, bastionUser, domain, targetServer, protocol, targetUser] = match;
      return {
        isWallix: true,
        bastionUser: userString, // El usuario completo para el bastión
        targetUser: targetUser,
        targetServer: targetServer,
        protocol: protocol,
        domain: domain
      };
    }

    return {
      isWallix: false,
      targetUser: userString
    };
  }, []);

  // === Active connections set for Home hub ===
  const getActiveConnectionIds = useCallback((sshTabs, rdpTabs, guacamoleTabs, fileExplorerTabs) => {
    const result = new Set();

    // Función recursiva para procesar cualquier nodo de pestaña (terminal, explorer, split, etc.)
    const processTabNode = (node) => {
      if (!node) return;

      // 1. Manejar splits (recursivo)
      if (node.type === 'split') {
        processTabNode(node.first);
        processTabNode(node.second);
        // Compatibilidad con formato antiguo si existe
        if (node.leftTerminal) processTabNode(node.leftTerminal);
        if (node.rightTerminal) processTabNode(node.rightTerminal);
        return;
      }

      // 2. Manejar terminales y exploradores (SSH, SFTP, FTP, SCP)
      if (node.type === 'terminal' || node.type === 'ssh' || node.type === 'explorer') {
        const config = node.sshConfig || node.data || node;
        if (!config || (!config.host && !config.hostname && !config.server)) return;

        // Determinar protocolo para buildId
        // Prioridad: protocolo explícito > tipo explorer > ssh por defecto
        let type = config.protocol;
        if (!type) {
          type = node.type === 'explorer' ? 'explorer' : 'ssh';
        }

        const id = connectionHelpers.buildId({
          type,
          host: config.host || config.hostname || config.server,
          username: config.username || config.user,
          port: config.port
        });
        result.add(id);
      }
      // 3. Manejar RDP, VNC y Guacamole genérico
      else if (node.type === 'rdp-guacamole' || node.type === 'rdp' || node.type === 'vnc-guacamole' || node.type === 'vnc' || node.type === 'guacamole') {
        const config = node.rdpConfig || node.config || node.data || node;
        if (!config || (!config.hostname && !config.host && !config.server)) return;

        let type = node.type;
        // Normalizar tipos a los que usa connectionStore/buildId
        if (type === 'rdp' || type === 'guacamole') type = 'rdp-guacamole';
        if (type === 'vnc') type = 'vnc-guacamole';

        const id = connectionHelpers.buildId({
          type: type,
          host: config.hostname || config.host || config.server,
          username: config.username || config.user,
          port: config.port
        });
        result.add(id);
      }
    };

    try {
      if (Array.isArray(sshTabs)) sshTabs.forEach(processTabNode);
      if (Array.isArray(rdpTabs)) rdpTabs.forEach(processTabNode);
      if (Array.isArray(guacamoleTabs)) guacamoleTabs.forEach(processTabNode);
      if (Array.isArray(fileExplorerTabs)) fileExplorerTabs.forEach(processTabNode);
    } catch (e) {
      console.error('[getActiveConnectionIds] Error:', e);
    }

    return result;
  }, []);

  // === Claves de nodos del sidebar con al menos una pestaña abierta ===
  const getOpenSessionNodeKeys = useCallback((sshTabs, rdpTabs, guacamoleTabs, fileExplorerTabs) => {
    const result = new Set();

    const processTabNode = (node) => {
      if (!node) return;

      if (node.type === 'split') {
        processTabNode(node.first);
        processTabNode(node.second);
        if (node.leftTerminal) processTabNode(node.leftTerminal);
        if (node.rightTerminal) processTabNode(node.rightTerminal);
        return;
      }

      if (node.originalKey) {
        result.add(node.originalKey);
      }
    };

    try {
      if (Array.isArray(sshTabs)) sshTabs.forEach(processTabNode);
      if (Array.isArray(rdpTabs)) rdpTabs.forEach(processTabNode);
      if (Array.isArray(guacamoleTabs)) guacamoleTabs.forEach(processTabNode);
      if (Array.isArray(fileExplorerTabs)) fileExplorerTabs.forEach(processTabNode);
    } catch (e) {
      console.error('[getOpenSessionNodeKeys] Error:', e);
    }

    return result;
  }, []);

  // === Función para buscar conexiones en el árbol de nodos ===
  const findAllConnections = useCallback((nodes) => {
    let results = [];
    for (const node of nodes) {
      if (node.data && (node.data.type === 'ssh' || node.data.type === 'rdp' || node.data.type === 'rdp-guacamole')) {
        results.push(node);
      }
      if (node.children && node.children.length > 0) {
        results = results.concat(findAllConnections(node.children));
      }
    }
    return results;
  }, []);

  // === FUNCIONES DE MENÚ CONTEXTUAL ===

  // Función para generar items del menú contextual del árbol
  const getTreeContextMenuItems = useCallback((node) => {
    const {
      activeGroupId, setActiveGroupId, activeTabIndex, setActiveTabIndex,
      setGroupActiveIndices, setSshTabs, setLastOpenedTabKey, setOnCreateActivateTabKey,
      setOpenTabOrder, getFilteredTabs, openFileExplorer, openInSplit, onOpenRdpConnection, onOpenVncConnection
    } = tabManagementProps;
    if (!node) return [];
    const nodeType = (node.data?.type || node.type || '').toLowerCase();
    const hasChildren = Array.isArray(node.children) && node.children.length > 0;
    const isFolder = !!(node.droppable || hasChildren || nodeType === 'folder' || node.isFolder || (node.children !== undefined && !node.data?.type));
    const isSSH = nodeType === 'ssh';
    const isRDP = nodeType === 'rdp' || nodeType === 'rdp-guacamole' || nodeType === 'web-rdp';
    const isVNC = nodeType === 'vnc' || nodeType === 'vnc-guacamole' || nodeType === 'web-vnc';
    const isFileConnection = nodeType === 'sftp' || nodeType === 'ftp' || nodeType === 'scp';
    const isPassword = nodeType === 'password' || nodeType === 'crypto_wallet' || nodeType === 'api_key' || nodeType === 'secure_note' || nodeType === 'secret';
    const isDocument = nodeType === 'document' || nodeType === 'quick-note' || nodeType === 'library-file';
    const isSSHTunnel = nodeType === 'ssh-tunnel';
    const isFavShortcut = !!(node.isFavoriteShortcut || node.favoriteId);
    const isProjection = !!node.isFavoriteProjection;
    const items = [];

    // Carpeta anidada dentro de una carpeta favorita: solo ocultar de esa proyección.
    if (node.isFavoriteFolderProjection) {
      const parentFavoriteId = node.parentFavoriteId;
      const sourceKey = node.sourceKey;
      items.push({
        label: translate('session.sidebarMenu.openGroup'),
        icon: 'pi pi-play',
        command: () => {
          sidebarCallbacksRef.current?.launchFavoriteFolder?.(node);
        }
      });
      if (parentFavoriteId && sourceKey != null) {
        items.push({
          label: translate('session.sidebarMenu.removeFavorite'),
          icon: 'pi pi-star-fill',
          command: () => {
            connectionStore.removeProjectedChildFromFavorites(parentFavoriteId, sourceKey);
          }
        });
      }
      return items;
    }

    if (node.isFavoriteFolderShortcut || node.data?.type === 'sidebar-folder') {
      const favId = node.favoriteId || node.data?.id;
      items.push({
        label: translate('session.sidebarMenu.openGroup'),
        icon: 'pi pi-play',
        command: () => {
          sidebarCallbacksRef.current?.launchFavoriteFolder?.(node);
        }
      });
      items.push({
        label: translate('session.sidebarMenu.removeFavorite'),
        icon: 'pi pi-star-fill',
        command: () => {
          if (favId) connectionStore.removeFavorite(favId);
        }
      });
      return items;
    }

    const pushProjectedRemove = (individualPayload) => {
      items.push({
        label: translate('session.sidebarMenu.removeFavorite'),
        icon: 'pi pi-star-fill',
        command: () => {
          connectionStore.removeProjectedChildFromFavorites(
            node.parentFavoriteId,
            node.sourceKey,
            individualPayload
          );
        }
      });
    };

    const pushIndividualFavoriteToggle = (favoritePayload, existingFavId) => {
      if (isProjection) {
        pushProjectedRemove(favoritePayload);
        return;
      }
      const isFav = !!(
        (existingFavId && connectionStore.isFavorite(existingFavId))
        || (favoritePayload && connectionStore.isFavorite(favoritePayload))
      );
      items.push({
        label: isFav ? translate('session.sidebarMenu.removeFavorite') : translate('session.sidebarMenu.addFavorite'),
        icon: isFav ? 'pi pi-star-fill' : 'pi pi-star',
        command: () => {
          if (isFav && existingFavId) {
            connectionStore.removeFavorite(existingFavId);
            return;
          }
          if (favoritePayload) connectionStore.toggleFavorite(favoritePayload);
        }
      });
    };

    if ((isFavShortcut || isProjection) && (isPassword || isDocument)) {
      const favId = node.favoriteId || node.data?.id;
      const openKey = node.sourceKey || node.favoriteId || node.data?.id;
      const label = node.label || node.name || node.data?.name || '';

      items.push({
        label: nodeType === 'library-file' ? translate('session.sidebarMenu.open') : (isDocument ? translate('session.sidebarMenu.openNote') : translate('session.sidebarMenu.open')),
        icon: 'pi pi-external-link',
        command: () => {
          if (nodeType === 'library-file') {
            window.dispatchEvent(new CustomEvent('open-library-file-tab', {
              detail: {
                key: openKey,
                label,
                data: node.data || {}
              }
            }));
            return;
          }
          if (isDocument) {
            window.dispatchEvent(new CustomEvent('open-document-tab', {
              detail: {
                key: openKey,
                label,
                data: node.data || {}
              }
            }));
            return;
          }
          window.dispatchEvent(new CustomEvent('open-password-tab', {
            detail: {
              key: openKey,
              label,
              title: label,
              type: nodeType,
              mode: 'permanent',
              ...(node.data || {}),
              id: openKey
            }
          }));
        }
      });

      if (isPassword && node.data?.password) {
        items.push({
          label: translate('session.sidebarMenu.copyPassword'),
          icon: 'pi pi-key',
          command: async () => {
            try {
              await clipboardWriteText(node.data.password);
              if (window.toast?.current?.show) {
                window.toast.current.show({
                  severity: 'success',
                  summary: translate('session.sidebarMenu.copied'),
                  detail: translate('session.sidebarMenu.passwordCopied'),
                  life: 1500
                });
              }
            } catch (error) {
              console.error('Error copiando contraseña:', error);
            }
          }
        });
      }

      if (nodeType !== 'library-file') {
        const secretFavorite = {
          id: openKey,
          type: nodeType || (isDocument ? 'document' : 'password'),
          name: label,
          vaultId: node.data?.vaultId
        };
        pushIndividualFavoriteToggle(secretFavorite, isProjection ? undefined : favId);
      } else if (isProjection) {
        pushProjectedRemove(null);
      }
      if (!isProjection) {
        items.push({
          label: translate('session.sidebarMenu.delete'),
          icon: 'pi pi-trash',
          command: () => {
            if (favId) {
              connectionStore.removeFavorite(favId);
              return;
            }
            if (sidebarCallbacksRef.current?.deleteNode) {
              sidebarCallbacksRef.current.deleteNode(node.key, node.label);
            }
          }
        });
      }
      return items;
    }

    if (isSSH) {
      items.push({
        label: translate('session.sidebarMenu.openTerminal'),
        icon: 'pi pi-desktop',
        command: () => {
          notifyLauncherSessionOpened();
          if (activeGroupId !== null) {
            const currentGroupKey = activeGroupId || 'no-group';
            setGroupActiveIndices(prev => ({
              ...prev,
              [currentGroupKey]: activeTabIndex
            }));
            setActiveGroupId(null);
          }
          setSshTabs(prevTabs => {
            const tabId = `${node.key}_${Date.now()}`;
            const sshConfig = {
              host: node.data?.useBastionWallix ? node.data?.targetServer : (node.data?.host || ''),
              username: node.data?.user || '',
              password: node.data?.password || '',
              port: node.data?.port || 22,
              originalKey: node.key,
              vaultId: getActiveConnectionVaultId() || findVaultIdForNode(nodes, node.key),
              name: node.label,
              useBastionWallix: node.data?.useBastionWallix || false,
              bastionHost: node.data?.bastionHost || '',
              bastionUser: node.data?.bastionUser || '',
              x11Forwarding: node.data?.x11Forwarding || false,
              agentForwarding: node.data?.agentForwarding || false,
              autoRecording: node.data?.autoRecording || false,
              proxyJumpEnabled: node.data?.proxyJumpEnabled || false,
              jumpHost: node.data?.jumpHost || '',
              jumpPort: node.data?.jumpPort || 22,
              jumpUser: node.data?.jumpUser || '',
              jumpAuthMethod: node.data?.jumpAuthMethod || 'password',
              jumpPassword: node.data?.jumpPassword || '',
              jumpPrivateKey: node.data?.jumpPrivateKey || '',
              hostKeyPolicy: node.data?.hostKeyPolicy || 'warn_new',
              legacyCompatibility: !!node.data?.legacyCompatibility
            };
            const newTab = {
              key: tabId,
              label: node.label,
              originalKey: node.key,
              vaultId: sshConfig.vaultId,
              sshConfig: sshConfig,
              type: 'terminal',
              createdAt: Date.now(),
              groupId: null
            };
            const filtered = typeof getFilteredTabs === 'function' ? getFilteredTabs() : [];
            placeNewTabInOrder({
              tabId,
              activeTab: filtered?.[activeTabIndex],
              setOpenTabOrder,
              setLastOpenedTabKey,
              setOnCreateActivateTabKey
            });
            return appendTab(prevTabs, newTab);
          });
        }
      });

      // Opción de explorador de archivos
      items.push({
        label: translate('session.sidebarMenu.openExplorer'),
        icon: 'pi pi-folder-open',
        command: () => {
          notifyLauncherSessionOpened();
          openFileExplorer(node);
        }
      });

      // Opción de auditoría de sesiones
      items.push({
        label: '📼 ' + translate('session.sidebarMenu.audit'),
        icon: 'pi pi-video',
        command: () => {
          // Crear tab de auditoría
          if (activeGroupId !== null) {
            const currentGroupKey = activeGroupId || 'no-group';
            setGroupActiveIndices(prev => ({
              ...prev,
              [currentGroupKey]: activeTabIndex
            }));
            setActiveGroupId(null);
          }

          setSshTabs(prevTabs => {
            const tabId = `audit_${node.key}_${Date.now()}`;
            const connectionInfo = {
              host: node.data?.useBastionWallix ? node.data?.targetServer : (node.data?.host || ''),
              username: node.data?.user || '',
              port: node.data?.port || 22,
              name: node.label
            };

            const newTab = {
              key: tabId,
              label: `📼 ${node.label}`,
              originalKey: node.key,
              type: 'audit',
              connectionInfo: connectionInfo,
              createdAt: Date.now(),
              groupId: null
            };

            const filtered = typeof getFilteredTabs === 'function' ? getFilteredTabs() : [];
            placeNewTabInOrder({
              tabId,
              activeTab: filtered?.[activeTabIndex],
              setOpenTabOrder,
              setLastOpenedTabKey,
              setOnCreateActivateTabKey
            });
            return appendTab(prevTabs, newTab);
          });
        }
      });

      if (isProjection) {
        try {
          const connection = connectionHelpers.fromSidebarNode({
            ...node,
            key: node.sourceKey || node.key
          });
          pushProjectedRemove(connection || null);
        } catch (_) {
          pushProjectedRemove(null);
        }
      } else {
        items.push({
          label: translate('session.sidebarMenu.toggleFavorite'),
          icon: 'pi pi-star',
          command: () => {
            try {
              const connection = {
                type: 'ssh',
                name: node.label,
                host: node.data?.useBastionWallix ? node.data?.targetServer : (node.data?.host || ''),
                username: node.data?.user || '',
                port: node.data?.port || 22,
                password: node.data?.password || ''
              };
              // Emitir evento para que el ConnectionHistory muestre el selector de grupos
              window.dispatchEvent(new CustomEvent('request-add-favorite-with-groups', {
                detail: { connection }
              }));
            } catch (e) { /* noop */ }
          }
        });
      }


      // Función helper para contar terminales en árbol
      const countTerminalsInTab = (tab) => {
        if (tab.type === 'terminal') return 1;
        if (tab.type === 'split') {
          const countInNode = (node) => {
            if (!node) return 0;
            if (node.type === 'terminal') return 1;
            if (node.type === 'split') {
              return countInNode(node.first) + countInNode(node.second);
            }
            return 0;
          };
          return countInNode(tab);
        }
        return 0;
      };

      const splitIsLocal = (node) => {
        if (!node) return false;
        if (node.local || node.ptyChannel || (node.terminalType && !node.sshConfig)) return true;
        if (node.first || node.second) return splitIsLocal(node.first) || splitIsLocal(node.second);
        return false;
      };

      // Submenu para abrir en split: solo pestañas SSH por debajo del tope
      const filteredTabsList = typeof getFilteredTabs === 'function' ? getFilteredTabs() : [];
      const sshTabsFiltered = (Array.isArray(filteredTabsList) ? filteredTabsList : []).filter(tab => {
        if (tab.type === 'terminal') return true;
        if (tab.type === 'split') {
          if (splitIsLocal(tab)) return false;
          const count = countTerminalsInTab(tab);
          return count < MAX_SPLIT_PANES;
        }
        return false;
      });

      if (sshTabsFiltered.length > 0) {
        items.push({
          label: translate('session.sidebarMenu.openInSplit'),
          icon: 'pi pi-window-maximize',
          items: sshTabsFiltered.map(tab => {
            const termCount = countTerminalsInTab(tab);
            const isFirstSplit = tab.type === 'terminal';
            const isThirdSplit = tab.type === 'split' && termCount === 2;
            const isFourthSplit = tab.type === 'split' && termCount === 3;

            // Si es el 3er split (ya hay 2 terminales) o 4to split (ya hay 3 terminales), abrir automáticamente sin preguntar
            if (isThirdSplit || isFourthSplit) {
              return {
                label: `${tab.label} (${termCount}/${MAX_SPLIT_PANES})`,
                icon: 'pi pi-window-maximize',
                command: () => {
                  notifyLauncherSessionOpened();
                  openInSplit(node, tab, 'vertical');
                }
              };
            }

            // Si es el primer split (pestaña tipo 'terminal'), mostrar opciones vertical/horizontal
            if (isFirstSplit) {
              return {
                label: `${tab.label}`,
                icon: 'pi pi-desktop',
                items: [
                  {
                    label: translate('session.sidebarMenu.splitVertical'),
                    icon: 'pi pi-arrows-v',
                    command: () => {
                      notifyLauncherSessionOpened();
                      openInSplit(node, tab, 'vertical');
                    }
                  },
                  {
                    label: translate('session.sidebarMenu.splitHorizontal'),
                    icon: 'pi pi-arrows-h',
                    command: () => {
                      notifyLauncherSessionOpened();
                      openInSplit(node, tab, 'horizontal');
                    }
                  }
                ]
              };
            }

            // Para otros casos (split existente con 1 terminal), mostrar opciones
            return {
              label: `${tab.label} (${termCount}/${MAX_SPLIT_PANES})`,
              icon: 'pi pi-window-maximize',
              items: [
                {
                  label: translate('session.sidebarMenu.splitVertical'),
                  icon: 'pi pi-arrows-v',
                  command: () => {
                    notifyLauncherSessionOpened();
                    openInSplit(node, tab, 'vertical');
                  }
                },
                {
                  label: translate('session.sidebarMenu.splitHorizontal'),
                  icon: 'pi pi-arrows-h',
                  command: () => {
                    notifyLauncherSessionOpened();
                    openInSplit(node, tab, 'horizontal');
                  }
                }
              ]
            };
          })
        });
      }

      // Opción para copiar contraseña
      if (node.data?.password) {
        items.push({
          label: translate('session.sidebarMenu.copyPassword'),
          icon: 'pi pi-key',
          command: async () => {
            try {
              await clipboardWriteText(node.data.password);
              // Mostrar toast de confirmación
              if (window.toast?.current?.show) {
                window.toast.current.show({
                  severity: 'success',
                  summary: translate('session.sidebarMenu.copied'),
                  detail: translate('session.sidebarMenu.passwordCopied'),
                  life: 1500
                });
              }
            } catch (error) {
              console.error('Error copiando contraseña:', error);
              if (window.toast?.current?.show) {
                window.toast.current.show({
                  severity: 'error',
                  summary: 'Error',
                  detail: translate('session.sidebarMenu.copyPasswordFailed'),
                  life: 3000
                });
              }
            }
          }
        });
      }

      items.push({ separator: true });
      items.push(buildDuplicateMenuItems(node, nodes, (n, opts) => {
        sidebarCallbacksRef.current?.duplicateSSH?.(n, opts);
      }));
      items.push({
        label: translate('session.sidebarMenu.forensics'),
        icon: 'pi pi-search',
        command: () => {
          notifyLauncherSessionOpened();
          const d = node.data || {};
          // Se envía solo host/puerto/usuario: las credenciales se piden en la herramienta
          window.dispatchEvent(new CustomEvent('open-forensics-tab', {
            detail: {
              mode: 'reuse',
              target: {
                label: node.label,
                host: d.host || d.hostname,
                port: d.port || 22,
                username: d.user || d.username
              }
            }
          }));
        }
      });
      items.push({
        label: translate('session.sidebarMenu.edit'),
        icon: 'pi pi-pencil',
        command: () => {
          if (sidebarCallbacksRef.current?.editSSH) {
            sidebarCallbacksRef.current.editSSH(node);
          }
        }
      });
      items.push({
        label: translate('session.sidebarMenu.delete'),
        icon: 'pi pi-trash',
        command: () => {
          if (sidebarCallbacksRef.current?.deleteNode) {
            sidebarCallbacksRef.current.deleteNode(node.key, node.label);
          }
        }
      });
    } else if (isRDP) {
      items.push({
        label: translate('session.sidebarMenu.connectRdp'),
        icon: 'pi pi-desktop',
        command: () => {
          notifyLauncherSessionOpened();
          onOpenRdpConnection(node, nodes);
        }
      });
      items.push({
        label: translate('session.sidebarMenu.toggleFavorite'),
        icon: 'pi pi-star',
        command: () => {
          try {
            const connection = {
              type: 'rdp',
              name: node.label,
              host: node.data?.host || node.data?.server || node.data?.hostname,
              username: node.data?.username,
              port: node.data?.port || 3389,
              password: node.data?.password || ''
            };
            window.dispatchEvent(new CustomEvent('request-add-favorite-with-groups', {
              detail: { connection }
            }));
          } catch (e) { /* noop */ }
        }
      });

      // Opción para copiar contraseña en RDP
      if (node.data?.password) {
        items.push({
          label: translate('session.sidebarMenu.copyPassword'),
          icon: 'pi pi-key',
          command: async () => {
            try {
              await clipboardWriteText(node.data.password);
              // Mostrar toast de confirmación
              if (window.toast?.current?.show) {
                window.toast.current.show({
                  severity: 'success',
                  summary: translate('session.sidebarMenu.copied'),
                  detail: translate('session.sidebarMenu.passwordCopied'),
                  life: 1500
                });
              }
            } catch (error) {
              console.error('Error copiando contraseña:', error);
              if (window.toast?.current?.show) {
                window.toast.current.show({
                  severity: 'error',
                  summary: 'Error',
                  detail: translate('session.sidebarMenu.copyPasswordFailed'),
                  life: 3000
                });
              }
            }
          }
        });
      }

      items.push({ separator: true });
      items.push(buildDuplicateMenuItems(node, nodes, (n, opts) => {
        sidebarCallbacksRef.current?.duplicateRDP?.(n, opts);
      }));
      items.push({
        label: translate('session.sidebarMenu.edit'),
        icon: 'pi pi-pencil',
        command: () => {
          if (sidebarCallbacksRef.current?.editRDP) {
            sidebarCallbacksRef.current.editRDP(node);
          }
        }
      });
      items.push({
        label: translate('session.sidebarMenu.delete'),
        icon: 'pi pi-trash',
        command: () => {
          if (sidebarCallbacksRef.current?.deleteNode) {
            sidebarCallbacksRef.current.deleteNode(node.key, node.label);
          }
        }
      });
    } else if (isVNC) {
      items.push({
        label: translate('session.sidebarMenu.connectVnc'),
        icon: 'pi pi-desktop',
        command: () => {
          notifyLauncherSessionOpened();
          onOpenVncConnection(node, nodes);
        }
      });
      items.push({
        label: translate('session.sidebarMenu.toggleFavorite'),
        icon: 'pi pi-star',
        command: () => {
          try {
            const connection = {
              type: 'vnc',
              name: node.label,
              host: node.data?.host || node.data?.server || node.data?.hostname,
              port: node.data?.port || 5900,
              password: node.data?.password || ''
            };
            window.dispatchEvent(new CustomEvent('request-add-favorite-with-groups', {
              detail: { connection }
            }));
          } catch (e) { /* noop */ }
        }
      });

      // Opción para copiar contraseña en VNC
      if (node.data?.password) {
        items.push({
          label: translate('session.sidebarMenu.copyPassword'),
          icon: 'pi pi-key',
          command: async () => {
            try {
              await clipboardWriteText(node.data.password);
              // Mostrar toast de confirmación
              if (window.toast?.current?.show) {
                window.toast.current.show({
                  severity: 'success',
                  summary: translate('session.sidebarMenu.copied'),
                  detail: translate('session.sidebarMenu.passwordCopied'),
                  life: 1500
                });
              }
            } catch (error) {
              console.error('Error copiando contraseña:', error);
              if (window.toast?.current?.show) {
                window.toast.current.show({
                  severity: 'error',
                  summary: 'Error',
                  detail: translate('session.sidebarMenu.copyPasswordFailed'),
                  life: 3000
                });
              }
            }
          }
        });
      }

      items.push({ separator: true });
      items.push(buildDuplicateMenuItems(node, nodes, (n, opts) => {
        sidebarCallbacksRef.current?.duplicateVNC?.(n, opts);
      }));
      items.push({
        label: translate('session.sidebarMenu.edit'),
        icon: 'pi pi-pencil',
        command: () => {
          if (sidebarCallbacksRef.current?.editVNC) {
            sidebarCallbacksRef.current.editVNC(node);
          }
        }
      });
      items.push({
        label: translate('session.sidebarMenu.delete'),
        icon: 'pi pi-trash',
        command: () => {
          if (sidebarCallbacksRef.current?.deleteNode) {
            sidebarCallbacksRef.current.deleteNode(node.key, node.label);
          }
        }
      });
    } else if (isFileConnection) {
      const protocol = node.data?.protocol || node.data?.type || 'sftp';
      const protocolLabel = protocol.toUpperCase();

      items.push({
        label: translate('session.sidebarMenu.openExplorerProtocol', { protocol: protocolLabel }),
        icon: 'pi pi-folder-open',
        command: () => {
          notifyLauncherSessionOpened();
          if (activeGroupId !== null) {
            const currentGroupKey = activeGroupId || 'no-group';
            setGroupActiveIndices(prev => ({
              ...prev,
              [currentGroupKey]: activeTabIndex
            }));
            setActiveGroupId(null);
          }
          openFileExplorer(node);
        }
      });

      items.push({
        label: translate('session.sidebarMenu.toggleFavorite'),
        icon: 'pi pi-star',
        command: () => {
          try {
            const connection = {
              type: protocol,
              name: node.label,
              host: node.data?.host,
              username: node.data?.username || node.data?.user,
              port: node.data?.port || (protocol === 'ftp' ? 21 : 22),
              password: node.data?.password || ''
            };
            window.dispatchEvent(new CustomEvent('request-add-favorite-with-groups', {
              detail: { connection }
            }));
          } catch (e) { /* noop */ }
        }
      });

      items.push({ separator: true });
      items.push({
        label: translate('session.sidebarMenu.edit'),
        icon: 'pi pi-pencil',
        command: () => {
          if (sidebarCallbacksRef.current?.editFileConnection) {
            sidebarCallbacksRef.current.editFileConnection(node);
          }
        }
      });
      items.push({
        label: translate('session.sidebarMenu.delete'),
        icon: 'pi pi-trash',
        command: () => {
          if (sidebarCallbacksRef.current?.deleteNode) {
            sidebarCallbacksRef.current.deleteNode(node.key, node.label);
          }
        }
      });
    } else if (isPassword) {
      // Opción para copiar contraseña en conexiones de tipo password
      if (node.data?.password) {
        items.push({
          label: translate('session.sidebarMenu.copyPassword'),
          icon: 'pi pi-key',
          command: async () => {
            try {
              await clipboardWriteText(node.data.password);
              // Mostrar toast de confirmación
              if (window.toast?.current?.show) {
                window.toast.current.show({
                  severity: 'success',
                  summary: translate('session.sidebarMenu.copied'),
                  detail: translate('session.sidebarMenu.passwordCopied'),
                  life: 1500
                });
              }
            } catch (error) {
              console.error('Error copiando contraseña:', error);
              if (window.toast?.current?.show) {
                window.toast.current.show({
                  severity: 'error',
                  summary: 'Error',
                  detail: translate('session.sidebarMenu.copyPasswordFailed'),
                  life: 3000
                });
              }
            }
          }
        });
      }

      items.push({
        label: translate('session.sidebarMenu.delete'),
        icon: 'pi pi-trash',
        command: () => {
          if (sidebarCallbacksRef.current?.deleteNode) {
            sidebarCallbacksRef.current.deleteNode(node.key, node.label);
          }
        }
      });
    } else if (isSSHTunnel) {
      // Abrir túnel
      items.push({
        label: translate('session.sidebarMenu.openTunnel'),
        icon: 'pi pi-share-alt',
        command: () => {
          notifyLauncherSessionOpened();
          if (sidebarCallbacksRef.current?.openSSHTunnel) {
            sidebarCallbacksRef.current.openSSHTunnel(node, nodes);
          }
        }
      });


      items.push({
        label: translate('session.sidebarMenu.toggleFavorite'),
        icon: 'pi pi-star',
        command: () => {
          try {
            const connection = {
              type: 'ssh-tunnel',
              name: node.label,
              tunnelType: node.data?.tunnelType,
              sshHost: node.data?.sshHost,
              sshPort: node.data?.sshPort || 22,
              sshUser: node.data?.sshUser,
              sshPassword: node.data?.sshPassword || '',
              authType: node.data?.authType || 'password',
              privateKeyPath: node.data?.privateKeyPath || '',
              passphrase: node.data?.passphrase || '',
              localHost: node.data?.localHost || '127.0.0.1',
              localPort: node.data?.localPort || 0,
              remoteHost: node.data?.remoteHost || '',
              remotePort: node.data?.remotePort || 0,
              bindHost: node.data?.bindHost || '0.0.0.0'
            };
            window.dispatchEvent(new CustomEvent('request-add-favorite-with-groups', {
              detail: { connection }
            }));
          } catch (e) { /* noop */ }
        }
      });

      if (node.data?.sshPassword) {
        items.push({
          label: translate('session.sidebarMenu.copyPassword'),
          icon: 'pi pi-key',
          command: async () => {
            try {
              await clipboardWriteText(node.data.sshPassword);
              // Mostrar toast de confirmación
              if (window.toast?.current?.show) {
                window.toast.current.show({
                  severity: 'success',
                  summary: translate('session.sidebarMenu.copied'),
                  detail: translate('session.sidebarMenu.passwordCopied'),
                  life: 1500
                });
              }
            } catch (error) {
              console.error('Error copiando contraseña:', error);
              if (window.toast?.current?.show) {
                window.toast.current.show({
                  severity: 'error',
                  summary: 'Error',
                  detail: translate('session.sidebarMenu.copyPasswordFailed'),
                  life: 3000
                });
              }
            }
          }
        });
      }

      items.push({ separator: true });
      items.push(buildDuplicateMenuItems(node, nodes, (n, opts) => {
        sidebarCallbacksRef.current?.duplicateSSHTunnel?.(n, opts);
      }));
      items.push({
        label: translate('session.sidebarMenu.edit'),
        icon: 'pi pi-pencil',
        command: () => {
          if (sidebarCallbacksRef.current?.editSSHTunnel) {
            sidebarCallbacksRef.current.editSSHTunnel(node);
          }
        }
      });
      items.push({
        label: translate('session.sidebarMenu.delete'),
        icon: 'pi pi-trash',
        command: () => {
          if (sidebarCallbacksRef.current?.deleteNode) {
            sidebarCallbacksRef.current.deleteNode(node.key, node.label);
          }
        }
      });
    } else if (isFolder) {
      if (!isVaultRoot(node)) {
        const folderFav = sidebarFolderFavoriteFromNode(
          node,
          'connections',
          findVaultIdForNode(nodes, node.key)
        );
        if (folderFav) {
          const isFav = connectionStore.isFavorite(folderFav);
          items.push({
            label: isFav ? translate('session.sidebarMenu.removeFavorite') : translate('session.sidebarMenu.addFavorite'),
            icon: isFav ? 'pi pi-star-fill' : 'pi pi-star',
            command: () => {
              connectionStore.toggleFavorite(folderFav);
            }
          });
          items.push({ separator: true });
        }
      }
      items.push({
        label: translate('session.sidebarMenu.newConnection'),
        icon: 'pi pi-desktop',
        command: () => {
          if (sidebarCallbacksRef.current?.createSSH) {
            sidebarCallbacksRef.current.createSSH(node.key);
          }
        }
      });
      items.push({ separator: true });
      items.push({
        label: translate('session.sidebarMenu.newFolder'),
        icon: 'pi pi-folder-plus',
        command: () => {
          if (sidebarCallbacksRef.current?.createFolder) {
            sidebarCallbacksRef.current.createFolder(node.key);
          }
        }
      });
      items.push({
        label: translate('session.sidebarMenu.duplicateFolder'),
        icon: 'pi pi-copy',
        command: () => {
          if (sidebarCallbacksRef.current?.duplicateFolder) {
            sidebarCallbacksRef.current.duplicateFolder(node);
          }
        }
      });
      if (node.isFavoriteGroupFolder || node.favoriteGroupId) {
        items.push({
          label: translate('session.sidebarMenu.openGroup'),
          icon: 'pi pi-play',
          command: () => {
            sidebarCallbacksRef.current?.launchFavoriteFolder?.(node);
          }
        });
      }
      items.push({
        label: translate('session.sidebarMenu.editFolder'),
        icon: 'pi pi-pencil',
        command: () => {
          if (sidebarCallbacksRef.current?.editFolder) {
            sidebarCallbacksRef.current.editFolder(node);
          }
        }
      });
      items.push({
        label: translate('session.sidebarMenu.delete'),
        icon: 'pi pi-trash',
        command: () => {
          if (sidebarCallbacksRef.current?.deleteNode) {
            sidebarCallbacksRef.current.deleteNode(node.key, node.label);
          }
        }
      });
    } else {
      // Fallback para cualquier otro tipo de conexión personalizada o no clasificada
      items.push({
        label: translate('session.sidebarMenu.edit'),
        icon: 'pi pi-pencil',
        command: () => {
          if (sidebarCallbacksRef.current?.editSSH) {
            sidebarCallbacksRef.current.editSSH(node);
          }
        }
      });
      items.push({
        label: translate('session.sidebarMenu.delete'),
        icon: 'pi pi-trash',
        command: () => {
          if (sidebarCallbacksRef.current?.deleteNode) {
            sidebarCallbacksRef.current.deleteNode(node.key, node.label);
          }
        }
      });
    }

    // Proyecciones: conservar abrir/conectar/copiar/estrella; quitar editar/eliminar/duplicar del origen.
    if (isProjection) {
      const blockedLabels = new Set([
        translate('session.sidebarMenu.delete'),
        translate('session.sidebarMenu.edit'),
        translate('session.sidebarMenu.duplicate'),
        translate('session.sidebarMenu.editFolder'),
        translate('session.sidebarMenu.duplicateFolder'),
        translate('session.sidebarMenu.newConnection'),
        translate('session.sidebarMenu.newFolder'),
        translate('session.sidebarMenu.forensics'),
        '📼 ' + translate('session.sidebarMenu.audit'),
        translate('session.sidebarMenu.toggleFavorite'),
        translate('session.sidebarMenu.openInSplit')
      ]);
      const safeItems = [];
      for (const item of items) {
        if (item?.separator) {
          if (safeItems.length > 0 && !safeItems[safeItems.length - 1].separator) {
            safeItems.push(item);
          }
          continue;
        }
        if (item?.label && blockedLabels.has(item.label)) continue;
        safeItems.push(item);
      }
      while (safeItems.length > 0 && safeItems[safeItems.length - 1].separator) {
        safeItems.pop();
      }
      const hasStar = safeItems.some((item) => item.label === translate('session.sidebarMenu.removeFavorite'));
      if (!hasStar) {
        let individualPayload = null;
        try {
          individualPayload = connectionHelpers.fromSidebarNode({
            ...node,
            key: node.sourceKey || node.key
          });
        } catch (_) {
          individualPayload = null;
        }
        safeItems.push({
          label: translate('session.sidebarMenu.removeFavorite'),
          icon: 'pi pi-star-fill',
          command: () => {
            connectionStore.removeProjectedChildFromFavorites(
              node.parentFavoriteId,
              node.sourceKey,
              individualPayload
            );
          }
        });
      }
      return safeItems;
    }

    return items;
  }, [tabManagementProps, nodes]);

  // Función para generar items del menú contextual general del árbol
  const getGeneralTreeContextMenuItems = useCallback(() => {
    const items = [
      {
        label: translate('session.sidebarMenu.newFolder'),
        icon: 'pi pi-folder-plus',
        command: () => {
          if (sidebarCallbacksRef.current?.createFolder) {
            sidebarCallbacksRef.current.createFolder(null); // null = crear en raíz
          }
        }
      },
      {
        label: translate('session.sidebarMenu.newConnection'),
        icon: 'pi pi-sitemap',
        command: () => {
          // Abrir diálogo de selección de protocolo o diálogo unificado
          if (sidebarCallbacksRef.current?.showProtocolSelection) {
            sidebarCallbacksRef.current.showProtocolSelection();
          } else {
            window.dispatchEvent(new CustomEvent('open-new-unified-connection-dialog'));
          }
        }
      }
    ];
    if (isMultiVaultEnabled()) {
      items.push({ separator: true });
      items.push({
        label: translate('session.sidebarMenu.newVault'),
        icon: 'pi pi-box',
        command: () => {
          window.dispatchEvent(new CustomEvent('request-create-extra-vault'));
        }
      });
    }
    return items;
  }, []);

  return {
    // Estado
    nodes, setNodes,
    selectedNode, setSelectedNode,
    isGeneralTreeMenu, setIsGeneralTreeMenu,

    // Estado de selección y filtro
    selectedNodeKey, setSelectedNodeKey,
    sidebarFilter, setSidebarFilter,

    // Referencias
    sidebarCallbacksRef,

    // Funciones auxiliares
    parseWallixUser,
    getActiveConnectionIds,
    getOpenSessionNodeKeys,
    findAllConnections,

    // Funciones de menú contextual
    getTreeContextMenuItems,
    getGeneralTreeContextMenuItems,
    reloadNodes,
    isExternalReloadRef,
    updateTreeHash,
    // Expansion exports
    expandedKeys, setExpandedKeys,
    allExpanded, setAllExpanded,
    toggleExpandAll
  };
};
