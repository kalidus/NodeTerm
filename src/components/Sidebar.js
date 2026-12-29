import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo, Suspense } from 'react';
import { Tree } from 'primereact/tree';
import { InputText } from 'primereact/inputtext';
import LibraryAddMenu from './library/LibraryAddMenu';
import SidebarUpdateIndicator from './SidebarUpdateIndicator';
import SidebarAppearanceMenu from './SidebarAppearanceMenu';
import { readSavedVaultLayout, isVaultLayout, VAULT_LAYOUTS } from './vault/vaultLayoutModes';
import { readSavedNotesLayout, isNotesLayout, NOTES_LAYOUTS } from './notes/notesLayoutModes';
import ConnectionsBrowser from './connections/ConnectionsBrowser';
import {
  CONNECTIONS_LAYOUT_STORAGE_KEY,
  CONNECTIONS_LAYOUTS,
  isConnectionsLayout,
  readSavedConnectionsLayout
} from './connections/connectionsLayoutModes';
import { findFolderPath, isConnectionFolder, protocolBadge, protocolRowMeta } from './connections/connectionsBrowse';
import {
  expandNodePath,
  findNodePath,
} from './home/connection-history/utils/connectionHistoryHelpers';
import SidebarQuickSearch from './sidebar/SidebarQuickSearch';
import { iconThemes, ensureIconTheme, onIconThemeLoaded } from '../themes/icon-themes';
import { FolderIconRenderer, FolderIconPresets, resolveFolderPreset } from './FolderIconSelector';
import { SSHIconRenderer, SSHIconPresets } from './SSHIconSelector';
import {
  sessionActionIconThemes,
  getDefaultSessionActionIconTheme,
  newDocumentToolbarIcon,
  ensureSessionActionIconTheme,
  onSessionActionIconThemeLoaded
} from '../themes/session-action-icons';
import ConnectionDetailsPanel from './ConnectionDetailsPanel';
import SidebarIconRail from './SidebarIconRail';
import { TabChunkFallback } from './tabLoaders';

const LazyImportDialog = React.lazy(() => import('./ImportDialog'));
const LazyFolderDialog = React.lazy(() =>
  import('./Dialogs').then((m) => ({ default: m.FolderDialog }))
);
const SIDEBAR_VIEW_LOADERS = {
  passwords: () => import('./PasswordManagerSidebar'),
  documents: () => import('./DocumentsSidebar'),
  localExplorer: () => import('./LocalFileExplorerSidebar'),
  settings: () => import('./SettingsSidebar')
};
const sidebarViewPromises = new Map();

function loadSidebarView(viewMode) {
  const loader = SIDEBAR_VIEW_LOADERS[viewMode];
  if (!loader) return Promise.resolve(null);
  if (!sidebarViewPromises.has(viewMode)) {
    sidebarViewPromises.set(viewMode, loader().catch((err) => {
      sidebarViewPromises.delete(viewMode);
      throw err;
    }));
  }
  return sidebarViewPromises.get(viewMode);
}

function sidebarViewIsReady(viewMode) {
  if (typeof document === 'undefined') return false;
  const root = document.querySelector(`[data-sidebar-view="${viewMode}"]`);
  if (!root) return false;
  if (root.querySelector('.nt-skeleton-group')) return false;
  return (root.textContent || '').trim().length > 0;
}

const LazyPasswordManagerSidebar = React.lazy(() => loadSidebarView('passwords'));
const LazyDocumentsSidebar = React.lazy(() => loadSidebarView('documents'));
const LazyLocalFileExplorerSidebar = React.lazy(() => loadSidebarView('localExplorer'));
const LazySettingsSidebar = React.lazy(() => loadSidebarView('settings'));
import { getFavorites, helpers as connectionHelpers, isFavorite, onUpdate as onFavoritesUpdate, removeFavorite, removeFavoritesForTreeNode, toggleFavorite } from '../utils/connectionStore';
import favoriteGroupsStore from '../utils/favoriteGroupsStore';
import { buildSidebarFontStack } from '../utils/sidebarFontStack';
import { themeManager, applyUiFontColor } from '../utils/themeManager';
import { setSidebarView } from '../utils/sidebarViewBus';
import { getHomeTabActive } from '../utils/homeTabActiveBus';
import { appConfirm } from './ui/AppConfirm';
import {
  FAVORITES_ROOT_KEY,
  applyFavoritesDragDropFromEvent,
  buildFavoritesSidebarTree,
  countFavoriteShortcuts,
  filterFavoritesTree,
  getDefaultFavoritesExpandedKeys,
  getFavoritesTreeDisplayNodes,
  getFavoriteGroupIdFromKey,
  isFavoriteGroupFolderKey,
  isFavoriteGroupFolderNode,
  isFavoriteFolderShortcutNode,
  isFavoriteProjectionNode,
  getFavoriteIdFromShortcutKey,
  isFavoriteShortcutKey,
  isFavoriteShortcutNode,
  isFavoritesRootKey,
  onFavoriteSourceTreesUpdate,
  resolveFavoriteShortcutNode
} from '../utils/favoritesSidebarTree';
import { createAppMenu, createContextMenu } from '../utils/appMenuUtils';
import {
  findNodeInTree,
  isDescendantInFullTree,
  isShowMoreTreeNode,
  isTreeFolderNode,
  moveNodeFromTreeEvent
} from '../utils/treeDragDrop';
import { isVaultRoot } from '../shared/vault-connection-trees';
import {
  createDuplicatedConnectionNode,
  insertDuplicatedNode,
  duplicateErrorToastDetail
} from '../utils/duplicateSidebarConnection';
import { requestNextVaultShrink } from '../utils/vaultAllowShrink';
import { useTranslation } from '../i18n/hooks/useTranslation';
import '../styles/components/tree-themes.css';
import { loadTreeThemesCss } from '../utils/deferredAppStyles';
import SidebarSkeleton from './sidebar/SidebarSkeleton';
import EmptyState from './ui/EmptyState';
import SidebarVaultLocked from './sidebar/SidebarVaultLocked';
import { getCachedIcon, clearSidebarIconCaches } from './sidebar/iconCache';
import {
  modifySVGColors,
  isDefaultThemeColor,
  getThemeDefaultColor
} from './sidebar/svgColorUtils';
import { applySurfaceTint, getSurfaceThemeIcons, getTintedSessionActionIcons } from './sidebar/tintIconSvg';
import { sizeTreeIcon } from './sidebar/sizeTreeIcon';
import { resolveIconTint } from '../utils/iconThemeColor';
import { getRebuiltGeneratedTheme } from '../themes/generatedIconRuntime';
import { useIconColorTick } from '../hooks/useIconColorTick';
import { openAIClientById } from './sidebar/openAIClientTabs';
import { useSidebarTrash } from './sidebar/useSidebarTrash';
import SidebarTrashModal from './sidebar/SidebarTrashModal';
import RemoteFileExplorerSidebar from './sidebar/RemoteFileExplorerSidebar';
import { useSidebarSectionAppearance } from '../hooks/useSidebarSectionAppearance';
import { useTreeDragHoverExpand } from '../hooks/useTreeDragHoverExpand';
import { useTreeDragAutoScroll } from '../hooks/useTreeDragAutoScroll';
import {
  SIDEBAR_APPEARANCE_SECTIONS,
  getSidebarSectionLabel
} from '../utils/sidebarSectionAppearance';

// Helper para loggear setNodes
function logSetNodes(source, nodes) {
  // Log de debug removido para limpiar la consola
  // Log de trace removido para limpiar la consola
  return nodes;
}

function favoriteContextNode(node, nodes) {
  if (!node) return node;
  if (isFavoritesRootKey(node.key) || isFavoriteGroupFolderNode(node) || isFavoriteFolderShortcutNode(node)) {
    return node;
  }
  // Carpetas proyectadas: conservar identidad de proyección (menú seguro, sin resolver a carpeta real).
  if (node.isFavoriteFolderProjection) {
    return node;
  }
  if (isFavoriteShortcutNode(node) || isFavoriteProjectionNode(node)) {
    const resolved = resolveFavoriteShortcutNode(node, nodes) || node;
    const shortcutType = String(node.data?.type || resolved.data?.type || '').toLowerCase();
    const isSecretOrDoc = ['password', 'secret', 'crypto_wallet', 'api_key', 'secure_note', 'document', 'quick-note', 'library-file'].includes(shortcutType);
    const isProjection = isFavoriteProjectionNode(node);
    return {
      ...resolved,
      isFavoriteShortcut: true,
      isFavoriteProjection: isProjection,
      isFavoriteFolderProjection: !!node.isFavoriteFolderProjection,
      isFavoriteFolderShortcut: !!node.isFavoriteFolderShortcut,
      favoriteId: isProjection ? undefined : node.favoriteId,
      parentFavoriteId: node.parentFavoriteId || resolved.parentFavoriteId,
      sourceKey: node.sourceKey || resolved.key,
      source: node.source || resolved.source,
      key: isSecretOrDoc ? (node.sourceKey || resolved.key) : (resolved.key || node.key)
    };
  }
  return node;
}

const Sidebar = React.memo(({
  isLoading = false,
  nodes,
  setNodes,
  sidebarCollapsed: sidebarCollapsedProp,
  setSidebarCollapsed: setSidebarCollapsedProp,
  allExpanded,
  toggleExpandAll,
  expandedKeys,
  setExpandedKeys,
  setShowCreateGroupDialog,
  setShowSettingsDialog,
  showUnifiedConnectionDialog,
  setShowUnifiedConnectionDialog,

  iconTheme,
  setIconTheme,
  iconSize = 20,
  setIconSize,
  folderIconSize = 20,
  connectionIconSize = 20,
  explorerFont,
  setExplorerFont,
  explorerFontSize = 14,
  setExplorerFontSize,
  explorerFontColor,
  setExplorerFontColor,
  uiTheme = 'Light',
  showToast, // callback opcional para mostrar toast global
  confirmDialog, // callback para mostrar diálogo de confirmación
  onOpenSSHConnection, // nuevo prop para doble click en SSH
  onOpenVncConnection, // nuevo prop para doble click en VNC
  onNodeContextMenu, // handler del menú contextual de nodos
  onTreeAreaContextMenu, // handler del menú contextual del área del árbol
  hideContextMenu, // función para cerrar el menú contextual
  sidebarCallbacksRef, // ref para registrar callbacks del menú contextual
  selectedNodeKey, // estado de selección del hook
  setSelectedNodeKey, // setter de selección del hook

  // Props para conexiones (estado de formularios SSH/RDP vive en App/diálogos)
  openEditSSHDialog,

  // Encriptación
  masterKey,
  secureStorage,
  vaultLocked = false,


  // Filtro de búsqueda desde TitleBar
  sidebarFilter = '',

  // Tema del árbol
  treeTheme = 'cursorCompact',
  setTreeTheme,

  // Tema de iconos de acción
  sessionActionIconTheme = 'modern',
  setSessionActionIconTheme,

  // Callbacks para diálogos de importar/exportar
  onShowImportDialog,
  onShowExportDialog,
  onShowImportExportDialog,
  onShowImportWizard,
  isExternalReloadRef, // Nuevo prop para control de polling sync
  updateTreeHash,      // Nuevo prop para actualizar hash tras cambios locales
  onOpenWallixRefresh,  // callback para refrescar carpetas importadas de Wallix
  openSessionNodeKeys = new Set(),
  isTransitioningSidebar = false,
  onSyncActiveEditTab,
  activeSshSession = null,
  embedded = false,
  onSessionOpened
}) => {
  // Hook de internacionalización
  const { t } = useTranslation('common');
  const { t: tHome } = useTranslation('home');
  const { t: tNotes } = useTranslation('notes');
  const { t: tVault } = useTranslation('vault');
  const iconColorTick = useIconColorTick();
  const sectionAppearance = useSidebarSectionAppearance({ treeTheme, iconTheme });
  const noopSetSidebarCollapsed = useCallback(() => {}, []);
  const sidebarCollapsed = embedded ? false : sidebarCollapsedProp;
  const setSidebarCollapsed = embedded ? noopSetSidebarCollapsed : setSidebarCollapsedProp;

  // Limpiar caché de iconos cuando cambian temas o tamaños de iconos para evitar fugas de memoria o iconos obsoletos
  useEffect(() => {
    clearSidebarIconCaches();
  }, [sectionAppearance.resolve, folderIconSize, connectionIconSize, iconColorTick]);

  // Lazy icon packs: ensure each section's theme chunk, then re-render trees when it arrives
  const [iconThemePackVersion, setIconThemePackVersion] = useState(0);
  useEffect(() => {
    SIDEBAR_APPEARANCE_SECTIONS.forEach((sectionId) => {
      ensureIconTheme(sectionAppearance.resolve(sectionId).iconTheme);
    });
  }, [sectionAppearance.resolve]);
  useEffect(() => {
    return onIconThemeLoaded((id) => {
      const wanted = SIDEBAR_APPEARANCE_SECTIONS.map((sectionId) => (
        (sectionAppearance.resolve(sectionId).iconTheme || 'nord').toLowerCase()
      ));
      if (!wanted.includes(id.toLowerCase())) return;
      clearSidebarIconCaches();
      setIconThemePackVersion((v) => v + 1);
    });
  }, [sectionAppearance.resolve]);
  void iconThemePackVersion;

  const [sessionActionPackVersion, setSessionActionPackVersion] = useState(0);
  useEffect(() => {
    ensureSessionActionIconTheme(sessionActionIconTheme);
  }, [sessionActionIconTheme]);
  useEffect(() => {
    return onSessionActionIconThemeLoaded((id) => {
      if ((sessionActionIconTheme || 'modern') !== id) return;
      setSessionActionPackVersion((v) => v + 1);
    });
  }, [sessionActionIconTheme]);
  void sessionActionPackVersion;



  // Estado para diálogos
  const [showFolderDialog, setShowFolderDialog] = useState(false);

  // ── Papelera de conexiones ──────────────────────────────────────────────────
  const {
    showTrashModal,
    setShowTrashModal,
    trashedConnections,
    trashConfirm,
    setTrashConfirm,
    moveToTrash,
    restoreFromTrash,
    deleteFromTrashPermanently,
    emptyTrash,
    executeTrashConfirm,
    closeTrashModal,
  } = useSidebarTrash({ setNodes, showToast });
  // ────────────────────────────────────────────────────────────────────────────

  // Estado para modo de visualización (conexiones, passwords, localExplorer, tools)
  const [viewMode, setViewMode] = useState('connections'); // 'connections' | 'passwords' | 'documents' | 'localExplorer' | 'tools' | 'settings'
  const sidebarViewRequestRef = useRef(0);
  const [showFavoritesView, setShowFavoritesView] = useState(false);
  const [connectionsLayout, setConnectionsLayout] = useState(readSavedConnectionsLayout);
  const [connectionsBrowseStack, setConnectionsBrowseStack] = useState([]);
  const [connectionsPane, setConnectionsPane] = useState('tree');
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const quickSearchBtnRef = useRef(null);
  const pendingRevealKeyRef = useRef(null);
  const explorerDismissedRef = useRef(false);
  const seenSshTabIdsRef = useRef(new Set());
  const remotePathMemoryRef = useRef(new Map());
  const activeSshTabId = activeSshSession?.tabId ? String(activeSshSession.tabId) : null;
  const activeSshConnected = !!activeSshSession?.connected;
  const activeSshStatus = activeSshSession?.status || null;
  const [autoSwitchRemoteExplorer, setAutoSwitchRemoteExplorer] = useState(() => {
    try {
      return localStorage.getItem('nodeterm_auto_switch_remote_explorer') !== 'false';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const handleSettingChange = (e) => {
      if (typeof e?.detail === 'boolean') {
        setAutoSwitchRemoteExplorer(e.detail);
      } else {
        try {
          setAutoSwitchRemoteExplorer(localStorage.getItem('nodeterm_auto_switch_remote_explorer') !== 'false');
        } catch {}
      }
    };
    const handleStorage = (e) => {
      if (e.key === 'nodeterm_auto_switch_remote_explorer') {
        setAutoSwitchRemoteExplorer(e.newValue !== 'false');
      }
    };
    window.addEventListener('nodeterm-auto-switch-remote-explorer-changed', handleSettingChange);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('nodeterm-auto-switch-remote-explorer-changed', handleSettingChange);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  useEffect(() => {
    // En el launcher embebido nunca se cambia al explorador remoto
    if (embedded) {
      setConnectionsPane('tree');
      return;
    }
    if (showFavoritesView || viewMode !== 'connections') return;

    if (!activeSshTabId) {
      setConnectionsPane('tree');
      return;
    }

    const failed = activeSshStatus === 'error' || activeSshStatus === 'disconnected';
    if (failed || !activeSshConnected) {
      // connecting / error / disconnected: árbol (no explorar a medias)
      setConnectionsPane('tree');
      return;
    }

    if (!autoSwitchRemoteExplorer) {
      setConnectionsPane('tree');
      return;
    }

    // Solo al conectar con éxito
    if (!seenSshTabIdsRef.current.has(activeSshTabId)) {
      seenSshTabIdsRef.current.add(activeSshTabId);
      explorerDismissedRef.current = false;
      setConnectionsPane('explorer');
      return;
    }
    if (!explorerDismissedRef.current) {
      setConnectionsPane('explorer');
    }
  }, [embedded, activeSshConnected, activeSshStatus, activeSshTabId, showFavoritesView, viewMode, autoSwitchRemoteExplorer]);

  const toggleConnectionsPane = useCallback(() => {
    if (!activeSshSession?.connected) return;
    setConnectionsPane((prev) => {
      if (prev === 'explorer') {
        explorerDismissedRef.current = true;
        return 'tree';
      }
      explorerDismissedRef.current = false;
      return 'explorer';
    });
  }, [activeSshSession]);
  const connectionsAppearance = sectionAppearance.resolve('connections');
  const favoritesAppearance = sectionAppearance.resolve('favorites');
  const passwordsAppearance = sectionAppearance.resolve('passwords');
  const documentsAppearance = sectionAppearance.resolve('documents');
  const settingsAppearance = sectionAppearance.resolve('settings');
  useEffect(() => {
    loadTreeThemesCss([
      connectionsAppearance.treeTheme,
      favoritesAppearance.treeTheme,
      passwordsAppearance.treeTheme,
      documentsAppearance.treeTheme,
      settingsAppearance.treeTheme
    ]).catch((err) => {
      console.warn('[Sidebar] CSS de temas de árbol:', err);
    });
  }, [
    connectionsAppearance.treeTheme,
    favoritesAppearance.treeTheme,
    passwordsAppearance.treeTheme,
    documentsAppearance.treeTheme,
    settingsAppearance.treeTheme
  ]);
  const viewingFavoritesTree = showFavoritesView && viewMode === 'connections';
  const activeTreeAppearance = viewingFavoritesTree ? favoritesAppearance : connectionsAppearance;
  const [favoritesRevision, setFavoritesRevision] = useState(0);
  // Keep-alive: once visited (or idle-warmed), keep mounted with display:none — instant like connections
  const [mountedSidebarViews, setMountedSidebarViews] = useState(() => new Set());

  const cancelPendingSidebarView = useCallback(() => {
    sidebarViewRequestRef.current += 1;
  }, []);

  const revealSidebarView = useCallback((nextMode) => {
    const request = ++sidebarViewRequestRef.current;
    const show = () => {
      if (sidebarViewRequestRef.current !== request) return;
      setViewMode(nextMode);
      setSidebarCollapsed(false);
    };

    if (!SIDEBAR_VIEW_LOADERS[nextMode]) {
      show();
      return;
    }

    loadSidebarView(nextMode).then(() => {
      if (sidebarViewRequestRef.current !== request) return;
      setMountedSidebarViews((prev) => {
        if (prev.has(nextMode)) return prev;
        const next = new Set(prev);
        next.add(nextMode);
        return next;
      });
      if (sidebarViewIsReady(nextMode)) {
        show();
        return;
      }
      const started = performance.now();
      const tick = () => {
        if (sidebarViewRequestRef.current !== request) return;
        if (sidebarViewIsReady(nextMode) || performance.now() - started > 1500) {
          show();
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }).catch(() => {
      show();
    });
  }, [setSidebarCollapsed]);

  useEffect(() => {
    setSidebarView(viewMode);
  }, [viewMode]);

  useEffect(() => {
    if (viewMode === 'connections') return;
    setMountedSidebarViews((prev) => {
      if (prev.has(viewMode)) return prev;
      const next = new Set(prev);
      next.add(viewMode);
      return next;
    });
  }, [viewMode]);

  // Límites de visualización de hijos por carpeta para optimizar renderizado de directorios muy grandes
  const [folderLimits, setFolderLimits] = useState({});

  const limitTreeNodes = useCallback((treeNodes) => {
    if (!treeNodes) return [];
    
    return treeNodes.map(node => {
      const hasChildren = Array.isArray(node.children) && node.children.length > 0;
      if (hasChildren) {
        // vault-root siempre muestra sus hijos: si se vacían al colapsar, el Principal
        // parece borrado al rearrancar aunque el árbol siga en disco.
        const isVaultRootNode = isVaultRoot(node);
        const isExpanded = isVaultRootNode || allExpanded || (expandedKeys && expandedKeys[node.key] === true);
        if (!isExpanded) {
          return {
            ...node,
            leaf: false,
            children: []
          };
        }

        const totalChildren = node.children.length;
        const currentLimit = folderLimits[node.key] || 30;
        
        // Slicing first to keep recursion extremely fast and avoid rendering non-visible nodes
        const visibleChildren = node.children.slice(0, currentLimit);
        const processedChildren = limitTreeNodes(visibleChildren);
        
        if (totalChildren > currentLimit) {
          processedChildren.push({
            key: `${node.key}-show-more`,
            label: t('sidebarUi.showMore', { current: currentLimit, total: totalChildren }),
            icon: 'pi pi-plus',
            data: { isShowMoreBtn: true, parentKey: node.key, targetLimit: currentLimit + 100 },
            droppable: false,
            selectable: false,
            style: { color: '#89b4fa', fontStyle: 'italic', cursor: 'pointer' }
          });
        }
        
        return {
          ...node,
          children: processedChildren
        };
      }
      return node;
    });
  }, [folderLimits, allExpanded, expandedKeys]);

  // Estado para el nodo seleccionado actualmente (para el panel de detalles)
  const [selectedNodeForDetails, setSelectedNodeForDetails] = useState(null);
  const [detailsCollapsed, setDetailsCollapsed] = useState(false);
  const detailsPanelTimeoutRef = useRef(null);

  useEffect(() => {
    return () => {
      if (detailsPanelTimeoutRef.current) {
        clearTimeout(detailsPanelTimeoutRef.current);
      }
    };
  }, []);

  const isDetailsPanelVisible = useMemo(() => {
    if (!selectedNodeForDetails) return false;
    if (selectedNodeForDetails.droppable) return false;
    return !!selectedNodeForDetails.data;
  }, [selectedNodeForDetails]);

  // Función para actualizar un nodo en el árbol
  const updateNodeInTree = useCallback((updatedNode) => {
    const findAndUpdateNode = (nodeList, targetKey) => {
      return nodeList.map(node => {
        if (node.key === targetKey) {
          return updatedNode;
        }
        if (node.children) {
          return {
            ...node,
            children: findAndUpdateNode(node.children, targetKey)
          };
        }
        return node;
      });
    };

    if (updatedNode && updatedNode.key) {
      const updatedNodes = findAndUpdateNode(nodes, updatedNode.key);
      setNodes(updatedNodes);

      // Actualizar también el nodo seleccionado
      setSelectedNodeForDetails(updatedNode);

      if (showToast) {
        showToast({
          severity: 'success',
          summary: t('sidebarUi.updated'),
          detail: t('sidebarUi.saved'),
          life: 2000
        });
      }
    }
  }, [nodes, setNodes, showToast]);
  const [localExplorerPath, setLocalExplorerPath] = useState(null);

  // Refs de rendimiento: evitar trabajo repetido durante transiciones/resize
  const sshSyncHandleRef = useRef(null); // idle callback id o timeout id
  const sidebarResizeRafRef = useRef(null);
  const sidebarResizeWidthRef = useRef(null);
  const expandedContentRef = useRef(null);

  const {
    noteDragStartKey,
    handleDragHoverExpandOver,
    handleDragHoverExpandLeave,
    clearDragHoverExpand
  } = useTreeDragHoverExpand({ expandedKeys, setExpandedKeys });

  const {
    treeContainerRef,
    handleTreeContainerDragOver,
    handleTreeContainerDragLeave,
    stopTreeDragInteraction,
    stopTreeDragAutoScroll
  } = useTreeDragAutoScroll({
    handleDragHoverExpandOver,
    handleDragHoverExpandLeave,
    clearDragHoverExpand
  });

  const hasWarmedUpRef = useRef(false);
  const hasEverExpandedRef = useRef(!sidebarCollapsed);
  // Asentar layout en toda expansión (incluida la primera) sin animar el splitter
  const [isLayoutSettling, setIsLayoutSettling] = useState(false);
  const [isFirstExpandNoTransition, setIsFirstExpandNoTransition] = useState(false);
  const firstExpandSettledRef = useRef(!sidebarCollapsed);

  // Al expandir: anclar minWidth y congelar compactación ~250ms (antes del paint)
  useLayoutEffect(() => {
    if (sidebarCollapsed) {
      setIsLayoutSettling(false);
      setIsFirstExpandNoTransition(false);
      return;
    }

    const isFirstExpand = !firstExpandSettledRef.current;
    if (isFirstExpand) {
      firstExpandSettledRef.current = true;
      setIsFirstExpandNoTransition(true);
    }

    setIsLayoutSettling(true);
    const timer = setTimeout(() => {
      setIsLayoutSettling(false);
      setIsFirstExpandNoTransition(false);
    }, 250);
    return () => clearTimeout(timer);
  }, [sidebarCollapsed]);

  // Tras cargar conexiones: montar notas/pass/tools en idle (display:none) para cambio instantáneo.
  useEffect(() => {
    if (!sidebarCollapsed) {
      hasEverExpandedRef.current = true;
      firstExpandSettledRef.current = true;
    }
    if (isLoading || hasWarmedUpRef.current) {
      return undefined;
    }

    const warmSecondarySidebars = () => {
      if (hasWarmedUpRef.current) return;
      hasWarmedUpRef.current = true;
      Promise.all([
        loadSidebarView('passwords'),
        loadSidebarView('documents'),
        loadSidebarView('localExplorer'),
        loadSidebarView('settings')
      ]).then(() => {
        setMountedSidebarViews((prev) => {
          const next = new Set(prev);
          next.add('passwords');
          next.add('documents');
          next.add('localExplorer');
          next.add('settings');
          return next;
        });
      }).catch(() => {});
    };

    if (typeof requestIdleCallback === 'function') {
      const id = requestIdleCallback(warmSecondarySidebars, { timeout: 800 });
      return () => {
        if (!hasWarmedUpRef.current) cancelIdleCallback(id);
      };
    }
    const t = setTimeout(warmSecondarySidebars, 0);
    return () => {
      if (!hasWarmedUpRef.current) clearTimeout(t);
    };
  }, [sidebarCollapsed, isLoading]);

  // 🔗 Sincronizar conexiones SSH a window para que AIChatPanel las acceda
  useEffect(() => {
    const extractSSHNodes = (treeNodes) => {
      let sshNodes = [];
      for (const node of treeNodes) {
        if (node.data && node.data.type === 'ssh') {
          // 🔗 PASAR TODO EL node.data COMPLETO (igual que usa la app para conectar)
          sshNodes.push({
            id: node.key || `ssh_${node.data.host}_${node.data.username}`,
            label: node.label,
            ...node.data  // ✅ SPREAD: Incluir TODOS los campos de node.data
          });
        }
        if (node.children && node.children.length > 0) {
          sshNodes = sshNodes.concat(extractSSHNodes(node.children));
        }
      }
      return sshNodes;
    };

    // Cancelar una sincronización previa si aún está pendiente
    if (sshSyncHandleRef.current) {
      try {
        if (typeof window !== 'undefined' && typeof window.cancelIdleCallback === 'function') {
          window.cancelIdleCallback(sshSyncHandleRef.current);
        } else {
          clearTimeout(sshSyncHandleRef.current);
        }
      } catch (_) {
        // noop
      }
      sshSyncHandleRef.current = null;
    }

    const runSync = () => {
      const sshConnections = extractSSHNodes(nodes);
      window.sshConnectionsFromSidebar = sshConnections;

      // Disparar evento para que AIChatPanel se resincronice
      window.dispatchEvent(new CustomEvent('sidebar-ssh-connections-updated', {
        detail: { count: sshConnections.length }
      }));
    };

    // Diferir a idle para no competir con layout/transiciones iniciales
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      sshSyncHandleRef.current = window.requestIdleCallback(() => {
        sshSyncHandleRef.current = null;
        runSync();
      }, { timeout: 1000 });
    } else {
      sshSyncHandleRef.current = setTimeout(() => {
        sshSyncHandleRef.current = null;
        runSync();
      }, 0);
    }

    return () => {
      if (sshSyncHandleRef.current) {
        try {
          if (typeof window !== 'undefined' && typeof window.cancelIdleCallback === 'function') {
            window.cancelIdleCallback(sshSyncHandleRef.current);
          } else {
            clearTimeout(sshSyncHandleRef.current);
          }
        } catch (_) {
          // noop
        }
        sshSyncHandleRef.current = null;
      }
    };
  }, [nodes]);

  // Sincronizar selectedNodeForDetails cuando cambia el nodo en el árbol
  useEffect(() => {
    // Helper local para encontrar nodo por key
    const findNodeInTree = (nodeList, targetKey) => {
      if (targetKey === null || targetKey === undefined) return null;
      for (let node of nodeList) {
        if (node.key === targetKey) return node;
        if (node.children && node.children.length > 0) {
          const found = findNodeInTree(node.children, targetKey);
          if (found) return found;
        }
      }
      return null;
    };

    const currentKey = typeof selectedNodeKey === 'object' && selectedNodeKey !== null
      ? Object.keys(selectedNodeKey)[0]
      : selectedNodeKey;

    // Si hay una key seleccionada, buscar el nodo actualizado en el árbol
    if (currentKey) {
      const updatedNode = findNodeInTree(nodes, currentKey);
      if (updatedNode) {
        if (updatedNode.droppable || isTreeFolderNode(updatedNode) || isVaultRoot(updatedNode)) {
          setSelectedNodeForDetails(null);
          return;
        }
        // Solo actualizar si hay cambios reales comparando con el nodo actual
        setSelectedNodeForDetails(prevNode => {
          if (!prevNode || prevNode.key !== currentKey) {
            // Si no hay nodo previo o la key cambió, actualizar directamente
            return updatedNode;
          }

          // Comparar si realmente hay cambios significativos
          const hasChanges =
            updatedNode.label !== prevNode.label ||
            JSON.stringify(updatedNode.data) !== JSON.stringify(prevNode.data);

          return hasChanges ? updatedNode : prevNode;
        });
      } else if (selectedNodeForDetails && selectedNodeForDetails.key === currentKey) {
        // Si el nodo ya no existe en el árbol, limpiar la selección
        setSelectedNodeForDetails(null);
      }
    }
  }, [nodes, selectedNodeKey]); // Solo depender de nodes y selectedNodeKey, no de selectedNodeForDetails

  // Escuchar evento para cambiar a vista de conexiones.
  // La copia del launcher no se registra: la sidebar de la app ya reacciona.
  useEffect(() => {
    if (embedded) return undefined;
    const handleSwitchToConnections = () => {
      cancelPendingSidebarView();
      setViewMode('connections');
    };

    window.addEventListener('switch-to-connections', handleSwitchToConnections);

    return () => {
      window.removeEventListener('switch-to-connections', handleSwitchToConnections);
    };
  }, [cancelPendingSidebarView]);

  // Mantener el panel de configuración visible al elegir una sección
  useEffect(() => {
    if (embedded) return undefined;
    const handleOpenSettingsTab = () => {
      revealSidebarView('settings');
    };

    window.addEventListener('open-settings-tab', handleOpenSettingsTab);
    return () => {
      window.removeEventListener('open-settings-tab', handleOpenSettingsTab);
    };
  }, [revealSidebarView]);

  // Listener simple para mostrar explorador local en sidebar
  useEffect(() => {
    if (embedded) return undefined;
    const handleShowLocalExplorer = (event) => {
      const { path } = event?.detail || {};
      if (!path) return;

      setLocalExplorerPath(path);
      revealSidebarView('localExplorer');
    };

    window.addEventListener('show-local-file-explorer', handleShowLocalExplorer);
    return () => {
      window.removeEventListener('show-local-file-explorer', handleShowLocalExplorer);
    };
  }, [revealSidebarView]);

  const [showImportDialog, setShowImportDialog] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [folderColor, setFolderColor] = useState(() => getThemeDefaultColor((connectionsAppearance.iconTheme || 'nord').toLowerCase()));
  const [folderIcon, setFolderIcon] = useState(null);
  const [folderBadge, setFolderBadge] = useState('');
  const [folderSmartFilter, setFolderSmartFilter] = useState(null);
  const [parentNodeKey, setParentNodeKey] = useState(null);
  const [editingNode, setEditingNode] = useState(null); // Para saber si estamos editando un nodo existente
  const [inlineRenamingKey, setInlineRenamingKey] = useState(null);
  const [inlineRenameValue, setInlineRenameValue] = useState('');
  const [inlineRenameFallback, setInlineRenameFallback] = useState(() => t('sidebarUi.newFolder'));
  const inlineRenameInputRef = useRef(null);
  const skipInlineRenameCommitRef = useRef(false);

  // Actualizar color por defecto cuando cambie el tema
  useEffect(() => {
    const newDefaultColor = getThemeDefaultColor((connectionsAppearance.iconTheme || 'nord').toLowerCase());
    setFolderColor(newDefaultColor);

    // Actualizar colores de carpetas existentes SOLO si no tienen color personalizado
    const updateExistingFoldersColor = (nodes, newColor) => {
      return nodes.map(node => {
        if (node.droppable) {
          // Es una carpeta
          const updatedNode = { ...node };

          // Si la carpeta no tiene la propiedad hasCustomColor, determinar si tiene color personalizado
          // basándose en si su color es uno de los colores por defecto conocidos
          if (node.hasCustomColor === undefined || !node.hasCustomColor) {
            updatedNode.hasCustomColor = node.color && !isDefaultThemeColor(node.color);
          }

          // Solo actualizar el color si la carpeta NO tiene color personalizado
          // Las carpetas con color personalizado mantienen su color
          if (!updatedNode.hasCustomColor) {
            updatedNode.color = newColor;
          }

          // Asegurar que las carpetas no sean consideradas hojas para permitir drops
          updatedNode.leaf = false;


          // Si tiene children, actualizarlos recursivamente
          if (node.children && node.children.length > 0) {
            updatedNode.children = updateExistingFoldersColor(node.children, newColor);
          }

          return updatedNode;
        }
        return node;
      });
    };

    // Actualizar solo las carpetas sin color personalizado
    const updatedNodes = updateExistingFoldersColor(nodes, newDefaultColor);
    setNodes(updatedNodes);

    // Forzar re-render del árbol para aplicar los nuevos colores
    setTimeout(() => {
      const treeElement = document.querySelector('.sidebar-tree');
      if (treeElement) {
        treeElement.style.display = 'none';
        setTimeout(() => {
          treeElement.style.display = '';
        }, 10);
      }
    }, 100);

  }, [connectionsAppearance.iconTheme, setNodes]);

  // Actualizar variable CSS cuando cambie el color de fuente
  // Usar useRef para evitar loops infinitos
  const prevColorRef = React.useRef(explorerFontColor);

  React.useEffect(() => {
    // Solo actualizar si el color realmente cambió
    if (prevColorRef.current === explorerFontColor) {
      return;
    }

    prevColorRef.current = explorerFontColor;

    applyUiFontColor(explorerFontColor || '');
    try {
      themeManager.refreshTitlebarForCurrentLayout();
    } catch { /* ignore */ }
  }, [explorerFontColor]);

  const [aiClientsEnabled, setAiClientsEnabled] = React.useState({
    browser: true,
    claude: false,
    opencode: false,
    codexcli: false,
    antigravitycli: false,
    hermescli: false,
    anythingllm: false,
    openwebui: false,
    librechat: false,
    agentzero: false,
    openclaw: false,
    opennotebook: false
  });

  // Cargar configuración de clientes de IA desde localStorage
  React.useEffect(() => {
    const loadAIClientsConfig = () => {
      try {
        const config = localStorage.getItem('ai_clients_enabled');
        if (config) {
          const parsed = JSON.parse(config);
          setAiClientsEnabled({
            browser: parsed.browser !== false,
            claude: parsed.claude === true,
            opencode: parsed.opencode === true,
            codexcli: parsed.codexcli === true,
            antigravitycli: parsed.antigravitycli === true,
            hermescli: parsed.hermescli === true,
            anythingllm: parsed.anythingllm === true,
            openwebui: parsed.openwebui === true,
            librechat: parsed.librechat === true,
            agentzero: parsed.agentzero === true,
            openclaw: parsed.openclaw === true,
            opennotebook: parsed.opennotebook === true
          });
        } else {
          // Sin config: IA off; navegador ON por defecto
          setAiClientsEnabled({
            browser: true,
            claude: false,
            opencode: false,
            codexcli: false,
            antigravitycli: false,
            hermescli: false,
            anythingllm: false,
            openwebui: false,
            librechat: false,
            agentzero: false,
            openclaw: false,
            opennotebook: false
          });
        }
      } catch (error) {
        console.error('[Sidebar] Error al cargar configuración de clientes IA:', error);
      }
    };

    // Cargar al montar
    loadAIClientsConfig();

    // Escuchar cambios en localStorage
    const handleStorageChange = (e) => {
      if (e.key === 'ai_clients_enabled') {
        loadAIClientsConfig();
      }
    };

    window.addEventListener('storage', handleStorageChange);

    // Misma pestaña: preferir detail.config para no depender de un re-read
    const handleConfigChange = (e) => {
      const cfg = e?.detail?.config;
      if (cfg && typeof cfg === 'object') {
        setAiClientsEnabled({
          browser: cfg.browser !== false,
          claude: cfg.claude === true,
          opencode: cfg.opencode === true,
          codexcli: cfg.codexcli === true,
          antigravitycli: cfg.antigravitycli === true,
          hermescli: cfg.hermescli === true,
          anythingllm: cfg.anythingllm === true,
          openwebui: cfg.openwebui === true,
          librechat: cfg.librechat === true,
          agentzero: cfg.agentzero === true,
          openclaw: cfg.openclaw === true,
          opennotebook: cfg.opennotebook === true
        });
        return;
      }
      loadAIClientsConfig();
    };
    window.addEventListener('ai-clients-config-changed', handleConfigChange);

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('ai-clients-config-changed', handleConfigChange);
    };
  }, []);

  // Ref para el contenedor de la sidebar
  const sidebarRef = useRef(null);

  // Función para manejar el menú de aplicación (unificada)
  const handleAppMenuClick = useCallback((event) => {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    // Usar los callbacks pasados como props, o el estado local como fallback
    const importCallback = onShowImportDialog || setShowImportDialog;
    const exportCallback = onShowExportDialog || (() => console.warn('onShowExportDialog no disponible'));
    const importExportCallback = onShowImportExportDialog || (() => console.warn('onShowImportExportDialog no disponible'));
    const wizardCallback = onShowImportWizard || (() => console.warn('onShowImportWizard no disponible'));
    const menuStructure = createAppMenu(importCallback, exportCallback, importExportCallback, t, wizardCallback);
    createContextMenu(event, menuStructure, 'app-context-menu-sidebar');
  }, [onShowImportDialog, setShowImportDialog, onShowExportDialog, onShowImportExportDialog, onShowImportWizard, t]);

  // Compactación progresiva al redimensionar (iconos fijos, texto/acciones se desvanecen con transición)
  useEffect(() => {
    if (!sidebarRef.current || sidebarCollapsed) {
      sidebarResizeWidthRef.current = null;
      sidebarRef.current?.style.removeProperty('--sidebar-compact');
      sidebarRef.current?.style.removeProperty('--sidebar-panel-width');
      sidebarRef.current?.classList.remove('sidebar-width-tiny', 'sidebar-width-narrow');
      return;
    }

    const sidebarElement = sidebarRef.current;
    const panelElement = expandedContentRef.current;

    // Pausar compactación mientras el layout se asienta (cualquier expand, incluido el primero)
    if (isTransitioningSidebar || isLayoutSettling) {
      sidebarResizeWidthRef.current = null;
      sidebarElement.style.setProperty('--sidebar-compact', '0');
      sidebarElement.classList.remove('sidebar-width-tiny', 'sidebar-width-narrow');
      return;
    }

    const compactFromWidth = (width) => {
      const w = Math.max(0, width);
      if (w >= 240) return 0;
      if (w <= 100) return 1;
      return (240 - w) / 140;
    };

    const applyResizeStyles = (width) => {
      const rounded = Math.round(width);
      if (sidebarResizeWidthRef.current === rounded) return;
      sidebarResizeWidthRef.current = rounded;

      const compact = compactFromWidth(width);
      sidebarElement.style.setProperty('--sidebar-compact', compact.toFixed(3));
      sidebarElement.style.setProperty('--sidebar-panel-width', `${rounded}px`);

      sidebarElement.classList.toggle('sidebar-width-tiny', width <= 92);
      sidebarElement.classList.toggle('sidebar-width-narrow', width > 92 && width < 170);

      const buttonsContainer = sidebarElement.querySelector('.sidebar-action-glass-group');
      if (buttonsContainer) {
        buttonsContainer.style.removeProperty('opacity');
        buttonsContainer.style.removeProperty('transform');
        buttonsContainer.style.removeProperty('pointer-events');
        buttonsContainer.style.removeProperty('display');
      }
    };

    const scheduleUpdate = (width) => {
      if (sidebarResizeRafRef.current) {
        cancelAnimationFrame(sidebarResizeRafRef.current);
      }
      sidebarResizeRafRef.current = requestAnimationFrame(() => {
        sidebarResizeRafRef.current = null;
        applyResizeStyles(width);
      });
    };

    const measureWidth = () => {
      const panelWidth = panelElement?.getBoundingClientRect?.().width ?? 0;
      if (panelWidth > 0) return panelWidth;
      return sidebarElement.getBoundingClientRect().width;
    };

    sidebarResizeWidthRef.current = null;

    const resizeObserver = new ResizeObserver(() => {
      scheduleUpdate(measureWidth());
    });

    resizeObserver.observe(sidebarElement);
    if (panelElement) resizeObserver.observe(panelElement);

    scheduleUpdate(measureWidth());

    return () => {
      if (sidebarResizeRafRef.current) {
        cancelAnimationFrame(sidebarResizeRafRef.current);
        sidebarResizeRafRef.current = null;
      }
      resizeObserver.disconnect();
      sidebarElement.style.removeProperty('--sidebar-compact');
      sidebarElement.style.removeProperty('--sidebar-panel-width');
      sidebarElement.classList.remove('sidebar-width-tiny', 'sidebar-width-narrow');
    };
  }, [sidebarCollapsed, viewMode, isTransitioningSidebar, isLayoutSettling]);

  // Helpers
  const deepCopy = (obj) => JSON.parse(JSON.stringify(obj));
  const findNodeByKey = (nodes, key) => {
    if (key === null) return null;
    for (let node of nodes) {
      if (node.key === key) return node;
      if (node.children && node.children.length > 0) {
        const found = findNodeByKey(node.children, key);
        if (found) return found;
      }
    }
    return null;
  };

  const bumpFavoritesRevision = useCallback(() => {
    setFavoritesRevision((prev) => prev + 1);
  }, []);

  const favoritesTree = useMemo(() => {
    if (!(showFavoritesView && viewMode === 'connections')) {
      return [];
    }
    return buildFavoritesSidebarTree({
      nodes,
      favorites: getFavorites(),
      groups: favoriteGroupsStore.getGroups(),
      getFavoriteGroups: favoriteGroupsStore.getFavoriteGroups,
      openSessionNodeKeys
    });
  }, [nodes, favoritesRevision, showFavoritesView, viewMode, openSessionNodeKeys]);

  const filteredFavoritesTree = useMemo(
    () => filterFavoritesTree(favoritesTree, sidebarFilter),
    [favoritesTree, sidebarFilter]
  );

  const displayNodes = showFavoritesView && viewMode === 'connections'
    ? filteredFavoritesTree
    : nodes;

  const processedNodes = useMemo(() => {
    if (showFavoritesView && viewMode === 'connections') {
      return getFavoritesTreeDisplayNodes(displayNodes);
    }
    return limitTreeNodes(displayNodes);
  }, [displayNodes, limitTreeNodes, showFavoritesView, viewMode]);

  const totalFavoriteShortcutCount = useMemo(
    () => countFavoriteShortcuts(favoritesTree),
    [favoritesTree]
  );

  const visibleFavoriteShortcutCount = useMemo(
    () => countFavoriteShortcuts(filteredFavoritesTree),
    [filteredFavoritesTree]
  );

  const hasRenderableTreeNodes = showFavoritesView && viewMode === 'connections'
    ? visibleFavoriteShortcutCount > 0
    : processedNodes.length > 0;

  useEffect(() => {
    const unsubscribeFavorites = onFavoritesUpdate(() => bumpFavoritesRevision());
    const unsubscribeGroups = favoriteGroupsStore.onGroupsUpdate(() => bumpFavoritesRevision());
    const unsubscribeSourceTrees = onFavoriteSourceTreesUpdate(() => bumpFavoritesRevision());
    const onVisibleVaults = () => bumpFavoritesRevision();
    window.addEventListener('visible-connection-vaults-changed', onVisibleVaults);
    window.addEventListener('extra-vaults-reload', onVisibleVaults);
    return () => {
      unsubscribeFavorites();
      unsubscribeGroups();
      unsubscribeSourceTrees();
      window.removeEventListener('visible-connection-vaults-changed', onVisibleVaults);
      window.removeEventListener('extra-vaults-reload', onVisibleVaults);
    };
  }, [bumpFavoritesRevision]);

  useEffect(() => {
    if (!showFavoritesView || viewMode !== 'connections') return;
    setExpandedKeys((prev) => ({
      ...(prev || {}),
      ...getDefaultFavoritesExpandedKeys(favoritesTree)
    }));
  }, [showFavoritesView, viewMode, favoritesTree]);

  const pendingFolderFavoriteIdRef = useRef(null);

  useEffect(() => {
    if (embedded) return undefined;
    const onOpenFolderFavorite = (event) => {
      const id = event?.detail?.id;
      if (!id) return;
      pendingFolderFavoriteIdRef.current = id;
      setViewMode('connections');
      setShowFavoritesView(true);
      setSidebarCollapsed(false);
    };
    window.addEventListener('open-sidebar-folder-favorite', onOpenFolderFavorite);
    return () => window.removeEventListener('open-sidebar-folder-favorite', onOpenFolderFavorite);
  }, [setSidebarCollapsed]);

  useEffect(() => {
    const id = pendingFolderFavoriteIdRef.current;
    if (!id || !showFavoritesView || viewMode !== 'connections') return;
    const keys = [];
    const walk = (list, ancestors) => {
      for (const node of list || []) {
        const trail = [...ancestors, node.key];
        if (node.isFavoriteFolderShortcut && node.favoriteId === id) {
          keys.push(...trail);
        }
        if (node.children?.length) walk(node.children, trail);
      }
    };
    walk(favoritesTree, []);
    if (keys.length === 0) return;
    pendingFolderFavoriteIdRef.current = null;
    setExpandedKeys((prev) => {
      const next = { ...(prev || {}) };
      keys.forEach((key) => { next[key] = true; });
      return next;
    });
  }, [showFavoritesView, viewMode, favoritesTree, setExpandedKeys]);

  const toggleFavoritesView = useCallback(() => {
    setViewMode('connections');
    setShowFavoritesView((prev) => !prev);
    setSidebarCollapsed(false);
  }, [setSidebarCollapsed]);

  // Función para manejar la importación completa (estructura + conexiones) con deduplicación local
  const handleImportComplete = async (importResult) => {
    try {
      if (!importResult) {
        showToast && showToast({
          severity: 'warn',
          summary: t('sidebarUi.noData'),
          detail: t('sidebarUi.noConnectionsImport'),
          life: 3000
        });
        return;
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

      // Opciones específicas según el modo (manual vs vinculado)
      const isLinkedMode = !!importResult?.linkFile;
      const finalCreateContainerFolder = isLinkedMode
        ? (importResult?.linkedCreateContainerFolder || false)
        : (importResult?.createContainerFolder || false);
      const finalContainerLabel = isLinkedMode
        ? (importResult?.linkedContainerFolderName || `mRemoteNG linked - ${new Date().toLocaleDateString()}`)
        : (importResult?.containerFolderName || `mRemoteNG imported - ${new Date().toLocaleDateString()}`);
      const finalOverwrite = isLinkedMode
        ? (importResult?.linkedOverwrite || false)
        : (importResult?.overwrite || false);


      const insertIntoTarget = (nodesToInsert) => {

        // Inserta un array de nodos en la carpeta destino, con soporte para overwrite y contenedor opcional
        const containerize = (children) => ({
          key: `import_container_${Date.now()}`,
          uid: `import_container_${Date.now()}_${Math.floor(Math.random() * 1e6)}`,
          label: finalContainerLabel,
          droppable: true,
          children: children,
          createdAt: new Date().toISOString(),
          isUserCreated: true,
          imported: true,
          importedFrom: 'mRemoteNG',
          leaf: false // Asegurar que contenedores acepten drops
        });

        if (baseTargetKey === ROOT_VALUE) {
          setNodes(prev => {
            const nodesCopy = JSON.parse(JSON.stringify(prev || []));
            if (finalCreateContainerFolder) {
              if (finalOverwrite) {
                return removeConflictsAndAdd(nodesCopy, [containerize(nodesToInsert)]);
              } else {
                nodesCopy.push(containerize(nodesToInsert));
                return nodesCopy;
              }
            }
            if (finalOverwrite) {
              return removeConflictsAndAdd(nodesCopy, nodesToInsert);
            } else {
              nodesCopy.push(...nodesToInsert);
              return nodesCopy;
            }
          });
          return;
        }

        setNodes(prev => {
          const nodesCopy = JSON.parse(JSON.stringify(prev || []));
          const targetNode = findNodeByKey(nodesCopy, baseTargetKey);
          if (!targetNode || !targetNode.droppable) {
            // Fallback a raíz si la carpeta no existe o no es droppable
            if (finalCreateContainerFolder) {
              if (finalOverwrite) {
                return removeConflictsAndAdd(nodesCopy, [containerize(nodesToInsert)]);
              }
              nodesCopy.push(containerize(nodesToInsert));
              return nodesCopy;
            }
            if (finalOverwrite) return removeConflictsAndAdd(nodesCopy, nodesToInsert);
            nodesCopy.push(...nodesToInsert);
            return nodesCopy;
          }
          // Inserción dentro de la carpeta seleccionada
          const currentChildren = Array.isArray(targetNode.children) ? targetNode.children : [];
          if (finalCreateContainerFolder) {
            const newChild = containerize(nodesToInsert);
            if (finalOverwrite) {
              targetNode.children = removeConflictsAndAdd(currentChildren, [newChild]);
            } else {
              targetNode.children = [newChild, ...currentChildren];
            }
          } else {
            if (finalOverwrite) {
              targetNode.children = removeConflictsAndAdd(currentChildren, nodesToInsert);
            } else {
              targetNode.children = [...nodesToInsert, ...currentChildren];
            }
          }
          return nodesCopy;
        });
      };

      let addedFolders = 0;
      let addedConnections = 0;

      // Si tenemos estructura con carpetas
      if (importResult.structure && Array.isArray(importResult.structure.nodes) && importResult.structure.nodes.length > 0) {
        let toAdd = (importResult.structure.nodes || []).map((n, idx) => ({
          ...n,
          key: n.key || `folder_${Date.now()}_${idx}_${Math.floor(Math.random() * 1e6)}`,
          uid: n.uid || `folder_${Date.now()}_${idx}_${Math.floor(Math.random() * 1e6)}`
        }));
        insertIntoTarget(toAdd);

        addedFolders = importResult.structure.folderCount || 0;
        addedConnections = importResult.structure.connectionCount || 0;

        // Persistir fuente vinculada y opciones para el banner
        if (isLinkedMode && (importResult.linkedFilePath || importResult.linkedFileName)) {
          try {
            const KEY = 'IMPORT_SOURCES';
            const sources = JSON.parse(localStorage.getItem(KEY) || '[]');
            const stableId = importResult.linkedFilePath || importResult.linkedFileName;
            // Alinear hash con el poller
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
                // Básicas para compatibilidad con el diálogo
                overwrite: !!(importResult.overwrite ?? finalOverwrite),
                createContainerFolder: !!(importResult.createContainerFolder ?? finalCreateContainerFolder),
                containerFolderName: (importResult.containerFolderName || importResult.linkedContainerFolderName || finalContainerLabel) || null,
                // Específicas de modo vinculado (las que usa el banner)
                linkedOverwrite: !!importResult.linkedOverwrite,
                linkedCreateContainerFolder: !!importResult.linkedCreateContainerFolder,
                linkedContainerFolderName: importResult.linkedContainerFolderName || importResult.containerFolderName || null
              }
            };
            const filtered = sources.filter(s => !(
              (stableId && s.id === stableId) ||
              (newSource.filePath && s.filePath === newSource.filePath) ||
              (newSource.fileName && s.fileName === newSource.fileName)
            ));
            filtered.push(newSource);
            localStorage.setItem(KEY, JSON.stringify(filtered));
          } catch { }
        }
        showToast && showToast({
          severity: 'success',
          summary: t('sidebarUi.importSuccess'),
          detail: t('sidebarUi.importedFolders', { connections: addedConnections, folders: addedFolders }),
          life: 5000
        });
        return;
      }

      // Lista plana
      const importedConnections = importResult.connections || importResult;
      if (!Array.isArray(importedConnections) || importedConnections.length === 0) {
        showToast && showToast({
          severity: 'warn',
          summary: t('sidebarUi.noData'),
          detail: t('sidebarUi.noConnectionsImport'),
          life: 3000
        });
        return;
      }

      // Para lista plana, insertar directamente en target según configuración
      insertIntoTarget(importedConnections);

      // Persistir fuente vinculada y opciones para el banner
      if (isLinkedMode && (importResult.linkedFilePath || importResult.linkedFileName)) {
        try {
          const KEY = 'IMPORT_SOURCES';
          const sources = JSON.parse(localStorage.getItem(KEY) || '[]');
          const stableId = importResult.linkedFilePath || importResult.linkedFileName;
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
              overwrite: !!(importResult.overwrite ?? finalOverwrite),
              createContainerFolder: !!(importResult.createContainerFolder ?? finalCreateContainerFolder),
              containerFolderName: (importResult.containerFolderName || importResult.linkedContainerFolderName || finalContainerLabel) || null,
              linkedOverwrite: !!importResult.linkedOverwrite,
              linkedCreateContainerFolder: !!importResult.linkedCreateContainerFolder,
              linkedContainerFolderName: importResult.linkedContainerFolderName || importResult.containerFolderName || null
            }
          };
          const filtered = sources.filter(s => !(
            (stableId && s.id === stableId) ||
            (newSource.filePath && s.filePath === newSource.filePath) ||
            (newSource.fileName && s.fileName === newSource.fileName)
          ));
          filtered.push(newSource);
          localStorage.setItem(KEY, JSON.stringify(filtered));
        } catch { }
      }
      showToast && showToast({
        severity: 'success',
        summary: t('sidebarUi.importSuccess'),
        detail: t('sidebarUi.importedCount', { count: importedConnections.length }),
        life: 5000
      });
    } catch (error) {
      console.error('Error al procesar importación:', error);
      showToast && showToast({
        severity: 'error',
        summary: t('sidebarUi.importError'),
        detail: t('sidebarUi.importSidebarError'),
        life: 5000
      });
    }
  };

  // Sondeo de cambios en fuentes vinculadas (renderer-only, eficiente con timestamp)
  useEffect(() => {
    if (embedded) return undefined;
    const KEY = 'IMPORT_SOURCES';
    // Anti-rebote en memoria (no escribe en localStorage en cada tick)
    const notifiedByKey = new Map();
    let timers = [];
    const schedule = async () => {
      // Limpiar timers previos
      timers.forEach(t => clearInterval(t));
      timers = [];

      // 1) Reconciliar al inicio: alinear fileHash/lastNotifiedHash con hash del OS para evitar banner falso en arranque
      let sources = JSON.parse(localStorage.getItem(KEY) || '[]');
      try {
        const updated = await Promise.all((sources || []).map(async (s) => {
          if (s && s.filePath) {
            try {
              const h = await window.electron?.import?.getFileHash?.(s.filePath);
              if (h?.ok && h?.hash) {
                const osHash = h.hash;
                if (s.fileHash !== osHash || s.lastNotifiedHash !== osHash || !s.lastCheckedAt) {
                  return { ...s, fileHash: osHash, lastNotifiedHash: osHash, lastCheckedAt: Date.now() };
                }
              }
            } catch { }
          }
          return s;
        }));
        // Solo escribir si hay cambios efectivos
        const before = JSON.stringify(sources);
        const after = JSON.stringify(updated);
        if (before !== after) {
          try { localStorage.setItem(KEY, JSON.stringify(updated)); } catch { }
          sources = updated;
        }
      } catch { }

      // 2) Programar timers usando snapshot actualizado
      (sources || []).forEach(snapshotSource => {
        const interval = Math.max(5000, Number(snapshotSource.intervalMs) || 30000);
        const timer = setInterval(async () => {
          try {
            let hasChange = false;
            // Cargar SIEMPRE la versión fresca de la fuente para usar el hash actualizado
            const freshSources = JSON.parse(localStorage.getItem(KEY) || '[]');
            const source = freshSources.find(s =>
              (snapshotSource.id && s.id === snapshotSource.id) ||
              (snapshotSource.filePath && s.filePath === snapshotSource.filePath) ||
              (snapshotSource.fileName && s.fileName === snapshotSource.fileName)
            );
            if (source?.filePath) {
              const currentStoredHash = source?.fileHash || null;
              const h = await window.electron?.import?.getFileHash?.(source.filePath);
              if (h?.ok && currentStoredHash && h.hash !== currentStoredHash) {
                // Anti-rebote: notificar solo si es un hash nuevo respecto al último notificado
                const stableKey = source?.id || source?.filePath || source?.fileName;
                const lastNotified = notifiedByKey.get(stableKey);
                if (h.hash !== lastNotified) {
                  hasChange = true;
                  notifiedByKey.set(stableKey, h.hash);
                }
              }
            }
            if (hasChange) {
              const event = new CustomEvent('import-source:poll', { detail: { source, hasChange: true } });
              window.dispatchEvent(event);
            }
          } catch {
            // Silencio en error para evitar banners falsos
          }
        }, interval);
        timers.push(timer);
      });
    };
    schedule();
    const onStorage = (e) => { if (e.key === KEY) schedule(); };
    window.addEventListener('storage', onStorage);
    return () => {
      timers.forEach(t => clearInterval(t));
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  const getUniqueSiblingLabel = useCallback((siblings, baseLabel = t('sidebarUi.newFolder')) => {
    const used = new Set(
      (siblings || [])
        .map((item) => String(item?.label || item?.name || '').trim().toLowerCase())
        .filter(Boolean)
    );
    if (!used.has(baseLabel.toLowerCase())) return baseLabel;
    let index = 2;
    while (used.has(`${baseLabel} ${index}`.toLowerCase())) {
      index += 1;
    }
    return `${baseLabel} ${index}`;
  }, [t]);

  const startInlineFolderRename = useCallback((key, label) => {
    const nextLabel = label || t('sidebarUi.newFolder');
    skipInlineRenameCommitRef.current = false;
    setInlineRenamingKey(key);
    setInlineRenameValue(nextLabel);
    setInlineRenameFallback(nextLabel);
  }, []);

  const cancelInlineFolderRename = useCallback(() => {
    skipInlineRenameCommitRef.current = true;
    setInlineRenamingKey(null);
    setInlineRenameValue('');
    setInlineRenameFallback(t('sidebarUi.newFolder'));
  }, []);

  const commitInlineFolderRename = useCallback(() => {
    if (skipInlineRenameCommitRef.current) {
      skipInlineRenameCommitRef.current = false;
      return;
    }
    if (!inlineRenamingKey) return;

    skipInlineRenameCommitRef.current = true;
    const nextLabel = inlineRenameValue.trim() || inlineRenameFallback || t('sidebarUi.newFolder');
    const renameKey = inlineRenamingKey;

    if (isFavoriteGroupFolderKey(renameKey)) {
      const groupId = getFavoriteGroupIdFromKey(renameKey);
      try {
        if (groupId) {
          favoriteGroupsStore.updateGroup(groupId, { name: nextLabel });
          bumpFavoritesRevision();
        }
      } catch (error) {
        showToast && showToast({
          severity: 'error',
          summary: 'Error',
          detail: error?.message || t('sidebarUi.renameFolderFailed'),
          life: 3000
        });
      }
      cancelInlineFolderRename();
      return;
    }

    const renameInTree = (treeNodes, targetKey, label) => treeNodes.map((node) => {
      if (node.key === targetKey) {
        return { ...node, label };
      }
      if (node.children) {
        return { ...node, children: renameInTree(node.children, targetKey, label) };
      }
      return node;
    });

    setNodes((prev) => logSetNodes('Sidebar-InlineRename', renameInTree(deepCopy(prev), renameKey, nextLabel)));
    cancelInlineFolderRename();
  }, [
    inlineRenamingKey,
    inlineRenameValue,
    inlineRenameFallback,
    bumpFavoritesRevision,
    cancelInlineFolderRename,
    deepCopy,
    setNodes,
    showToast
  ]);

  useEffect(() => {
    if (!inlineRenamingKey) return undefined;
    const focusInput = () => {
      const input = inlineRenameInputRef.current;
      if (!input) return false;
      input.focus();
      input.select();
      return true;
    };
    if (focusInput()) return undefined;
    const rafId = requestAnimationFrame(() => {
      if (focusInput()) return;
      setTimeout(focusInput, 0);
    });
    return () => cancelAnimationFrame(rafId);
  }, [inlineRenamingKey]);

  const getSelectedSidebarKey = useCallback(() => {
    if (typeof selectedNodeKey === 'string') return selectedNodeKey;
    if (selectedNodeKey && typeof selectedNodeKey === 'object') {
      return Object.keys(selectedNodeKey)[0] || null;
    }
    return null;
  }, [selectedNodeKey]);

  const findParentKeyInTree = useCallback((treeNodes, targetKey, currentParent = null) => {
    for (const node of treeNodes || []) {
      if (node.key === targetKey) return currentParent;
      if (node.children?.length) {
        const found = findParentKeyInTree(node.children, targetKey, node.key);
        if (found !== undefined) return found;
      }
    }
    return undefined;
  }, []);

  const resolveParentKeyForNewFolder = useCallback((explicitParentKey) => {
    if (explicitParentKey !== undefined) return explicitParentKey;

    const inFavorites = showFavoritesView && viewMode === 'connections';
    if (connectionsLayout !== 'tree' && connectionsBrowseStack.length) {
      return connectionsBrowseStack[connectionsBrowseStack.length - 1];
    }

    const selectedKey = getSelectedSidebarKey();
    if (!selectedKey) {
      return inFavorites ? FAVORITES_ROOT_KEY : null;
    }

    if (inFavorites) {
      if (isFavoritesRootKey(selectedKey) || isFavoriteGroupFolderKey(selectedKey)) {
        return selectedKey;
      }
      const selectedNode = findNodeByKey(favoritesTree, selectedKey);
      if (isFavoriteGroupFolderNode(selectedNode)) {
        return selectedNode.key;
      }
      const parentKey = findParentKeyInTree(favoritesTree, selectedKey);
      return parentKey || FAVORITES_ROOT_KEY;
    }

    const selectedNode = findNodeByKey(nodes, selectedKey);
    if (!selectedNode) return null;
    if (isTreeFolderNode(selectedNode) || isVaultRoot(selectedNode) || selectedNode.droppable) {
      return selectedNode.key;
    }
    const parentKey = findParentKeyInTree(nodes, selectedKey);
    return parentKey ?? null;
  }, [
    showFavoritesView,
    viewMode,
    connectionsLayout,
    connectionsBrowseStack,
    getSelectedSidebarKey,
    findNodeByKey,
    favoritesTree,
    findParentKeyInTree,
    nodes
  ]);

  // Crear carpeta al instante en el árbol y editar el nombre en la fila.
  // Sin parentKey explícito, usa la selección actual de la sidebar.
  const createFolderInSidebar = useCallback((explicitParentKey) => {
    const themeKey = (activeTreeAppearance.iconTheme || 'nord').toLowerCase();
    const themeColor = getThemeDefaultColor(themeKey);
    const parentKey = resolveParentKeyForNewFolder(explicitParentKey);
    const inFavorites = showFavoritesView && viewMode === 'connections';

    if (inFavorites || isFavoritesRootKey(parentKey) || isFavoriteGroupFolderKey(parentKey)) {
      try {
        if (!showFavoritesView) {
          setViewMode('connections');
          setShowFavoritesView(true);
        }
        const resolvedParentKey = isFavoritesRootKey(parentKey) || isFavoriteGroupFolderKey(parentKey)
          ? parentKey
          : (parentKey || FAVORITES_ROOT_KEY);
        const parentId = isFavoriteGroupFolderKey(resolvedParentKey)
          ? getFavoriteGroupIdFromKey(resolvedParentKey)
          : null;
        const siblingGroups = (favoriteGroupsStore.getUserGroups?.() || [])
          .filter((group) => (group.parentId || null) === (parentId || null))
          .map((group) => ({ name: group.name }));
        const label = getUniqueSiblingLabel(siblingGroups);
        const group = favoriteGroupsStore.createGroup({
          name: label,
          color: themeColor,
          icon: 'pi-folder',
          parentId
        });
        bumpFavoritesRevision();
        const newKey = `__fav_group__${group.id}`;
        if (resolvedParentKey && !isFavoritesRootKey(resolvedParentKey)) {
          setExpandedKeys((prev) => ({ ...(prev || {}), [resolvedParentKey]: true }));
        }
        setSelectedNodeKey(newKey);
        startInlineFolderRename(newKey, label);
      } catch (error) {
        showToast && showToast({
          severity: 'error',
          summary: 'Error',
          detail: error?.message || t('sidebarUi.createFavFolderFailed'),
          life: 3000
        });
      }
      return;
    }

    const nodesCopy = deepCopy(nodes);
    const siblings = parentKey == null
      ? nodesCopy
      : (findNodeByKey(nodesCopy, parentKey)?.children || []);
    const label = getUniqueSiblingLabel(siblings);
    const newKey = `node_${Date.now()}_${Math.floor(Math.random() * 1000000)}`;
    const newFolder = {
      key: newKey,
      label,
      droppable: true,
      children: [],
      uid: newKey,
      createdAt: new Date().toISOString(),
      isUserCreated: true,
      color: themeColor,
      folderIcon: null,
      leaf: false
    };

    if (parentKey == null) {
      nodesCopy.push(newFolder);
    } else {
      const parentNode = findNodeByKey(nodesCopy, parentKey);
      if (!parentNode) {
        showToast && showToast({
          severity: 'error',
          summary: 'Error',
          detail: t('sidebarUi.createFolderFailed'),
          life: 3000
        });
        return;
      }
      parentNode.children = parentNode.children || [];
      parentNode.children.unshift(newFolder);
      setExpandedKeys((prev) => ({ ...(prev || {}), [parentKey]: true }));
    }

    setNodes(() => logSetNodes('Sidebar-CreateFolder', nodesCopy));
    setSelectedNodeKey(newKey);
    startInlineFolderRename(newKey, label);
  }, [
    activeTreeAppearance.iconTheme,
    resolveParentKeyForNewFolder,
    showFavoritesView,
    viewMode,
    getUniqueSiblingLabel,
    bumpFavoritesRevision,
    setExpandedKeys,
    setSelectedNodeKey,
    startInlineFolderRename,
    deepCopy,
    nodes,
    findNodeByKey,
    setNodes,
    showToast
  ]);

  // Editar carpeta existente (diálogo)
  const createNewFolder = () => {
    if (!folderName.trim()) {
      showToast && showToast({ severity: 'error', summary: 'Error', detail: t('sidebarUi.folderNameEmpty'), life: 3000 });
      return;
    }

    if (showFavoritesView && viewMode === 'connections') {
      try {
        if (editingNode && isFavoriteGroupFolderNode(editingNode)) {
          favoriteGroupsStore.updateGroup(editingNode.favoriteGroupId, {
            name: folderName.trim(),
            color: folderColor,
            folderIcon: folderIcon || 'general',
            badge: folderBadge,
            smartFilter: folderSmartFilter,
            icon: 'pi-folder'
          });
          showToast && showToast({
            severity: 'success',
            summary: t('sidebarUi.success'),
            detail: t('sidebarUi.folderUpdated', { name: folderName }),
            life: 3000
          });
        } else {
          const parentId = isFavoriteGroupFolderKey(parentNodeKey)
            ? getFavoriteGroupIdFromKey(parentNodeKey)
            : null;
          favoriteGroupsStore.createGroup({
            name: folderName.trim(),
            color: folderColor,
            folderIcon: folderIcon || 'general',
            badge: folderBadge,
            smartFilter: folderSmartFilter,
            icon: 'pi-folder',
            parentId
          });
          showToast && showToast({
            severity: 'success',
            summary: t('sidebarUi.success'),
            detail: t('sidebarUi.folderCreatedFav', { name: folderName }),
            life: 3000
          });
        }
        bumpFavoritesRevision();
      } catch (error) {
        showToast && showToast({
          severity: 'error',
          summary: 'Error',
          detail: error?.message || t('sidebarUi.createFavFolderFailed'),
          life: 3000
        });
        return;
      }

      setShowFolderDialog(false);
      setFolderName('');
      setFolderColor(getThemeDefaultColor((activeTreeAppearance.iconTheme || 'nord').toLowerCase()));
      setFolderIcon(null);
      setFolderBadge('');
      setFolderSmartFilter(null);
      setParentNodeKey(null);
      setEditingNode(null);
      return;
    }

    const nodesCopy = deepCopy(nodes);

    if (editingNode) {
      // Modo edición: actualizar carpeta existente
      const updateNodeInTree = (nodes, targetKey, newLabel, newColor, newIcon) => {
        return nodes.map(node => {
          if (node.key === targetKey) {
            return { ...node, label: newLabel, color: newColor, folderIcon: newIcon || 'general' };
          }
          if (node.children) {
            return { ...node, children: updateNodeInTree(node.children, targetKey, newLabel, newColor, newIcon) };
          }
          return node;
        });
      };
      const updatedNodes = updateNodeInTree(nodesCopy, editingNode.key, folderName.trim(), folderColor, folderIcon);
      setNodes(() => logSetNodes('Sidebar', updatedNodes));
      showToast && showToast({ severity: 'success', summary: t('sidebarUi.success'), detail: t('sidebarUi.folderUpdated', { name: folderName }), life: 3000 });
    } else {
      // Fallback creación vía diálogo (p.ej. rutas legacy)
      const newKey = `node_${Date.now()}_${Math.floor(Math.random() * 1000000)}`;
      const newFolder = {
        key: newKey,
        label: folderName.trim(),
        droppable: true,
        children: [],
        uid: newKey,
        createdAt: new Date().toISOString(),
        isUserCreated: true,
        color: folderColor,
        folderIcon: folderIcon || 'general',
        leaf: false
      };

      if (parentNodeKey === null) {
        nodesCopy.push(newFolder);
      } else {
        const parentNode = findNodeByKey(nodesCopy, parentNodeKey);
        if (!parentNode) {
          showToast && showToast({ severity: 'error', summary: 'Error', detail: t('sidebarUi.createFolderFailed'), life: 3000 });
          return;
        }
        parentNode.children = parentNode.children || [];
        parentNode.children.unshift(newFolder);
      }
      setNodes(() => logSetNodes('Sidebar', nodesCopy));
      showToast && showToast({ severity: 'success', summary: t('sidebarUi.success'), detail: t('sidebarUi.folderCreated', { name: folderName }), life: 3000 });
    }

    // Limpiar formulario
    setShowFolderDialog(false);
    setFolderName('');
    setFolderColor(getThemeDefaultColor((activeTreeAppearance.iconTheme || 'nord').toLowerCase()));
    setFolderIcon(null);
    setParentNodeKey(null);
    setEditingNode(null);
  };


  const onFavoritesDragDrop = (event) => {
    if (applyFavoritesDragDropFromEvent(event)) {
      bumpFavoritesRevision();
    }
  };

  const collectFolderConnections = useCallback((folderNode, acc = [], seenKeys = new Set()) => {
    for (const child of folderNode?.children || []) {
      const resolved = (isFavoriteShortcutNode(child) || isFavoriteProjectionNode(child) || child.isFavoriteSmartItem)
        ? resolveFavoriteShortcutNode(child, nodes)
        : child;
      const type = resolved?.data?.type;
      const isConnectable = type === 'ssh' || type === 'rdp' || type === 'vnc' || type === 'vnc-guacamole'
        || type === 'sftp' || type === 'ftp' || type === 'scp' || type === 'ssh-tunnel';
      if (isConnectable && !child.droppable) {
        const dedupKey = resolved.key || child.key;
        if (!seenKeys.has(dedupKey)) {
          seenKeys.add(dedupKey);
          acc.push(resolved);
        }
      } else if (Array.isArray(child.children) && child.children.length > 0) {
        collectFolderConnections(child, acc, seenKeys);
      }
    }
    return acc;
  }, [nodes]);

  const launchFavoriteFolderConnections = useCallback((folderNode) => {
    const targets = collectFolderConnections(folderNode);
    if (targets.length === 0) {
      showToast && showToast({
        severity: 'info',
        summary: t('sidebarUi.emptyFolder'),
        detail: t('sidebarUi.noLaunchable', { name: folderNode?.label || t('sidebarUi.folderFallback') }),
        life: 2500
      });
      return;
    }

    const MAX_BATCH = 12;
    const toLaunch = targets.slice(0, MAX_BATCH);
    toLaunch.forEach((targetNode, index) => {
      setTimeout(() => {
        const type = targetNode?.data?.type;
        if (type === 'ssh' && onOpenSSHConnection) {
          onOpenSSHConnection(targetNode, nodes);
          notifySessionOpened();
        } else if (type === 'rdp' && sidebarCallbacksRef?.current?.connectRDP) {
          sidebarCallbacksRef.current.connectRDP(targetNode);
          notifySessionOpened();
        } else if ((type === 'vnc' || type === 'vnc-guacamole') && onOpenVncConnection) {
          onOpenVncConnection(targetNode, nodes);
          notifySessionOpened();
        } else if ((type === 'sftp' || type === 'ftp' || type === 'scp') && sidebarCallbacksRef?.current?.openFileConnection) {
          sidebarCallbacksRef.current.openFileConnection(targetNode, nodes);
          notifySessionOpened();
        } else if (type === 'ssh-tunnel' && sidebarCallbacksRef?.current?.openSSHTunnel) {
          sidebarCallbacksRef.current.openSSHTunnel(targetNode, nodes);
          notifySessionOpened();
        }
      }, index * 90);
    });

    showToast && showToast({
      severity: 'success',
      summary: t('sidebarUi.openingGroup'),
      detail: targets.length > MAX_BATCH
        ? t('sidebarUi.openingFirst', { max: MAX_BATCH, total: targets.length, name: folderNode.label })
        : t('sidebarUi.openingCount', { count: toLaunch.length, noun: toLaunch.length === 1 ? t('sidebarUi.connectionOne') : t('sidebarUi.connectionMany'), name: folderNode.label }),
      life: 2800
    });
  }, [collectFolderConnections, nodes, onOpenSSHConnection, onOpenVncConnection, notifySessionOpened, showToast]);

  const handleDropToFavoritesRail = useCallback((e) => {
    try {
      const raw = e?.dataTransfer?.getData('application/nodeterm-connection');
      let payload = raw ? JSON.parse(raw) : null;
      if (!payload && window.draggedConnectionNodeRef?.current) {
        payload = window.draggedConnectionNodeRef.current;
      }
      if (!payload?.key) return;
      const sourceNode = findNodeByKey(nodes, payload.key);
      if (!sourceNode) return;
      const conn = connectionHelpers.fromSidebarNode(sourceNode);
      if (!conn) return;
      if (isFavorite(conn)) {
        showToast && showToast({
          severity: 'info',
          summary: t('sidebarUi.favorites'),
          detail: t('sidebarUi.alreadyFavorite', { name: sourceNode.label }),
          life: 2200
        });
        return;
      }
      toggleFavorite(conn);
      bumpFavoritesRevision();
      showToast && showToast({
        severity: 'success',
        summary: t('sidebarUi.addedFavorite'),
        detail: t('sidebarUi.addedFavoriteDetail', { name: sourceNode.label }),
        life: 2400
      });
    } catch (err) {
      console.warn('Error dropping connection to favorites:', err);
    }
  }, [nodes, bumpFavoritesRevision, showToast]);

  // Drag and drop: solo muta el árbol completo en estado (nunca el value truncado del Tree).
  const onDragDrop = (event) => {
    if (showFavoritesView && viewMode === 'connections') {
      onFavoritesDragDrop(event);
      return;
    }

    const { dragNode, dropNode, dropPoint, dropIndex } = event || {};
    if (isShowMoreTreeNode(dragNode) || isShowMoreTreeNode(dropNode)) {
      return;
    }
    if (!dragNode?.key) {
      return;
    }

    // No mover la raíz de un vault (solo su contenido)
    if (isVaultRoot(dragNode)) {
      showToast && showToast({
        severity: 'warn',
        summary: t('sidebarUi.notAllowed'),
        detail: t('sidebarUi.cannotMoveVaultRoot'),
        life: 2500
      });
      return;
    }

    if (dropNode?.key) {
      const dropInFull = findNodeInTree(nodes, dropNode.key);
      if (dropPoint === 0 && dropInFull && !isTreeFolderNode(dropInFull)) {
        showToast && showToast({
          severity: 'warn',
          summary: t('sidebarUi.notAllowed'),
          detail: t('sidebarUi.cannotDropIntoSession'),
          life: 3000
        });
        return;
      }

      // No soltar dentro de un vault bloqueado
      if (
        dropPoint === 0 &&
        dropInFull &&
        isVaultRoot(dropInFull) &&
        dropInFull.data?.locked
      ) {
        showToast && showToast({
          severity: 'warn',
          summary: t('sidebarUi.vaultLocked'),
          detail: t('sidebarUi.unlockVaultMove'),
          life: 3000
        });
        return;
      }

      if (isDescendantInFullTree(nodes, dragNode.key, dropNode.key)) {
        showToast && showToast({
          severity: 'warn',
          summary: t('sidebarUi.notAllowed'),
          detail: t('sidebarUi.cannotMoveIntoSelf'),
          life: 2500
        });
        return;
      }
    }

    setNodes((prevNodes) => {
      const result = moveNodeFromTreeEvent(prevNodes || [], {
        dragNode,
        dropNode,
        dropPoint,
        dropIndex,
        value: event?.value
      });
      return result?.nodes ?? prevNodes;
    });
  };

  // Eventos globales para acciones de acceso rápido desde Home
  useEffect(() => {
    if (embedded) return undefined;
    const handleOpenPasswords = () => {
      const hasMaster = Boolean(typeof window !== 'undefined' && window.__nodetermHasMasterKey);
      if (!hasMaster && !localStorage.getItem('passwords_encrypted')) {
        try {
          window.toast?.current?.show?.({
            severity: 'info',
            summary: t('sidebarUi.masterKey'),
            detail: t('sidebarUi.createMasterHome'),
            life: 4500
          });
        } catch (_) { /* noop */ }
        window.dispatchEvent(new CustomEvent('focus-master-key-setup'));
      }
      revealSidebarView('passwords');
    };
    const handleOpenDocuments = () => {
      revealSidebarView('documents');
    };
    const handleOpenSettings = () => setShowSettingsDialog(true);
    const handleOpenExplorerDialog = () => {
      setShowUnifiedConnectionDialog && setShowUnifiedConnectionDialog(true);
    };
    window.addEventListener('open-password-manager', handleOpenPasswords);
    window.addEventListener('open-documents-sidebar', handleOpenDocuments);
    window.addEventListener('open-settings-dialog', handleOpenSettings);
    window.addEventListener('open-explorer-dialog', handleOpenExplorerDialog);
    return () => {
      window.removeEventListener('open-password-manager', handleOpenPasswords);
      window.removeEventListener('open-documents-sidebar', handleOpenDocuments);
      window.removeEventListener('open-settings-dialog', handleOpenSettings);
      window.removeEventListener('open-explorer-dialog', handleOpenExplorerDialog);
    };
  }, [setShowSettingsDialog, setShowUnifiedConnectionDialog, revealSidebarView]);


  // Escuchar evento para abrir el diálogo de crear grupo desde la vista de passwords
  useEffect(() => {
    if (embedded) return undefined;
    const handleOpenCreateGroupDialog = () => {
      setShowCreateGroupDialog(true);
    };
    window.addEventListener('open-create-group-dialog', handleOpenCreateGroupDialog);
    return () => {
      window.removeEventListener('open-create-group-dialog', handleOpenCreateGroupDialog);
    };
  }, [setShowCreateGroupDialog]);

  // Registrar callbacks para el menú contextual.
  // La copia del launcher no pisa el ref: los diálogos siguen viviendo en la sidebar de la app.
  useEffect(() => {
    if (embedded) return undefined;
    if (sidebarCallbacksRef) {
      // Preservar callbacks existentes y agregar/actualizar los del sidebar
      sidebarCallbacksRef.current = {
        ...sidebarCallbacksRef.current,
        launchFavoriteFolder: (folderNode) => {
          launchFavoriteFolderConnections(folderNode);
        },
        createFolder: (parentKey) => {
          createFolderInSidebar(parentKey ?? null);
        },

        duplicateSSH: (node, options = {}) => {
          const nodesCopy = deepCopy(nodes);
          const duplicatedNode = createDuplicatedConnectionNode(node, { keyPrefix: 'ssh' });
          const result = insertDuplicatedNode(nodesCopy, node, duplicatedNode, options);
          if (!result.ok) {
            showToast && showToast({
              severity: 'warn',
              summary: t('sidebarUi.duplicateFailed'),
              detail: duplicateErrorToastDetail(result.error),
              life: 3000
            });
            return;
          }
          setNodes(() => logSetNodes('Sidebar-DuplicateSSH', nodesCopy));
          showToast && showToast({
            severity: 'success',
            summary: t('sidebarUi.duplicated'),
            detail: t('sidebarUi.sshDuplicated', { name: node.label }),
            life: 3000
          });
        },

        duplicateRDP: (node, options = {}) => {
          const nodesCopy = deepCopy(nodes);
          const duplicatedNode = createDuplicatedConnectionNode(node, { keyPrefix: 'rdp' });
          const result = insertDuplicatedNode(nodesCopy, node, duplicatedNode, options);
          if (!result.ok) {
            showToast && showToast({
              severity: 'warn',
              summary: t('sidebarUi.duplicateFailed'),
              detail: duplicateErrorToastDetail(result.error),
              life: 3000
            });
            return;
          }
          setNodes(() => logSetNodes('Sidebar-DuplicateRDP', nodesCopy));
          showToast && showToast({
            severity: 'success',
            summary: t('sidebarUi.duplicated'),
            detail: t('sidebarUi.rdpDuplicated', { name: node.label }),
            life: 3000
          });
        },

        duplicateVNC: (node, options = {}) => {
          const nodesCopy = deepCopy(nodes);
          const duplicatedNode = createDuplicatedConnectionNode(node, { keyPrefix: 'vnc' });
          const result = insertDuplicatedNode(nodesCopy, node, duplicatedNode, options);
          if (!result.ok) {
            showToast && showToast({
              severity: 'warn',
              summary: t('sidebarUi.duplicateFailed'),
              detail: duplicateErrorToastDetail(result.error),
              life: 3000
            });
            return;
          }
          setNodes(() => logSetNodes('Sidebar-DuplicateVNC', nodesCopy));
          showToast && showToast({
            severity: 'success',
            summary: t('sidebarUi.duplicated'),
            detail: t('sidebarUi.vncDuplicated', { name: node.label }),
            life: 3000
          });
        },

        duplicateFolder: (node) => {
          // Duplicar carpeta con todo su contenido
          const nodesCopy = deepCopy(nodes);
          const newKey = `folder_${Date.now()}_${Math.floor(Math.random() * 1000000)}`;

          // Función recursiva para duplicar un nodo y todos sus hijos
          const duplicateNodeRecursive = (originalNode) => {
            const newNode = {
              ...originalNode,
              key: `${originalNode.key}_copy_${Date.now()}_${Math.floor(Math.random() * 1000000)}`,
              uid: `${originalNode.uid}_copy_${Date.now()}_${Math.floor(Math.random() * 1000000)}`,
              label: originalNode.droppable ? `${originalNode.label} (${t('sidebarUi.copySuffix')})` : originalNode.label
            };

            if (originalNode.children && originalNode.children.length > 0) {
              newNode.children = originalNode.children.map(child => duplicateNodeRecursive(child));
            }

            return newNode;
          };

          const duplicatedFolder = duplicateNodeRecursive(node);

          // Buscar el nodo original para encontrar su posición
          const findNodePosition = (nodes, targetKey) => {
            for (let i = 0; i < nodes.length; i++) {
              if (nodes[i].key === targetKey) {
                return { parentNodes: nodes, index: i, isRoot: true };
              }
              if (nodes[i].children) {
                for (let j = 0; j < nodes[i].children.length; j++) {
                  if (nodes[i].children[j].key === targetKey) {
                    return { parentNodes: nodes[i].children, index: j, isRoot: false };
                  }
                }
                const found = findNodePosition(nodes[i].children, targetKey);
                if (found) return found;
              }
            }
            return null;
          };

          const position = findNodePosition(nodesCopy, node.key);
          if (position) {
            position.parentNodes.splice(position.index + 1, 0, duplicatedFolder);
            setNodes(() => logSetNodes('Sidebar-DuplicateFolder', nodesCopy));
            showToast && showToast({
              severity: 'success',
              summary: t('sidebarUi.duplicated'),
              detail: t('sidebarUi.folderDuplicated', { name: node.label }),
              life: 3000
            });
          }
        },

        editFolder: (node) => {
          if (isFavoriteGroupFolderNode(node)) {
            setViewMode('connections');
            setShowFavoritesView(true);
            setParentNodeKey(FAVORITES_ROOT_KEY);
            setEditingNode(node);
            setFolderName(node.label);
            setFolderColor(node.color || getThemeDefaultColor((activeTreeAppearance.iconTheme || 'nord').toLowerCase()));
            setFolderIcon(node.folderIcon && node.folderIcon !== 'favorites' ? node.folderIcon : null);
            setFolderBadge(node.badge || '');
            setFolderSmartFilter(node.smartFilter || null);
            setShowFolderDialog(true);
            return;
          }

          // Cargar datos de la carpeta para editar
          setFolderName(node.label);
          setFolderColor(node.color || '#5e81ac');
          // Encontrar la carpeta padre
          const findParent = (nodes, targetKey, currentParent = null) => {
            for (let n of nodes) {
              if (n.children && n.children.some(child => child.key === targetKey)) {
                return n.key;
              }
              if (n.children) {
                const found = findParent(n.children, targetKey, n.key);
                if (found) return found;
              }
            }
            return currentParent;
          };
          const parentKey = findParent(nodes, node.key);
          setParentNodeKey(parentKey);
          setEditingNode(node); // Estado para saber que estamos editando
          setFolderName(node.label);
          setFolderColor(node.color || getThemeDefaultColor((activeTreeAppearance.iconTheme || 'nord').toLowerCase()));
          setFolderIcon(node.folderIcon || null);
          setShowFolderDialog(true);
        },
        deleteNode: (nodeKey, nodeLabel) => {
          if (isFavoritesRootKey(nodeKey)) {
            return;
          }

          if (isFavoriteShortcutKey(nodeKey)) {
            const favoriteId = getFavoriteIdFromShortcutKey(nodeKey);
            if (favoriteId) {
              removeFavorite(favoriteId);
              bumpFavoritesRevision();
              showToast && showToast({
                severity: 'success',
                summary: t('sidebarUi.removedFavorite'),
                detail: t('sidebarUi.removedFavoriteDetail', { name: nodeLabel }),
                life: 3000
              });
            }
            if (hideContextMenu) hideContextMenu();
            return;
          }

          if (isFavoriteGroupFolderKey(nodeKey)) {
            const groupId = getFavoriteGroupIdFromKey(nodeKey);
            const executeFavoriteGroupDeletion = () => {
              try {
                favoriteGroupsStore.deleteGroup(groupId);
                bumpFavoritesRevision();
                showToast && showToast({
                  severity: 'success',
                  summary: t('sidebarUi.deleted'),
                  detail: t('sidebarUi.deletedDetail', { name: nodeLabel }),
                  life: 3000
                });
                if (hideContextMenu) hideContextMenu();
              } catch (error) {
                showToast && showToast({
                  severity: 'error',
                  summary: 'Error',
                  detail: error?.message || t('sidebarUi.deleteError', { name: nodeLabel }),
                  life: 5000
                });
              }
            };

            appConfirm({
              message: t('sidebarUi.confirmDeleteFavFolder', { name: nodeLabel }),
              header: t('sidebarUi.confirmHeader'),
              severity: 'danger',
              acceptLabel: t('sidebarUi.delete'),
              rejectLabel: t('sidebarUi.cancel'),
              accept: executeFavoriteGroupDeletion
            });
            return;
          }

          // Buscar el nodo para determinar si tiene hijos
          const findNodeByKey = (nodes, targetKey) => {
            for (const node of nodes) {
              if (node.key === targetKey) {
                return node;
              }
              if (node.children && Array.isArray(node.children)) {
                const found = findNodeByKey(node.children, targetKey);
                if (found) return found;
              }
            }
            return null;
          };

          const targetNode = findNodeByKey(nodes, nodeKey);
          const hasChildren = targetNode && targetNode.children && targetNode.children.length > 0;

          // Función para ejecutar la eliminación (mueve a papelera)
          const executeDeletion = () => {

            const removeNodeFromTree = (list, targetKey) => {
              if (!Array.isArray(list)) {
                return [];
              }

              return list
                .filter(node => node.key !== targetKey)
                .map(node => {
                  if (node.children && Array.isArray(node.children)) {
                    const nextChildren = removeNodeFromTree(node.children, targetKey);
                    if (nextChildren !== node.children) {
                      return { ...node, children: nextChildren };
                    }
                  }
                  return node;
                });
            };

            try {
              // Guardar el nodo completo en la papelera antes de eliminarlo
              const deletedNode = targetNode ? JSON.parse(JSON.stringify(targetNode)) : null;
              moveToTrash(nodeKey, nodeLabel, deletedNode);
              if (deletedNode) {
                removeFavoritesForTreeNode(deletedNode);
                bumpFavoritesRevision();
              }

              const newNodes = removeNodeFromTree(nodes, nodeKey);
              // Borrado intencional (p. ej. carpeta Wallix grande): permitir shrink en el próximo save
              requestNextVaultShrink();
              setNodes(() => logSetNodes('Sidebar-Delete', newNodes));

              showToast && showToast({
                severity: 'success',
                summary: t('sidebarUi.movedToTrash'),
                detail: t('sidebarUi.movedToTrashDetail', { name: nodeLabel }),
                life: 3000
              });

              // Cerrar menú contextual inmediatamente
              if (hideContextMenu) {
                hideContextMenu();
              }

            } catch (error) {
              console.error('❌ Error en deleteNode:', error);
              showToast && showToast({
                severity: 'error',
                summary: 'Error',
                detail: t('sidebarUi.deleteFailedDetail', { name: nodeLabel, message: error.message }),
                life: 5000
              });
            }
          };

          // Mostrar diálogo de confirmación antes de eliminar
          const message = hasChildren
            ? t('sidebarUi.confirmDeleteFolder', { name: nodeLabel })
            : t('sidebarUi.confirmDeleteItem', { name: nodeLabel });

          appConfirm({
            message: message,
            header: t('sidebarUi.confirmHeader'),
            severity: 'danger',
            acceptLabel: t('sidebarUi.delete'),
            rejectLabel: t('sidebarUi.cancel'),
            accept: executeDeletion
          });
        }
      };
    }
  }, [nodes, setShowFolderDialog, deepCopy, findNodeByKey, showToast, confirmDialog,
    setEditingNode, setFolderName, setParentNodeKey, setNodes, openEditSSHDialog, bumpFavoritesRevision,
    createFolderInSidebar]);




  const sidebarTypographyStyle = useMemo(() => {
    const stack = buildSidebarFontStack(explorerFont);
    return {
      '--sidebar-font-family': stack,
      '--sidebar-font-size': `${explorerFontSize}px`,
      fontFamily: stack
    };
  }, [explorerFont, explorerFontSize]);

  const notifySessionOpened = useCallback(() => {
    if (typeof onSessionOpened === 'function') onSessionOpened();
  }, [onSessionOpened]);

  // Función interna para el menú contextual del área del árbol
  // const onTreeAreaContextMenu = (event) => {
  //   event.preventDefault();
  //   event.stopPropagation();
  //   // Aquí se podría mostrar un menú contextual propio si se desea
  // };
  // nodeTemplate adaptado de App.js
  const nodeTemplate = (node, options) => {
    if (node.data?.isShowMoreBtn) {
      return (
        <div 
          className="flex align-items-center gap-2 p-1" 
          style={{ 
            color: '#89b4fa', 
            fontStyle: 'italic', 
            cursor: 'pointer',
            fontWeight: 'bold',
            paddingLeft: '4px',
            width: '100%'
          }}
          onClick={(e) => {
            e.stopPropagation();
            setFolderLimits(prev => ({
              ...prev,
              [node.data.parentKey]: node.data.targetLimit
            }));
          }}
        >
          <span className="pi pi-plus-circle" style={{ fontSize: '14px' }} />
          <span>{node.label}</span>
        </div>
      );
    }
    const actionNode = (isFavoriteShortcutNode(node) || isFavoriteProjectionNode(node) || node.isFavoriteSmartItem)
      ? resolveFavoriteShortcutNode(node, nodes)
      : node;
    const hasChildren = Array.isArray(node.children) && node.children.length > 0;
    const isVaultRootNode = isVaultRoot(node);
    // vault-root también es expandible (click en fila); el icono se resuelve antes en isVaultRootNode
    const isFolder = !!(node.droppable || hasChildren || isVaultRootNode || isFavoriteGroupFolderNode(node) || node.isSmartGroup);
    const isSSH = actionNode.data && actionNode.data.type === 'ssh';
    const isRDP = actionNode.data && actionNode.data.type === 'rdp';
    const isVNC = actionNode.data && (actionNode.data.type === 'vnc' || actionNode.data.type === 'vnc-guacamole');
    const isFileConnection = actionNode.data && (actionNode.data.type === 'sftp' || actionNode.data.type === 'ftp' || actionNode.data.type === 'scp');
    const isPassword = actionNode.data && actionNode.data.type === 'password';
    const isCryptoWallet = actionNode.data && actionNode.data.type === 'crypto_wallet';
    const isApiKey = actionNode.data && actionNode.data.type === 'api_key';
    const isSecureNote = actionNode.data && actionNode.data.type === 'secure_note';
    const isDocument = actionNode.data && (actionNode.data.type === 'document' || actionNode.data.type === 'quick-note');
    const isSSHTunnel = actionNode.data && actionNode.data.type === 'ssh-tunnel';
    // Icono según tema seleccionado para la sidebar
    let icon = null;
    let folderBadge = false;
    const themeKey = (activeTreeAppearance.iconTheme || 'nord').toLowerCase();
    const themeIcons = getSurfaceThemeIcons(iconThemes, themeKey, 'sidebar');

    const getNormalizedIcon = (rawIcon, size, key) => {
      if (!rawIcon) return null;
      const sized = sizeTreeIcon(rawIcon, size);
      const tint = resolveIconTint('sidebar', key);
      if (tint && getRebuiltGeneratedTheme('tree', key, tint)) return sized;
      return applySurfaceTint(sized, 'sidebar', key);
    };
    if (isVaultRootNode) {
      const locked = !!node.data?.locked;
      const cacheKey = `vault-root-${themeKey}-${locked}-${connectionIconSize}-${iconColorTick}`;
      icon = getCachedIcon(cacheKey, () => {
        if (locked) {
          return (
            <span
              className="pi pi-lock"
              style={{
                color: '#f38ba8',
                fontSize: `${connectionIconSize}px`
              }}
            />
          );
        }
        const vaultIcon =
          themeIcons.vault ||
          iconThemes.material?.icons?.vault ||
          iconThemes.nord?.icons?.vault;
        return vaultIcon
          ? getNormalizedIcon(vaultIcon, connectionIconSize, themeKey)
          : null;
      });
    } else if (isSSH) {
      // Verificar si tiene icono personalizado (ignorar 'default' para usar el icono del tema)
      if (node.data?.customIcon && node.data.customIcon !== 'default' && SSHIconPresets[node.data.customIcon.toUpperCase()]) {
        const preset = SSHIconPresets[node.data.customIcon.toUpperCase()];
        const cacheKey = `ssh-custom-${node.data.customIcon}-${connectionIconSize}`;
        icon = getCachedIcon(cacheKey, () => <SSHIconRenderer preset={preset} pixelSize={connectionIconSize} />);
      } else {
        // Usar icono del tema unificado
        const cacheKey = `ssh-default-${connectionIconSize}-${themeKey}-${iconColorTick}`;
        icon = getCachedIcon(cacheKey, () => getNormalizedIcon(themeIcons.ssh, connectionIconSize, themeKey));
      }
    } else if (isRDP) {
      const cacheKey = `rdp-${connectionIconSize}-${themeKey}-${iconColorTick}`;
      icon = getCachedIcon(cacheKey, () => getNormalizedIcon(themeIcons.rdp, connectionIconSize, themeKey) || '🖥️');
    } else if (isVNC) {
      const cacheKey = `vnc-${connectionIconSize}-${themeKey}-${iconColorTick}`;
      icon = getCachedIcon(cacheKey, () => getNormalizedIcon(themeIcons.vnc || themeIcons.rdp, connectionIconSize, themeKey) || '🖥️');
    } else if (isPassword) {
      const cacheKey = `password-${connectionIconSize}`;
      icon = getCachedIcon(cacheKey, () => <span className="pi pi-lock" style={{ color: '#E91E63', fontSize: `${connectionIconSize}px` }} />);
    } else if (isCryptoWallet) {
      const cacheKey = `crypto_wallet-${connectionIconSize}`;
      icon = getCachedIcon(cacheKey, () => <span className="pi pi-wallet" style={{ color: '#F7931A', fontSize: `${connectionIconSize}px` }} />);
    } else if (isApiKey) {
      const cacheKey = `api_key-${connectionIconSize}`;
      icon = getCachedIcon(cacheKey, () => <span className="pi pi-key" style={{ color: '#00BCD4', fontSize: `${connectionIconSize}px` }} />);
    } else if (isSecureNote) {
      const cacheKey = `secure_note-${connectionIconSize}`;
      icon = getCachedIcon(cacheKey, () => <span className="pi pi-file-edit" style={{ color: '#9C27B0', fontSize: `${connectionIconSize}px` }} />);
    } else if (isDocument) {
      const cacheKey = `document-${connectionIconSize}`;
      icon = getCachedIcon(cacheKey, () => <span className="pi pi-file" style={{ color: '#64b5f6', fontSize: `${connectionIconSize}px` }} />);
    } else if (isSSHTunnel) {
      // Icono para túneles SSH con indicador de estado
      const tunnelStatus = node.data?.tunnelStatus || 'stopped';
      const cacheKey = `ssh-tunnel-${tunnelStatus}-${connectionIconSize}`;
      icon = getCachedIcon(cacheKey, () => {
        const statusColors = {
          active: '#a6e3a1',
          connecting: '#89b4fa',
          error: '#f38ba8',
          stopped: '#6c7086'
        };
        return (
          <span className="pi pi-share-alt" style={{ color: statusColors[tunnelStatus] || '#89b4fa', fontSize: `${connectionIconSize}px` }} />
        );
      });
    } else if (isFileConnection) {
      const protocol = node.data?.protocol || node.data?.type || 'sftp';
      const cacheKey = `file-${protocol}-${connectionIconSize}-${themeKey}-${iconColorTick}`;
      icon = getCachedIcon(cacheKey, () => {
        const themeIcon = themeIcons[protocol] || iconThemes['material']?.icons?.[protocol];
        if (themeIcon) {
          const connectionColor = getThemeDefaultColor(themeKey);
          const normalizedIcon = getNormalizedIcon(themeIcon, connectionIconSize, themeKey);
          if (resolveIconTint('sidebar', themeKey)) return normalizedIcon;
          return modifySVGColors(normalizedIcon, connectionColor, themeKey);
        } else {
          return <span className="pi pi-folder" style={{ color: '#89b4fa', fontSize: `${connectionIconSize}px` }} />;
        }
      });
    } else if (isFolder) {
      const isFavoritesTreeView = showFavoritesView && viewMode === 'connections';
      const keepOwnFolderIcon = node.isFavoriteFolderShortcut || node.isFavoriteFolderProjection;
      const resolvedPreset = resolveFolderPreset(node.folderIcon) || resolveFolderPreset(node.data?.customIcon);
      if (resolvedPreset) {
        folderBadge = true;
        const cacheKey = `folder-badge-${resolvedPreset.id}-${folderIconSize}`;
        icon = getCachedIcon(cacheKey, () => (
          <FolderIconRenderer preset={resolvedPreset} pixelSize={folderIconSize} />
        ));
      } else if (isFavoritesTreeView && !keepOwnFolderIcon && (!node.folderIcon || node.folderIcon === 'favorites')) {
        folderBadge = true;
        const cacheKey = `fav-folder-${folderIconSize}`;
        icon = getCachedIcon(cacheKey, () => <FolderIconRenderer preset={FolderIconPresets.FAVORITES} pixelSize={folderIconSize} />);
      } else {
        const hasCustomColor = node.color && !isDefaultThemeColor(node.color);
        const folderColor = hasCustomColor ? node.color : getThemeDefaultColor(themeKey);
        const cacheKey = `folder-default-${themeKey}-${folderColor}-${folderIconSize}-${options.expanded ? 'open' : 'closed'}-${iconColorTick}`;
        icon = getCachedIcon(cacheKey, () => {
          const baseIcon = options.expanded ? themeIcons.folderOpen : themeIcons.folder;
          if (baseIcon) {
            const normalizedIcon = getNormalizedIcon(baseIcon, folderIconSize, themeKey);
            if (!hasCustomColor && resolveIconTint('sidebar', themeKey)) return normalizedIcon;
            return modifySVGColors(normalizedIcon, folderColor, themeKey, 0);
          } else {
            return <span 
              className={options.expanded ? "pi pi-folder-open" : "pi pi-folder"} 
              style={{ color: folderColor, fontSize: `${folderIconSize}px` }} 
            />;
          }
        });
      }
    } else {
      icon = getNormalizedIcon(themeIcons.file, connectionIconSize, themeKey) || themeIcons.file;
    }

    // Determinar el título según el tipo de nodo
    let title = t('sidebarUi.rightClickOptions');
    if (isSSH) {
      title += " | Doble click para abrir terminal SSH";
    } else if (isRDP) {
      title += " | Doble click para conectar RDP";
    } else if (isVNC) {
      title += " | Doble click para conectar VNC";
    } else if (isFileConnection) {
      const protocolLabel = (node.data?.protocol || node.data?.type || 'SFTP').toUpperCase();
      title += ` | Doble click para abrir explorador ${protocolLabel}`;
    }

    // Detectar si tiene icono personalizado (para ajustar alineación del texto)
    const isConnection = !isFolder && (isSSH || isRDP || isVNC || isFileConnection || isSSHTunnel);
    const hasOpenSession = isConnection && openSessionNodeKeys?.has?.(actionNode.key);
    const showTunnelActiveDot = isSSHTunnel && node.data?.tunnelStatus === 'active';
    const isProtocolTree = activeTreeAppearance.treeTheme === 'protocol';
    if (isProtocolTree && isFolder && !(isVaultRootNode && node.data?.locked)) {
      folderBadge = false;
      icon = sizeTreeIcon(options.expanded ? (
        <svg className="protocol-folder-icon" viewBox="0 0 16 16" width="20" height="20" fill="none" aria-hidden="true">
          <path
            d="M2 4.5h4.2l1.1 1.2H14V6.2l-1.2 5.3H3.1L2 6.2V4.5z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M2 6.2h11.2"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <svg className="protocol-folder-icon" viewBox="0 0 16 16" width="20" height="20" fill="none" aria-hidden="true">
          <path
            d="M2.2 4.2h4l1.2 1.2H13.8v6.4H2.2V4.2z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      ), folderIconSize);
    }
    const iconSlotSize = isFolder ? (folderIconSize || 20) : (connectionIconSize || 20);
    const iconSlotClass = [
      'sidebar-node-icon-slot',
      folderBadge ? 'sidebar-node-icon-slot--badge' : ''
    ].filter(Boolean).join(' ');

    const isInlineRenaming = inlineRenamingKey === node.key;

    const isFavoritesTreeNode = showFavoritesView && viewMode === 'connections';
    const protocolBadgeInfo = isProtocolTree && !isFolder ? protocolBadge(actionNode) : null;
    const protocolMetaText = protocolBadgeInfo ? protocolRowMeta(actionNode) : '';
    const folderLeafConnections = (isFolder && (isFavoritesTreeNode || isProtocolTree)) ? collectFolderConnections(node) : [];
    const folderActiveCount = folderLeafConnections.reduce(
      (sum, connNode) => sum + (openSessionNodeKeys?.has?.(connNode.key) ? 1 : 0),
      0
    );
    const favHostToCopy = actionNode?.data?.host || actionNode?.data?.hostname || '';
    const isFavTreeConnection = isFavoritesTreeNode && isConnection;

    const handleFolderRowClick = (e) => {
      if (!isFolder || isInlineRenaming) return;
      // Evitar conflicto con acciones específicas dentro del nodo (ej: refresh Wallix o launch)
      if (e.target && typeof e.target.closest === 'function' && (e.target.closest('.pi-refresh') || e.target.closest('.fav-hover-action-btn'))) return;
      setExpandedKeys((prev) => {
        const current = prev || {};
        const next = { ...current };
        if (next[node.key]) {
          delete next[node.key];
        } else {
          next[node.key] = true;
        }
        return next;
      });
    };

    // Render básico, puedes añadir acciones/contextual aquí
    return (
      <div className="sidebar-tree-node-row flex align-items-center gap-1"
        onClick={handleFolderRowClick}
        onContextMenu={options.onNodeContextMenu ? (e) => {
          e.preventDefault();
          e.stopPropagation();
          options.onNodeContextMenu(e, favoriteContextNode(node, nodes));
        } : undefined}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (detailsPanelTimeoutRef.current) {
            clearTimeout(detailsPanelTimeoutRef.current);
            detailsPanelTimeoutRef.current = null;
          }
          if (isSSH && onOpenSSHConnection) {
            onOpenSSHConnection(actionNode, nodes);
            notifySessionOpened();
          } else if (isRDP && sidebarCallbacksRef?.current?.connectRDP) {
            sidebarCallbacksRef.current.connectRDP(actionNode);
            notifySessionOpened();
          } else if (isVNC && onOpenVncConnection) {
            onOpenVncConnection(actionNode, nodes);
            notifySessionOpened();
          } else if (isFileConnection && sidebarCallbacksRef?.current?.openFileConnection) {
            sidebarCallbacksRef.current.openFileConnection(actionNode, nodes);
            notifySessionOpened();
          } else if (isSSHTunnel && sidebarCallbacksRef?.current?.openSSHTunnel) {
            sidebarCallbacksRef.current.openSSHTunnel(actionNode, nodes);
            notifySessionOpened();
          } else if (actionNode.data && ['password', 'crypto_wallet', 'api_key', 'secure_note'].includes(actionNode.data.type)) {
            const openKey = node.sourceKey || node.favoriteId || actionNode.data?.id || actionNode.key;
            const payload = {
              key: openKey,
              label: actionNode.label || actionNode.name,
              title: actionNode.label || actionNode.name,
              type: actionNode.data.type,
              mode: 'permanent',
              ...actionNode.data,
              id: openKey
            };
            window.dispatchEvent(new CustomEvent('open-password-tab', { detail: payload }));
            notifySessionOpened();
          } else if (actionNode.data && actionNode.data.type === 'library-file') {
            const openKey = node.sourceKey || actionNode.key;
            window.dispatchEvent(new CustomEvent('open-library-file-tab', {
              detail: {
                key: openKey,
                label: actionNode.label || actionNode.name,
                data: actionNode.data
              }
            }));
            notifySessionOpened();
          } else if (actionNode.data && ['document', 'quick-note'].includes(actionNode.data.type)) {
            const openKey = node.sourceKey || node.favoriteId || actionNode.data?.id || actionNode.key;
            window.dispatchEvent(new CustomEvent('open-document-tab', {
              detail: {
                key: openKey,
                label: actionNode.label || actionNode.name,
                data: actionNode.data
              }
            }));
            notifySessionOpened();
          }
        }}
        style={{
          cursor: 'pointer',
          ...sidebarTypographyStyle,
          display: 'flex',
          alignItems: 'center',
          gap: `${Math.max(3, Math.round((folderIconSize || 20) * 0.12))}px`
        }}
        title={title}
        data-connection-type={isSSH ? 'ssh' : (isRDP ? 'rdp' : (isVNC ? 'vnc' : (isSSHTunnel ? 'ssh-tunnel' : null)))}
        data-node-type={isFolder ? 'folder' : 'connection'}
        data-node-key={node.key}
      >
        {protocolBadgeInfo ? (
          <span className={`protocol-badge protocol-badge--${protocolBadgeInfo.tone}`} data-tone={protocolBadgeInfo.tone}>
            {protocolBadgeInfo.tone === 'bastion' && (
              <svg className="protocol-badge-shield" viewBox="0 0 12 12" width="10" height="10" fill="none" aria-hidden="true">
                <path
                  d="M6 1.4 10 2.8v3.1c0 2.1-1.55 3.55-4 4.5-2.45-.95-4-2.4-4-4.5V2.8L6 1.4z"
                  stroke="currentColor"
                  strokeWidth="1.25"
                  strokeLinejoin="round"
                />
              </svg>
            )}
            {protocolBadgeInfo.label}
          </span>
        ) : (
        <span
          className={iconSlotClass}
          style={{
            minWidth: folderBadge ? undefined : iconSlotSize,
            width: folderBadge ? undefined : iconSlotSize,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            height: `${iconSlotSize}px`,
            position: 'relative',
            '--sidebar-icon-slot-size': `${iconSlotSize}px`
          }}
        >
          {icon}
          {themeKey === 'nodetermbasic' && (isSSH || isRDP) && (
            <span className={isSSH ? 'ssh-connection-tag' : 'rdp-connection-tag'}>
              {isSSH ? 'SSH' : 'RDP'}
            </span>
          )}
        </span>
        )}
        {isInlineRenaming ? (
          <InputText
            ref={inlineRenameInputRef}
            value={inlineRenameValue}
            onChange={(e) => setInlineRenameValue(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') {
                e.preventDefault();
                commitInlineFolderRename();
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                cancelInlineFolderRename();
                e.currentTarget.blur();
              }
            }}
            onBlur={commitInlineFolderRename}
            className="sidebar-inline-rename-input"
            style={{
              flex: 1,
              minWidth: 0,
              height: 22,
              padding: '0 4px',
              fontSize: 'inherit',
              fontFamily: 'inherit',
              marginLeft: (isSSH || isRDP || isVNC) && themeKey === 'nodetermbasic' ? '6px' : '0px'
            }}
          />
        ) : isProtocolTree ? (
          <span className="protocol-row-text">
            <span className="node-label" style={{
              margin: 0,
              padding: 0,
              lineHeight: 'normal',
              fontFamily: sidebarTypographyStyle.fontFamily,
              fontSize: sidebarTypographyStyle['--sidebar-font-size']
            }}>{node.label}</span>
            {isFolder && folderLeafConnections.length > 0 && (
              <span className="protocol-folder-count">({folderLeafConnections.length})</span>
            )}
            {protocolMetaText ? (
              <span className="protocol-meta">{protocolMetaText}</span>
            ) : null}
          </span>
        ) : (
          <span className="node-label" style={{
            flex: 1,
            marginLeft: (isSSH || isRDP || isVNC) && themeKey === 'nodetermbasic' ? '6px' : '0px',
            margin: 0,
            padding: 0,
            lineHeight: 'normal',
            fontFamily: sidebarTypographyStyle.fontFamily,
            fontSize: sidebarTypographyStyle['--sidebar-font-size']
          }}>{node.label}</span>
        )}
        {isFolder && isFavoritesTreeNode && node.isSmartGroup && (
          <span
            className="pi pi-bolt fav-smart-indicator"
            title={tHome('sidebar.smartFolder')}
          />
        )}
        {isFolder && isFavoritesTreeNode && node.badge && (
          <span
            className="fav-folder-badge"
            style={node.color ? { borderColor: node.color, color: node.color } : undefined}
          >
            {node.badge}
          </span>
        )}
        {isFolder && isFavoritesTreeNode && !isProtocolTree && folderLeafConnections.length > 0 && (
          <span
            className={`fav-folder-count${folderActiveCount > 0 ? ' has-active' : ''}`}
            title={folderActiveCount > 0
              ? tHome('sidebar.activeOfTotal', { active: folderActiveCount, total: folderLeafConnections.length })
              : tHome('sidebar.connectionCount', { count: folderLeafConnections.length })}
          >
            {folderActiveCount > 0 ? `${folderActiveCount}/${folderLeafConnections.length}` : folderLeafConnections.length}
          </span>
        )}
        {isFolder && isFavoritesTreeNode && folderLeafConnections.length > 0 && (
          <button
            type="button"
            className="node-connect-btn fav-hover-action-btn"
            title={tHome('sidebar.openGroup')}
            aria-label={tHome('sidebar.openGroup')}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              launchFavoriteFolderConnections(node);
            }}
            onDoubleClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <span className="pi pi-play" aria-hidden="true" />
          </button>
        )}
        {isFavTreeConnection ? (
          <span className="fav-hover-actions">
            {typeof options.onConnectNode === 'function' && (
              <button
                type="button"
                className="fav-hover-action-btn"
                title={hasOpenSession ? tHome('sidebar.openNewTab') : tHome('sidebar.connect')}
                aria-label={tHome('sidebar.connect')}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  options.onConnectNode(node);
                }}
              >
                <span className="pi pi-play" aria-hidden="true" />
              </button>
            )}
            {isSSH && sidebarCallbacksRef?.current?.openFileConnection && (
              <button
                type="button"
                className="fav-hover-action-btn"
                title={tHome('sidebar.openSftp')}
                aria-label={tHome('sidebar.openSftp')}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  sidebarCallbacksRef.current.openFileConnection(actionNode, nodes);
                  notifySessionOpened();
                }}
              >
                <span className="pi pi-folder-open" aria-hidden="true" />
              </button>
            )}
            {favHostToCopy && (
              <button
                type="button"
                className="fav-hover-action-btn"
                title={tHome('sidebar.copyHostTitle', { host: favHostToCopy })}
                aria-label={tHome('sidebar.copyHost')}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  navigator.clipboard?.writeText?.(favHostToCopy);
                  showToast && showToast({
                    severity: 'info',
                    summary: tHome('sidebar.copied'),
                    detail: tHome('sidebar.copiedDetail', { host: favHostToCopy }),
                    life: 1800
                  });
                }}
              >
                <span className="pi pi-copy" aria-hidden="true" />
              </button>
            )}
            {isFavoriteShortcutNode(node) && node.favoriteId && (
              <button
                type="button"
                className="fav-hover-action-btn fav-hover-action-btn--star"
                title={tHome('sidebar.removeFavorite')}
                aria-label={tHome('sidebar.removeFavorite')}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  removeFavorite(node.favoriteId);
                  bumpFavoritesRevision();
                }}
              >
                <span className="pi pi-star-fill" aria-hidden="true" />
              </button>
            )}
          </span>
        ) : (
          isConnection && !hasOpenSession && !showTunnelActiveDot && typeof options.onConnectNode === 'function' && (
            <button
              type="button"
              className="node-connect-btn"
              title={tHome('sidebar.connect')}
              aria-label={tHome('sidebar.connect')}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                options.onConnectNode(node);
              }}
              onDoubleClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
            >
              <span className="pi pi-play" aria-hidden="true" />
            </button>
          )
        )}
        {/* Indicador derecho: misma columna que el refresco Wallix */}
        {(hasOpenSession || showTunnelActiveDot) && (
          <span
            className={`session-active-dot${showTunnelActiveDot ? ' session-active-dot--tunnel' : ''}`}
            title={showTunnelActiveDot ? tHome('sidebar.tunnelActive') : tHome('sidebar.sessionOpen')}
          />
        )}
        {/* Botón de refresco SOLO para la carpeta raíz importada de Wallix (tiene wallixUrl en data) */}
        {node.importedFrom === 'Wallix' && node.droppable && node.data && node.data.wallixUrl ? (
          <span
            className="pi pi-refresh wallix-refresh-btn"
            style={{ fontSize: '0.8rem', marginLeft: '6px', cursor: 'pointer' }}
            title={tHome('sidebar.refreshWallix')}
            onClick={(e) => {
              e.stopPropagation();
              if (onOpenWallixRefresh) onOpenWallixRefresh(node);
            }}
          />
        ) : null}
      </div>
    );
  };
  // Manejador global de drag start para el árbol
  // Esto permite que PrimeReact maneje el drag & drop interno (ordenación, líneas visuales)
  // mientras nosotros inyectamos los datos necesarios para drops externos (terminales)
  const handleExternalDragStart = (e) => {
    noteDragStartKey(e);
    // Intentar encontrar el nodo arrastrado buscando la marca data-node-key
    // El e.target suele ser el elemento arrastraable de PrimeReact (fila) o un hijo
    let target = e.target;
    let keyElement = null;

    if (target instanceof Element) {
      if (target.hasAttribute('data-node-key')) {
        keyElement = target;
      } else {
        keyElement = target.querySelector('[data-node-key]');
      }
    }

    if (!keyElement) return;

    const key = keyElement.getAttribute('data-node-key');
    const node = findNodeByKey(nodes, key);

    if (!node) return;

    // Lógica original de detección de tipos
    const isSSH = node.data && node.data.type === 'ssh';
    const isRDP = node.data && node.data.type === 'rdp';
    const isVNC = node.data && (node.data.type === 'vnc' || node.data.type === 'vnc-guacamole');
    const isFileConnection = node.data && (node.data.type === 'sftp' || node.data.type === 'ftp' || node.data.type === 'scp');
    const isSSHTunnel = node.data && node.data.type === 'ssh-tunnel';

    const isDraggableConnection = isSSH || isRDP || isVNC || isFileConnection || isSSHTunnel;

    if (isDraggableConnection) {
      const nodeType = isSSH ? 'ssh' : (isRDP ? 'rdp' : (isVNC ? 'vnc' : (isSSHTunnel ? 'ssh-tunnel' : (isFileConnection ? 'file-connection' : 'unknown'))));

      const connectionNodeData = {
        type: 'connection-node',
        connectionType: nodeType,
        key: node.key,
        label: node.label,
        data: node.data
      };

      // Almacenar en ref global
      if (window.draggedConnectionNodeRef) {
        window.draggedConnectionNodeRef.current = connectionNodeData;
      }

      if (window.draggedSSHNodeRef && isSSH) {
        window.draggedSSHNodeRef.current = {
          type: 'ssh-node',
          key: node.key,
          label: node.label,
          data: node.data
        };
      }

      try {
        e.dataTransfer.effectAllowed = 'copyMove';
        e.dataTransfer.setData('application/nodeterm-connection', JSON.stringify(connectionNodeData));
        if (isSSH) {
          e.dataTransfer.setData('application/nodeterm-ssh-node', JSON.stringify(connectionNodeData));
        }
      } catch (err) {
        console.warn('Error setting dataTransfer in global handler:', err);
      }
    }
  };


  // ── Determine active tab from viewMode + showFavoritesView ──────────────
  // 'connections' | 'favorites' | 'documents' | 'passwords' | 'settings'
  const activeTab = (() => {
    if (viewMode === 'localExplorer') return null; // este modo oculta las pestañas
    if (viewMode === 'documents') return 'documents';
    if (viewMode === 'passwords') return 'passwords';
    if (viewMode === 'settings') return 'settings';
    if (showFavoritesView) return 'favorites';
    return 'connections';
  })();

  const TB_ICON = {
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    width: '16px', height: '16px'
  };
  const [libraryAddAnchor, setLibraryAddAnchor] = useState(null);
  const libraryAddMenuModel = useMemo(() => ([
    {
      label: t('sidebarUi.importFolder'),
      icon: 'pi pi-folder-open',
      command: () => window.dispatchEvent(new CustomEvent('documents-sidebar:import-folder'))
    },
    {
      label: t('sidebarUi.connectWindowsFolder'),
      icon: 'pi pi-desktop',
      command: () => window.dispatchEvent(new CustomEvent('documents-sidebar:link-folder'))
    },
    {
      label: t('sidebarUi.mountNextcloud'),
      icon: 'pi pi-cloud',
      command: () => window.dispatchEvent(new CustomEvent('documents-sidebar:mount-cloud'))
    },
    { separator: true },
    {
      label: t('sidebarUi.linkLooseFiles'),
      icon: 'pi pi-file',
      command: () => window.dispatchEvent(new CustomEvent('documents-sidebar:link-files'))
    },
    {
      label: t('sidebarUi.addFromUrl'),
      icon: 'pi pi-cloud-download',
      command: () => window.dispatchEvent(new CustomEvent('documents-sidebar:add-url'))
    },
    {
      label: t('sidebarUi.pasteClipboard'),
      icon: 'pi pi-clipboard',
      command: () => window.dispatchEvent(new CustomEvent('documents-sidebar:paste'))
    }
  ]), []);
  const sessionIcons = getTintedSessionActionIcons(sessionActionIconThemes, sessionActionIconTheme || 'modern');
  void iconColorTick;

  const [documentsTreeAllExpanded, setDocumentsTreeAllExpanded] = useState(true);
  const [documentsNotesLayout, setDocumentsNotesLayout] = useState(readSavedNotesLayout);
  const [passwordsTreeAllExpanded, setPasswordsTreeAllExpanded] = useState(false);

  // Solo la sidebar principal persiste; el launcher refleja la misma vista vía LS + evento.
  useEffect(() => {
    if (embedded) return;
    try { localStorage.setItem(CONNECTIONS_LAYOUT_STORAGE_KEY, connectionsLayout); } catch {}
  }, [connectionsLayout, embedded]);

  useEffect(() => {
    setConnectionsBrowseStack([]);
  }, [showFavoritesView]);

  useEffect(() => {
    setConnectionsBrowseStack((prev) => {
      const resolved = [];
      let level = displayNodes;
      for (const key of prev) {
        const folder = (level || []).find((node) => node && node.key === key && isConnectionFolder(node));
        if (!folder) break;
        resolved.push(key);
        level = folder.children || [];
      }
      if (resolved.length === prev.length && resolved.every((key, index) => key === prev[index])) return prev;
      return resolved;
    });
  }, [displayNodes]);
  const [passwordsVaultLayout, setPasswordsVaultLayout] = useState(readSavedVaultLayout);
  const [toolsHubActive, setToolsHubActive] = useState(false);
  const [settingsTreeAllExpanded, setSettingsTreeAllExpanded] = useState(true);

  useEffect(() => {
    const onDocExpandState = (e) => {
      if (typeof e.detail?.allExpanded === 'boolean') setDocumentsTreeAllExpanded(e.detail.allExpanded);
    };
    const onDocLayoutState = (e) => {
      if (isNotesLayout(e.detail?.layout)) setDocumentsNotesLayout(e.detail.layout);
    };
    const onPassExpandState = (e) => {
      if (typeof e.detail?.allExpanded === 'boolean') setPasswordsTreeAllExpanded(e.detail.allExpanded);
    };
    const onPassLayoutState = (e) => {
      if (isVaultLayout(e.detail?.layout)) setPasswordsVaultLayout(e.detail.layout);
    };
    const onConnectionsLayoutState = (e) => {
      if (isConnectionsLayout(e.detail?.layout)) setConnectionsLayout(e.detail.layout);
    };
    const onToolsHubVisibility = (e) => {
      setToolsHubActive(!!e.detail?.active);
    };
    const onSettingsExpandState = (e) => {
      if (typeof e.detail?.allExpanded === 'boolean') setSettingsTreeAllExpanded(e.detail.allExpanded);
    };
    window.addEventListener('documents-sidebar:expand-state', onDocExpandState);
    window.addEventListener('documents-sidebar:layout-state', onDocLayoutState);
    window.addEventListener('passwords-sidebar:expand-state', onPassExpandState);
    window.addEventListener('passwords-sidebar:layout-state', onPassLayoutState);
    window.addEventListener('connections-sidebar:layout-state', onConnectionsLayoutState);
    window.addEventListener('tools-hub:visibility', onToolsHubVisibility);
    window.addEventListener('settings-sidebar:expand-state', onSettingsExpandState);
    return () => {
      window.removeEventListener('documents-sidebar:expand-state', onDocExpandState);
      window.removeEventListener('documents-sidebar:layout-state', onDocLayoutState);
      window.removeEventListener('passwords-sidebar:expand-state', onPassExpandState);
      window.removeEventListener('passwords-sidebar:layout-state', onPassLayoutState);
      window.removeEventListener('connections-sidebar:layout-state', onConnectionsLayoutState);
      window.removeEventListener('tools-hub:visibility', onToolsHubVisibility);
      window.removeEventListener('settings-sidebar:expand-state', onSettingsExpandState);
    };
  }, []);

  const toolbarAllExpanded = activeTab === 'documents'
    ? documentsTreeAllExpanded
    : activeTab === 'passwords'
      ? passwordsTreeAllExpanded
      : activeTab === 'settings'
        ? settingsTreeAllExpanded
        : allExpanded;

  const handleToolbarExpandAll = useCallback(() => {
    if (activeTab === 'documents') {
      window.dispatchEvent(new CustomEvent('documents-sidebar:toggle-expand-all'));
    } else if (activeTab === 'passwords') {
      window.dispatchEvent(new CustomEvent('passwords-sidebar:toggle-expand-all'));
    } else if (activeTab === 'settings') {
      window.dispatchEvent(new CustomEvent('settings-sidebar:toggle-expand-all'));
    } else if (activeTab === 'connections' || activeTab === 'favorites') {
      toggleExpandAll();
    }
  }, [activeTab, toggleExpandAll]);

  const sessionKeyForConnection = useCallback((node) => {
    const actionNode = (isFavoriteShortcutNode(node) || isFavoriteProjectionNode(node))
      ? resolveFavoriteShortcutNode(node, nodes)
      : node;
    return actionNode?.key || node?.key;
  }, [nodes]);

  const isFavoriteConnection = useCallback((node) => {
    const actionNode = (isFavoriteShortcutNode(node) || isFavoriteProjectionNode(node))
      ? resolveFavoriteShortcutNode(node, nodes)
      : node;
    return isFavorite(actionNode?.key)
      || isFavorite(node?.favoriteId)
      || isFavorite(actionNode?.data?.id)
      || isFavorite(actionNode?.data);
  }, [nodes]);

  const activateConnectionsItem = useCallback((node, mode = 'preview') => {
    if (!node) return;
    if (isConnectionFolder(node)) {
      if (mode !== 'connect') {
        const path = findFolderPath(displayNodes, node.key);
        if (path) setConnectionsBrowseStack(path);
      }
      return;
    }

    const actionNode = (isFavoriteShortcutNode(node) || isFavoriteProjectionNode(node))
      ? resolveFavoriteShortcutNode(node, nodes)
      : node;
    setSelectedNodeKey(node.key);

    if (mode === 'preview') {
      if (detailsPanelTimeoutRef.current) {
        clearTimeout(detailsPanelTimeoutRef.current);
        detailsPanelTimeoutRef.current = null;
      }
      const connType = String(actionNode?.data?.type || '').toLowerCase();
      const isHomeConnection = getHomeTabActive()
        && !actionNode?.droppable
        && ['ssh', 'rdp', 'rdp-guacamole', 'vnc', 'vnc-guacamole', 'sftp', 'ftp', 'scp', 'ssh-tunnel'].includes(connType);
      if (isHomeConnection) {
        setSelectedNodeForDetails(null);
        window.dispatchEvent(new CustomEvent('open-home-connection-panel', {
          detail: { key: actionNode.key || node.key }
        }));
        return;
      }
      detailsPanelTimeoutRef.current = setTimeout(() => {
        setSelectedNodeForDetails(actionNode);
        detailsPanelTimeoutRef.current = null;
        if (typeof onSyncActiveEditTab === 'function') {
          onSyncActiveEditTab(actionNode);
        }
      }, 250);
      return;
    }

    if (detailsPanelTimeoutRef.current) {
      clearTimeout(detailsPanelTimeoutRef.current);
      detailsPanelTimeoutRef.current = null;
    }

    const type = String(actionNode?.data?.type || '').toLowerCase();
    let openedSession = false;
    if (type === 'ssh' && onOpenSSHConnection) {
      onOpenSSHConnection(actionNode, nodes);
      openedSession = true;
    } else if ((type === 'rdp' || type === 'rdp-guacamole') && sidebarCallbacksRef?.current?.connectRDP) {
      sidebarCallbacksRef.current.connectRDP(actionNode);
      openedSession = true;
    } else if ((type === 'vnc' || type === 'vnc-guacamole') && onOpenVncConnection) {
      onOpenVncConnection(actionNode, nodes);
      openedSession = true;
    } else if (['sftp', 'ftp', 'scp'].includes(type) && sidebarCallbacksRef?.current?.openFileConnection) {
      sidebarCallbacksRef.current.openFileConnection(actionNode, nodes);
      openedSession = true;
    } else if (type === 'ssh-tunnel' && sidebarCallbacksRef?.current?.openSSHTunnel) {
      sidebarCallbacksRef.current.openSSHTunnel(actionNode, nodes);
      openedSession = true;
    } else if (actionNode?.data && ['password', 'crypto_wallet', 'api_key', 'secure_note'].includes(type)) {
      const openKey = node.sourceKey || node.favoriteId || actionNode.data?.id || actionNode.key;
      window.dispatchEvent(new CustomEvent('open-password-tab', {
        detail: {
          key: openKey,
          label: actionNode.label || actionNode.name,
          title: actionNode.label || actionNode.name,
          type: actionNode.data.type,
          mode: 'permanent',
          ...actionNode.data,
          id: openKey
        }
      }));
      openedSession = true;
    } else if (type === 'library-file') {
      const openKey = node.sourceKey || actionNode.data?.id || actionNode.key;
      window.dispatchEvent(new CustomEvent('open-library-file-tab', {
        detail: {
          key: openKey,
          label: actionNode.label || actionNode.name,
          data: actionNode.data
        }
      }));
      openedSession = true;
    } else if (actionNode?.data && ['document', 'quick-note'].includes(type)) {
      const openKey = node.sourceKey || node.favoriteId || actionNode.data?.id || actionNode.key;
      window.dispatchEvent(new CustomEvent('open-document-tab', {
        detail: {
          key: openKey,
          label: actionNode.label || actionNode.name,
          data: actionNode.data
        }
      }));
      openedSession = true;
    }
    if (openedSession) notifySessionOpened();
  }, [displayNodes, nodes, notifySessionOpened, onOpenSSHConnection, onOpenVncConnection, onSyncActiveEditTab, sidebarCallbacksRef, setSelectedNodeKey]);

  const onConnectionsBrowserContextMenu = useCallback((event, node) => {
    if (onNodeContextMenu) onNodeContextMenu(event, favoriteContextNode(node, nodes));
  }, [nodes, onNodeContextMenu]);

  const remoteExplorerOpen = !embedded
    && viewMode === 'connections'
    && !showFavoritesView
    && connectionsPane === 'explorer'
    && activeSshConnected;

  const showToolbarExpandAll = activeTab === 'connections'
    || activeTab === 'favorites'
    || activeTab === 'documents'
    || activeTab === 'passwords'
    || activeTab === 'settings';

  const createTabGroupBtn = (
    <button
      type="button"
      className="sidebar-panel-toolbar-btn"
      onClick={() => setShowCreateGroupDialog(true)}
      title={t('tooltips.createGroup')}
      aria-label={t('tooltips.createGroup')}
    >
      <span style={TB_ICON} aria-hidden="true">{sessionIcons?.newGroup}</span>
    </button>
  );

  const revealConnectionInTree = useCallback((node) => {
    const key = node?.key;
    if (!key) return;

    cancelPendingSidebarView();
    setViewMode('connections');
    setShowFavoritesView(false);
    explorerDismissedRef.current = true;
    setConnectionsPane('tree');
    setConnectionsLayout('tree');
    setQuickSearchOpen(false);

    const path = findNodePath(nodes, { key });
    if (path?.length) {
      setExpandedKeys((prev) => expandNodePath(path, prev || {}));
    }
    setSelectedNodeKey(key);
    pendingRevealKeyRef.current = key;
  }, [nodes, setExpandedKeys, setSelectedNodeKey, cancelPendingSidebarView]);

  useEffect(() => {
    const key = pendingRevealKeyRef.current;
    if (!key) return undefined;
    if (showFavoritesView || connectionsPane === 'explorer' || connectionsLayout !== 'tree') {
      return undefined;
    }

    let attempts = 0;
    let timerId = null;
    const tryScroll = () => {
      const el = document.querySelector(`[data-node-key="${CSS.escape(String(key))}"]`);
      if (el) {
        pendingRevealKeyRef.current = null;
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return true;
      }
      return false;
    };

    const tick = () => {
      if (tryScroll() || attempts++ >= 12) {
        pendingRevealKeyRef.current = null;
        return;
      }
      timerId = window.setTimeout(tick, 40);
    };

    const rafId = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(tick);
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      if (timerId) window.clearTimeout(timerId);
    };
  }, [expandedKeys, processedNodes, showFavoritesView, connectionsPane, connectionsLayout]);

  // ── Panel Toolbar Header (acciones fijas por sección) ─────────────────
  const newNoteIcon = sessionIcons?.newDocument ?? newDocumentToolbarIcon;

  let appearanceLayouts = null;
  let appearanceLayout = null;
  let onSelectAppearanceLayout = null;
  if ((activeTab === 'connections' || activeTab === 'favorites') && !remoteExplorerOpen && !embedded) {
    appearanceLayouts = CONNECTIONS_LAYOUTS;
    appearanceLayout = connectionsLayout;
    onSelectAppearanceLayout = (id) => {
      if (!isConnectionsLayout(id)) return;
      setConnectionsLayout(id);
      window.dispatchEvent(new CustomEvent('connections-sidebar:layout-state', { detail: { layout: id } }));
    };
  } else if (activeTab === 'documents') {
    appearanceLayouts = NOTES_LAYOUTS.map((item) => ({
      ...item,
      name: tNotes(`layouts.${item.id}.name`),
      description: tNotes(`layouts.${item.id}.description`)
    }));
    appearanceLayout = documentsNotesLayout;
    onSelectAppearanceLayout = (id) => {
      if (!isNotesLayout(id)) return;
      setDocumentsNotesLayout(id);
      window.dispatchEvent(new CustomEvent('documents-sidebar:set-layout', { detail: { layout: id } }));
    };
  } else if (activeTab === 'passwords') {
    appearanceLayouts = VAULT_LAYOUTS.map((item) => ({
      ...item,
      name: tVault(`layouts.${item.id}.name`),
      description: tVault(`layouts.${item.id}.description`)
    }));
    appearanceLayout = passwordsVaultLayout;
    onSelectAppearanceLayout = (id) => {
      if (!isVaultLayout(id)) return;
      setPasswordsVaultLayout(id);
      window.dispatchEvent(new CustomEvent('passwords-sidebar:set-layout', { detail: { layout: id } }));
    };
  }

  const panelToolbarHeader = (activeTab !== null) && (
    <div className="sidebar-panel-toolbar">
      <div className="sidebar-panel-toolbar-left">
        {/* ── CONEXIONES ── */}
        {activeTab === 'connections' && (<>
          <button
            type="button"
            className="sidebar-panel-toolbar-btn"
            onClick={() => {
              if (sidebarCallbacksRef?.current?.showProtocolSelection) {
                sidebarCallbacksRef.current.showProtocolSelection();
              } else {
                window.dispatchEvent(new CustomEvent('open-new-unified-connection-dialog'));
              }
            }}
            title={t('tooltips.newConnection')}
            aria-label={t('tooltips.newConnection')}
          >
            <span style={TB_ICON} aria-hidden="true">{sessionIcons?.newConnection}</span>
          </button>
          <button
            type="button"
            className="sidebar-panel-toolbar-btn"
            onClick={() => createFolderInSidebar()}
            title={t('tooltips.createFolder')}
            aria-label={t('tooltips.createFolder')}
          >
            <span style={TB_ICON} aria-hidden="true">{sessionIcons?.newFolder}</span>
          </button>
          {createTabGroupBtn}
          <div className="sidebar-quick-search-anchor">
            <button
              ref={quickSearchBtnRef}
              type="button"
              className={`sidebar-panel-toolbar-btn${quickSearchOpen ? ' is-active' : ''}`}
              onClick={() => setQuickSearchOpen((prev) => !prev)}
              title={t('tooltips.quickSearch')}
              aria-label={t('tooltips.quickSearch')}
              aria-expanded={quickSearchOpen}
              aria-haspopup="dialog"
            >
              <i className="pi pi-search" aria-hidden="true" />
            </button>
            <SidebarQuickSearch
              open={quickSearchOpen}
              onClose={() => setQuickSearchOpen(false)}
              nodes={nodes}
              onSelect={revealConnectionInTree}
              anchorRef={quickSearchBtnRef}
              placeholder={t('tooltips.quickSearchPlaceholder')}
              emptyLabel={t('tooltips.quickSearchEmpty')}
              hintLabel={t('tooltips.quickSearchHint')}
            />
          </div>
          {activeSshConnected && (<>
            <span className="sidebar-panel-toolbar-sep" aria-hidden="true" />
            <button
              type="button"
              className={`sidebar-panel-toolbar-btn${remoteExplorerOpen ? ' is-active' : ''}`}
              onClick={toggleConnectionsPane}
              title={remoteExplorerOpen ? t('tooltips.showConnectionTree') : t('tooltips.showRemoteExplorer')}
              aria-label={remoteExplorerOpen ? t('tooltips.showConnectionTree') : t('tooltips.showRemoteExplorer')}
              aria-pressed={remoteExplorerOpen}
            >
              <span style={TB_ICON}>
                {remoteExplorerOpen ? (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M4 6h16M4 12h16M4 18h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2h7.5A2.5 2.5 0 0 1 21 9.5v7A2.5 2.5 0 0 1 18.5 19h-13A2.5 2.5 0 0 1 3 16.5v-9Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                  </svg>
                )}
              </span>
            </button>
          </>)}
        </>)}

        {/* ── FAVORITOS ── */}
        {activeTab === 'favorites' && (<>
          <button
            type="button"
            className="sidebar-panel-toolbar-btn"
            onClick={() => createFolderInSidebar()}
            title={t('tooltips.createFolder')}
            aria-label={t('tooltips.createFolder')}
          >
            <span style={TB_ICON} aria-hidden="true">{sessionIcons?.newFolder}</span>
          </button>
          {createTabGroupBtn}
        </>)}

        {/* ── BIBLIOTECA ── */}
        {activeTab === 'documents' && (<>
          <button
            type="button"
            className="sidebar-panel-toolbar-btn"
            onClick={() => window.dispatchEvent(new CustomEvent('documents-sidebar:new-doc'))}
            title={tHome('sidebar.newNote')}
            aria-label={tHome('sidebar.newNote')}
          >
            <span style={TB_ICON} aria-hidden="true">{newNoteIcon}</span>
          </button>
          <button
            type="button"
            className="sidebar-panel-toolbar-btn"
            onClick={() => window.dispatchEvent(new CustomEvent('documents-sidebar:new-folder'))}
            title={documentsNotesLayout === 'notebook' ? tHome('sidebar.newNotebook') : tHome('sidebar.newFolder')}
            aria-label={documentsNotesLayout === 'notebook' ? tHome('sidebar.newNotebook') : tHome('sidebar.newFolder')}
          >
            <span style={TB_ICON} aria-hidden="true">{sessionIcons?.newFolder}</span>
          </button>
          {createTabGroupBtn}
          <span className="sidebar-panel-toolbar-sep" aria-hidden="true" />
          <button
            type="button"
            className="sidebar-panel-toolbar-btn"
            onClick={(event) => {
              const anchor = event.currentTarget;
              setLibraryAddAnchor((current) => (current === anchor ? null : anchor));
            }}
            title={tHome('sidebar.addToLibrary')}
            aria-label={tHome('sidebar.addToLibrary')}
          >
            <span style={TB_ICON} aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M12 3v9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                <path d="M8.5 8.5 12 12l3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M4 14.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </span>
          </button>
        </>)}

        {/* ── SECRETOS ── */}
        {activeTab === 'passwords' && (<>
          <button
            type="button"
            className="sidebar-panel-toolbar-btn"
            onClick={() => window.dispatchEvent(new CustomEvent('open-new-unified-connection-dialog', { detail: { initialCategory: 'secrets' } }))}
            title={tHome('sidebar.newSecret')}
            aria-label={tHome('sidebar.newSecret')}
          >
            <span style={TB_ICON} aria-hidden="true">{sessionIcons?.newConnection}</span>
          </button>
          <button
            type="button"
            className="sidebar-panel-toolbar-btn"
            onClick={() => window.dispatchEvent(new CustomEvent('passwords-sidebar:new-folder'))}
            title={t('tooltips.createFolder')}
            aria-label={t('tooltips.createFolder')}
          >
            <span style={TB_ICON} aria-hidden="true">{sessionIcons?.newFolder}</span>
          </button>
          {createTabGroupBtn}
        </>)}
      </div>
      <div className="sidebar-panel-toolbar-right">
        {activeTab !== 'settings' && (
          <SidebarUpdateIndicator
            onConfigClick={() => setShowSettingsDialog(true)}
          />
        )}
        <span className="sidebar-panel-toolbar-right-spacer" aria-hidden="true" />
        <div className="sidebar-panel-toolbar-right-end">
          {showToolbarExpandAll && !remoteExplorerOpen && !(
            (activeTab === 'passwords' && passwordsVaultLayout !== 'tree')
            || (activeTab === 'documents' && documentsNotesLayout !== 'tree')
            || ((activeTab === 'connections' || activeTab === 'favorites') && connectionsLayout !== 'tree')
          ) && (
            <button
              type="button"
              className="sidebar-panel-toolbar-btn"
              onClick={handleToolbarExpandAll}
              title={toolbarAllExpanded ? t('tooltips.collapseAll') : t('tooltips.expandAll')}
              aria-label={toolbarAllExpanded ? t('tooltips.collapseAll') : t('tooltips.expandAll')}
            >
              <span style={TB_ICON} aria-hidden="true">
                {toolbarAllExpanded ? sessionIcons?.collapseAll : sessionIcons?.expandAll}
              </span>
            </button>
          )}
          {activeTab !== null && (setTreeTheme || setIconTheme || setSessionActionIconTheme) && (
            <SidebarAppearanceMenu
              treeTheme={sectionAppearance.resolve(activeTab).treeTheme}
              setTreeTheme={(value) => sectionAppearance.setSectionTreeTheme(activeTab, value)}
              iconTheme={sectionAppearance.resolve(activeTab).iconTheme}
              setIconTheme={(value) => sectionAppearance.setSectionIconTheme(activeTab, value)}
              sectionLabel={getSidebarSectionLabel(activeTab)}
              hasSectionOverride={sectionAppearance.hasOverride(activeTab)}
              onResetSection={() => sectionAppearance.resetSection(activeTab)}
              sessionActionIconTheme={sessionActionIconTheme}
              setSessionActionIconTheme={setSessionActionIconTheme}
              explorerFontColor={explorerFontColor}
              setExplorerFontColor={setExplorerFontColor}
              layouts={appearanceLayouts}
              layout={appearanceLayout}
              onSelectLayout={onSelectAppearanceLayout}
              tooltip={tHome('sidebar.appearanceOf', { section: getSidebarSectionLabel(activeTab) || tHome('sidebar.appearanceSection') })}
              panelId={embedded ? 'launcher-sidebar-appearance' : 'sidebar_appearance_panel'}
              overlayZIndex={embedded ? 10050 : 10001}
            />
          )}
        </div>
      </div>
    </div>
  );

  const fullSidebar = (
    // Sidebar completa
    <>
      {/* Panel toolbar header with contextual actions (oculto en el launcher embebido) */}
      {!embedded && panelToolbarHeader}
      {!embedded && (
        <LibraryAddMenu
          open={Boolean(libraryAddAnchor)}
          anchorEl={libraryAddAnchor}
          items={libraryAddMenuModel}
          onClose={() => setLibraryAddAnchor(null)}
        />
      )}

      {/* Vista de Conexiones (Mantenida montada para evitar flashes) */}
      <div style={{ display: viewMode === 'connections' ? 'flex' : 'none', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        <div
          ref={treeContainerRef}
          style={{
            display: remoteExplorerOpen ? 'none' : 'block',
            flex: 1,
            minHeight: 0,
            overflowY: 'hidden',
            overflowX: 'auto',
            position: 'relative',
            fontSize: `${explorerFontSize}px`,
            color: explorerFontColor || undefined,
            ...sidebarTypographyStyle,
            ...(explorerFontColor ? { '--ui-sidebar-text': explorerFontColor } : {})
          }}
          onContextMenu={onTreeAreaContextMenu}
          className="tree-container"
          onDragStartCapture={noteDragStartKey}
          onDragStart={handleExternalDragStart}
          onDragOverCapture={handleTreeContainerDragOver}
          onDragOver={handleTreeContainerDragOver}
          onDragLeave={handleTreeContainerDragLeave}
          onDrop={stopTreeDragInteraction}
          onDragEnd={stopTreeDragInteraction}
        >
          {vaultLocked ? (
            <SidebarVaultLocked
              title={tHome('sidebar.encryptedConnections')}
              detail={tHome('sidebar.encryptedConnectionsDetail')}
            />
          ) : isLoading ? (
            <SidebarSkeleton />
          ) : connectionsLayout !== 'tree' ? (
            <ConnectionsBrowser
              nodes={displayNodes}
              layout={connectionsLayout}
              browseStack={connectionsBrowseStack}
              searching={Boolean(sidebarFilter && String(sidebarFilter).trim())}
              searchTerm={sidebarFilter}
              selectedKey={typeof selectedNodeKey === 'string' ? selectedNodeKey : (selectedNodeKey ? Object.keys(selectedNodeKey)[0] : null)}
              iconTheme={activeTreeAppearance.iconTheme}
              explorerFont={explorerFont}
              explorerFontSize={explorerFontSize}
              favoritesView={showFavoritesView && viewMode === 'connections'}
              rootLabel={showFavoritesView ? tHome('sidebar.favorites') : tHome('sidebar.connections')}
              openSessionNodeKeys={openSessionNodeKeys}
              sessionKeyFor={sessionKeyForConnection}
              isFavoriteFn={isFavoriteConnection}
              onCrumb={(index) => setConnectionsBrowseStack((prev) => prev.slice(0, index))}
              onActivate={activateConnectionsItem}
              onContextMenu={onConnectionsBrowserContextMenu}
            />
          ) : !hasRenderableTreeNodes ? (
            Boolean(sidebarFilter && String(sidebarFilter).trim()) ? (
              <EmptyState
                compact
                surface="sidebar"
                icon="Search"
                title={tHome('sidebar.noMatches')}
                description={tHome('sidebar.noMatchesDetail', { query: String(sidebarFilter).trim() })}
              />
            ) : showFavoritesView ? (
              <EmptyState
                compact
                surface="sidebar"
                icon="Star"
                title={tHome('sidebar.noFavorites')}
                description={totalFavoriteShortcutCount === 0
                  ? t('messages.favoritesEmpty')
                  : t('messages.favoritesFilteredEmpty')}
              />
            ) : (
              <EmptyState
                compact
                surface="sidebar"
                icon="Server"
                title={tHome('sidebar.noConnections')}
                description={tHome('sidebar.noConnectionsDetail')}
                actionLabel={tHome('sidebar.newConnection')}
                actionIcon="Plus"
                onAction={() => {
                  if (sidebarCallbacksRef?.current?.showProtocolSelection) {
                    sidebarCallbacksRef.current.showProtocolSelection();
                  } else {
                    window.dispatchEvent(new CustomEvent('open-new-unified-connection-dialog'));
                  }
                }}
                secondaryLabel={tHome('sidebar.newFolder')}
                onSecondaryAction={() => createFolderInSidebar(null)}
              />
            )
          ) : (
            <Tree
              key={`tree-${activeTreeAppearance.iconTheme}-${explorerFont}-${explorerFontSize}-${activeTreeAppearance.treeTheme}-${explorerFontColor || 'default'}-${folderIconSize}-${iconSize}-${showFavoritesView ? 'favorites' : 'all'}`}
              value={processedNodes}
              selectionMode="single"
              selectionKeys={selectedNodeKey}
              onSelectionChange={e => {
                setSelectedNodeKey(e.value);

                // Encontrar el nodo completo para el panel de detalles
                const findNode = (nodeList, key) => {
                  for (const node of nodeList) {
                    if (node.key === key) return node;
                    if (node.children) {
                      const found = findNode(node.children, key);
                      if (found) return found;
                    }
                  }
                  return null;
                };

                // e.value puede ser un objeto { "key": true } o directamente un string "key"
                let selectedKey = null;
                if (typeof e.value === 'string') {
                  selectedKey = e.value;
                } else if (e.value && typeof e.value === 'object') {
                  selectedKey = Object.keys(e.value)[0];
                }

                if (detailsPanelTimeoutRef.current) {
                  clearTimeout(detailsPanelTimeoutRef.current);
                  detailsPanelTimeoutRef.current = null;
                }

                const node = selectedKey ? findNode(displayNodes, selectedKey) : null;
                if (node?.isFavoriteFolderShortcut) {
                  setSelectedNodeForDetails(null);
                  return;
                }
                const resolvedNode = node ? resolveFavoriteShortcutNode(node, nodes) : null;

                if (resolvedNode) {
                  if (resolvedNode.droppable || isTreeFolderNode(resolvedNode) || isVaultRoot(resolvedNode)) {
                    setSelectedNodeForDetails(null);
                    return;
                  }
                  const connType = String(resolvedNode.data?.type || '').toLowerCase();
                  const isHomeConnection = getHomeTabActive()
                    && !resolvedNode.droppable
                    && ['ssh', 'rdp', 'rdp-guacamole', 'vnc', 'vnc-guacamole', 'sftp', 'ftp', 'scp', 'ssh-tunnel'].includes(connType);

                  if (isHomeConnection) {
                    setSelectedNodeForDetails(null);
                    window.dispatchEvent(new CustomEvent('open-home-connection-panel', {
                      detail: { key: resolvedNode.key || selectedKey }
                    }));
                    return;
                  }

                  detailsPanelTimeoutRef.current = setTimeout(() => {
                    setSelectedNodeForDetails(resolvedNode);
                    detailsPanelTimeoutRef.current = null;
                    if (typeof onSyncActiveEditTab === 'function') {
                      onSyncActiveEditTab(resolvedNode);
                    }
                  }, 250);
                } else {
                  setSelectedNodeForDetails(null);
                }
              }}
              expandedKeys={expandedKeys}
              onToggle={(e) => setExpandedKeys(e.value)}
              dragdropScope="sidebar"
              onDragDrop={onDragDrop}
              onDragEnd={() => {
                stopTreeDragAutoScroll();
                // Limpiar el nodo SSH arrastrado al finalizar el drag
                if (window.draggedSSHNodeRef) {
                  window.draggedSSHNodeRef.current = null;
                }
              }}
              className={`sidebar-tree tree-theme-${activeTreeAppearance.treeTheme}${showFavoritesView && viewMode === 'connections' ? ' sidebar-tree-favorites-view' : ''}`}
              data-icon-theme={activeTreeAppearance.iconTheme}
              data-tree-theme={activeTreeAppearance.treeTheme}
              data-font-color={explorerFontColor || ''}
              style={{
                height: '100%',
                overflow: 'auto',
                fontSize: `${explorerFontSize}px`,
                color: explorerFontColor || undefined,
                ...sidebarTypographyStyle,
                '--icon-size': `${iconSize}px`,
                '--sidebar-folder-icon-size': `${folderIconSize || 20}px`,
                '--sidebar-connection-icon-size': `${connectionIconSize || 20}px`,
                '--sidebar-icon-size': `${Math.max(folderIconSize || 20, connectionIconSize || 20)}px`,
                '--sidebar-row-min-h': `${Math.max(folderIconSize || 20, connectionIconSize || 20) + 2}px`,
                '--sidebar-row-pad-y': '0px',
                '--tree-node-padding': '0',
                ...(explorerFontColor ? {
                  '--ui-sidebar-text': explorerFontColor,
                  '--tree-text-color': explorerFontColor
                } : {})
              }}
              nodeTemplate={(node, options) => nodeTemplate(node, {
                ...options,
                onNodeContextMenu,
                onConnectNode: (connectNode) => activateConnectionsItem(connectNode, 'connect')
              })}
              onContextMenu={(e) => {
                if (e?.originalEvent) {
                  e.originalEvent.preventDefault();
                  e.originalEvent.stopPropagation();
                }
                const targetNode = e?.node;
                if (!targetNode) return;
                if (onNodeContextMenu) {
                  onNodeContextMenu(e.originalEvent || e, favoriteContextNode(targetNode, nodes));
                }
              }}
            />
          )}
        </div>

        {activeSshSession && (
          <div style={{
            display: remoteExplorerOpen ? 'flex' : 'none',
            flex: 1,
            minHeight: 0,
            flexDirection: 'column'
          }}>
            <RemoteFileExplorerSidebar
              tabId={activeSshSession.tabId}
              sshConfig={activeSshSession.sshConfig}
              sessionLabel={activeSshSession.label}
              connected={activeSshSession.connected}
              status={activeSshSession.status}
              showToast={showToast}
              pathMemoryRef={remotePathMemoryRef}
              explorerFontSize={explorerFontSize}
              explorerFontColor={explorerFontColor}
              treeTheme={activeTreeAppearance.treeTheme}
              iconTheme={activeTreeAppearance.iconTheme}
              iconSize={iconSize}
              folderIconSize={folderIconSize}
              sessionActionIconTheme={sessionActionIconTheme}
            />
          </div>
        )}

        {/* Panel de detalles de conexión */}
        {!remoteExplorerOpen && <ConnectionDetailsPanel
          selectedNode={selectedNodeForDetails}
          uiTheme={uiTheme}
          iconTheme={activeTreeAppearance.iconTheme}
          sessionActionIconTheme={sessionActionIconTheme}
          onNodeUpdate={updateNodeInTree}
          onOpenSSHConnection={onOpenSSHConnection}
          onOpenVncConnection={onOpenVncConnection}
          collapsed={detailsCollapsed}
          onCollapseChange={setDetailsCollapsed}
          onClose={() => {
            setSelectedNodeKey(null);
            setSelectedNodeForDetails(null);
          }}
        />}
      </div>

      {(viewMode === 'passwords' || mountedSidebarViews.has('passwords')) && (
      <div data-sidebar-view="passwords" style={{ display: viewMode === 'passwords' ? 'flex' : 'none', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        {vaultLocked ? (
          <SidebarVaultLocked
            title={tHome('sidebar.encryptedPasswords')}
            detail={tHome('sidebar.encryptedPasswordsDetail')}
          />
        ) : (
        <Suspense fallback={<TabChunkFallback />}>
          <LazyPasswordManagerSidebar
            nodes={nodes}
            setNodes={setNodes}
            showToast={showToast}
            confirmDialog={confirmDialog}
            uiTheme={uiTheme}
            onBackToConnections={() => {
              cancelPendingSidebarView();
              setViewMode('connections');
            }}
            sidebarCollapsed={sidebarCollapsed}
            setSidebarCollapsed={setSidebarCollapsed}
            iconTheme={passwordsAppearance.iconTheme}
            iconSize={iconSize}
            folderIconSize={folderIconSize}
            connectionIconSize={connectionIconSize}
            explorerFont={explorerFont}
            explorerFontSize={explorerFontSize}
            explorerFontColor={explorerFontColor}
            masterKey={masterKey}
            secureStorage={secureStorage}
            setShowSettingsDialog={setShowSettingsDialog}
            onShowImportDialog={setShowImportDialog}
            sessionActionIconTheme={sessionActionIconTheme}
            sidebarFilter={sidebarFilter}
            treeTheme={passwordsAppearance.treeTheme}
            showFavoritesView={showFavoritesView}
            onToggleFavoritesView={toggleFavoritesView}
            hideHeader={true}
            onSessionOpened={notifySessionOpened}
          />
        </Suspense>
        )}
      </div>
      )}

      {(viewMode === 'documents' || mountedSidebarViews.has('documents')) && (
      <div data-sidebar-view="documents" style={{ display: viewMode === 'documents' ? 'flex' : 'none', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        {vaultLocked ? (
          <SidebarVaultLocked
            title={tHome('sidebar.encryptedNotes')}
            detail={tHome('sidebar.encryptedNotesDetail')}
          />
        ) : (
        <Suspense fallback={<TabChunkFallback />}>
          <LazyDocumentsSidebar
            showToast={showToast}
            confirmDialog={confirmDialog}
            uiTheme={uiTheme}
            onBackToConnections={() => {
              cancelPendingSidebarView();
              setViewMode('connections');
            }}
            onOpenPasswords={() => revealSidebarView('passwords')}
            showFavoritesView={showFavoritesView}
            onToggleFavoritesView={toggleFavoritesView}
            sidebarCollapsed={sidebarCollapsed}
            setSidebarCollapsed={setSidebarCollapsed}
            explorerFont={explorerFont}
            explorerFontSize={explorerFontSize}
            masterKey={masterKey}
            secureStorage={secureStorage}
            sessionActionIconTheme={sessionActionIconTheme}
            sidebarFilter={sidebarFilter}
            treeTheme={documentsAppearance.treeTheme}
            iconTheme={documentsAppearance.iconTheme}
            iconSize={folderIconSize || iconSize || 20}
            setShowSettingsDialog={setShowSettingsDialog}
            onShowImportDialog={onShowImportDialog || setShowImportDialog}
            onShowExportDialog={onShowExportDialog}
            onShowImportExportDialog={onShowImportExportDialog}
            onShowImportWizard={onShowImportWizard}
            hideHeader={true}
            onSessionOpened={notifySessionOpened}
          />
        </Suspense>
        )}
      </div>
      )}

      {/* Keep-alive: same pattern as connections (display:none) after first visit / idle warm */}
      {(viewMode === 'localExplorer' || mountedSidebarViews.has('localExplorer')) && (
        <div data-sidebar-view="localExplorer" style={{ display: viewMode === 'localExplorer' ? 'flex' : 'none', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        <Suspense fallback={<TabChunkFallback />}>
          <LazyLocalFileExplorerSidebar
            initialPath={localExplorerPath}
            onBackToConnections={() => {
              cancelPendingSidebarView();
              setViewMode('connections');
              setLocalExplorerPath(null);
            }}
            sidebarCollapsed={sidebarCollapsed}
            setSidebarCollapsed={setSidebarCollapsed}
            explorerFont={explorerFont}
            explorerFontSize={explorerFontSize}
            uiTheme={uiTheme}
            showToast={showToast}
            setShowSettingsDialog={setShowSettingsDialog}
            sessionActionIconTheme={sessionActionIconTheme}
            iconTheme={iconTheme}
            iconSize={iconSize}
            folderIconSize={folderIconSize}
          />
        </Suspense>
        </div>
      )}

      {(viewMode === 'settings' || mountedSidebarViews.has('settings')) && (
        <div data-sidebar-view="settings" style={{ display: viewMode === 'settings' ? 'flex' : 'none', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        <Suspense fallback={<TabChunkFallback />}>
          <LazySettingsSidebar
            iconTheme={settingsAppearance.iconTheme}
            iconSize={iconSize}
            folderIconSize={folderIconSize}
            connectionIconSize={connectionIconSize}
            explorerFont={explorerFont}
            explorerFontSize={explorerFontSize}
            treeTheme={settingsAppearance.treeTheme}
            explorerFontColor={explorerFontColor}
            onSessionOpened={notifySessionOpened}
          />
        </Suspense>
        </div>
      )}
      
    </>
  );

  const handleIconRailSectionClick = useCallback((sectionId) => {
    if (sectionId === 'favorites') {
      cancelPendingSidebarView();
      if (!sidebarCollapsed && showFavoritesView && viewMode === 'connections') {
        setSidebarCollapsed(true);
      } else {
        setViewMode('connections');
        setShowFavoritesView(true);
        setSidebarCollapsed(false);
      }
      return;
    }

    if (sectionId === 'tools') {
      window.dispatchEvent(new CustomEvent('open-tools-hub'));
      return;
    }

    if (sectionId === 'connections') {
      cancelPendingSidebarView();
      if (!sidebarCollapsed && viewMode === 'connections' && !showFavoritesView) {
        if (connectionsPane === 'explorer') {
          explorerDismissedRef.current = true;
          setConnectionsPane('tree');
          return;
        }
        setSidebarCollapsed(true);
        return;
      }
      setViewMode('connections');
      setShowFavoritesView(false);
      setSidebarCollapsed(false);
      return;
    }

    const sectionToViewMode = {
      passwords: 'passwords',
      documents: 'documents',
      settings: 'settings',
    };
    const targetViewMode = sectionToViewMode[sectionId] || 'connections';

    if (
      !sidebarCollapsed
      && viewMode === targetViewMode
      && sectionId !== 'settings'
    ) {
      cancelPendingSidebarView();
      setSidebarCollapsed(true);
    } else {
      revealSidebarView(targetViewMode);
    }
  }, [sidebarCollapsed, viewMode, showFavoritesView, connectionsPane, setSidebarCollapsed, cancelPendingSidebarView, revealSidebarView]);

  const handleOpenAIClient = useCallback((clientId) => {
    openAIClientById(clientId);
    notifySessionOpened();
  }, [notifySessionOpened]);

  const activeIconRailSection = (() => {
    if (viewMode === 'documents') return 'documents';
    if (viewMode === 'passwords') return 'passwords';
    if (viewMode === 'settings') return 'settings';
    if (showFavoritesView && viewMode === 'connections') return 'favorites';
    if (viewMode === 'connections') return 'connections';
    return null;
  })();

  const stabilizeTreeLayout = isLayoutSettling || isTransitioningSidebar;

  return (
    <div
      ref={sidebarRef}
      className={`sidebar-container sidebar-root${embedded ? ' sidebar-container--launcher' : ''}${isFirstExpandNoTransition ? ' sidebar-no-transition' : ''}`}
      style={{
        padding: 0,
        height: '100%',
        boxSizing: 'border-box',
        overflow: 'hidden',
        position: 'relative',
        display: 'flex',
        flexDirection: embedded ? 'column' : 'row',
        fontSize: `${explorerFontSize}px`,
        color: explorerFontColor || undefined,
        width: '100%',
        ...sidebarTypographyStyle,
        ...(explorerFontColor ? { '--ui-sidebar-text': explorerFontColor } : {})
      }}>

      {/* Icon Rail - vertical en app; horizontal encima del árbol en launcher */}
      <SidebarIconRail
        orientation={embedded ? 'horizontal' : 'vertical'}
        activeSection={activeIconRailSection}
        toolsHubActive={toolsHubActive}
        panelOpen={!sidebarCollapsed}
        onSectionClick={handleIconRailSectionClick}
        onDropFavorite={handleDropToFavoritesRail}
        onSettingsClick={() => setShowSettingsDialog(true)}
        onSettingsDialogClick={() => setShowSettingsDialog(true)}
        onAppMenuClick={handleAppMenuClick}
        sessionActionIconTheme={sessionActionIconTheme}
        aiClientsEnabled={aiClientsEnabled}
        onOpenAIClient={handleOpenAIClient}
        onIntegratedBrowserOpen={notifySessionOpened}
        viewMode={viewMode}
        onShowImportDialog={onShowImportDialog || setShowImportDialog}
        onShowExportDialog={onShowExportDialog}
        onShowImportExportDialog={onShowImportExportDialog}
        onShowImportWizard={onShowImportWizard}
      />

      {/* Panel - Collapsible content area.
          Colapsado: se oculta con visibility+absolute pero mantiene ancho de layout (~280px)
          para que el Tree no rehaga reflow en el primer expand. */}
      <div
        ref={expandedContentRef}
        className={`sidebar-panel${sidebarCollapsed ? ' sidebar-panel-hidden-layout' : ''}`}
        style={sidebarCollapsed ? {
          position: 'absolute',
          left: 0,
          top: 0,
          width: '280px',
          height: '100%',
          visibility: 'hidden',
          opacity: 1,
          pointerEvents: 'none',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          zIndex: -1,
          border: 'none',
          padding: 0,
          transition: 'none',
        } : (() => {
          const isFirstExpand = !hasEverExpandedRef.current;
          if (isFirstExpand) hasEverExpandedRef.current = true;
          return {
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            height: '100%',
            visibility: 'visible',
            opacity: 1,
            transition: isFirstExpand ? 'none' : 'flex 0.22s cubic-bezier(0.4, 0, 0.2, 1)',
          };
        })()}>
        <div className="sidebar-panel-content-wrapper" style={{ width: '100%', minWidth: stabilizeTreeLayout ? '240px' : 0, height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden', position: 'relative' }}>
          {fullSidebar}

          {/* ── Botón flotante de papelera (solo en pestaña conexiones; no en launcher) ── */}
          {!embedded && !sidebarCollapsed && viewMode === 'connections' && (
            <button
              id="sidebar-trash-btn"
              type="button"
              className={`sidebar-trash-fab${trashedConnections.length > 0 ? ' has-items' : ''}`}
              onClick={() => setShowTrashModal(true)}
              title={tHome('sidebar.trash', { count: trashedConnections.length })}
              aria-label={tHome('sidebar.openTrash', { count: trashedConnections.length })}
              style={{
                bottom: isDetailsPanelVisible && detailsCollapsed ? '44px' : '10px',
              }}
            >
              <i className="pi pi-trash" style={{ fontSize: '12px' }} aria-hidden="true" />
              {trashedConnections.length > 0 && (
                <span className="sidebar-trash-fab-badge">
                  {trashedConnections.length > 9 ? '9+' : trashedConnections.length}
                </span>
              )}
            </button>
          )}
        </div>
      </div>


      {showFolderDialog && (
        <Suspense fallback={<TabChunkFallback />}>
          <LazyFolderDialog
            visible={showFolderDialog}
            onHide={() => {
              setShowFolderDialog(false);
              setFolderName('');
              setFolderColor(getThemeDefaultColor((activeTreeAppearance.iconTheme || 'nord').toLowerCase()));
              setFolderIcon(null);
              setFolderBadge('');
              setFolderSmartFilter(null);
              setEditingNode(null);
            }}
            mode={editingNode ? 'edit' : 'new'}
            folderName={folderName}
            setFolderName={setFolderName}
            folderColor={folderColor}
            setFolderColor={setFolderColor}
            folderIcon={folderIcon}
            setFolderIcon={setFolderIcon}
            isFavoritesContext={showFavoritesView && viewMode === 'connections'}
            folderBadge={folderBadge}
            setFolderBadge={setFolderBadge}
            smartFilter={folderSmartFilter}
            setSmartFilter={setFolderSmartFilter}
            onConfirm={createNewFolder}
            iconTheme={(activeTreeAppearance.iconTheme || 'nord').toLowerCase()}
            themeDefaultColor={getThemeDefaultColor((activeTreeAppearance.iconTheme || 'nord').toLowerCase())}
            themeName={iconThemes[activeTreeAppearance.iconTheme?.toLowerCase()]?.name || 'Material'}
          />
        </Suspense>
      )}
      {/* Los diálogos de edición SSH y RDP ahora se manejan en DialogsManager */}


      <SidebarTrashModal
        visible={showTrashModal}
        onClose={closeTrashModal}
        trashedConnections={trashedConnections}
        trashConfirm={trashConfirm}
        setTrashConfirm={setTrashConfirm}
        executeTrashConfirm={executeTrashConfirm}
        emptyTrash={emptyTrash}
        restoreFromTrash={restoreFromTrash}
        deleteFromTrashPermanently={deleteFromTrashPermanently}
      />

      {showImportDialog && (
        <Suspense fallback={null}>
          <LazyImportDialog
            visible={showImportDialog}
            onHide={() => setShowImportDialog(false)}
            onImportComplete={handleImportComplete}
            showToast={showToast}
          />
        </Suspense>
      )}

    </div>
  );
});

export default Sidebar; 