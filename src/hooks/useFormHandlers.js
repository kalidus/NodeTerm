import { useCallback } from 'react';
import { translate } from '../i18n/translate';
import { iconThemes } from '../themes/icon-themes';
import { updateFavoriteOnEdit, helpers as connectionHelpers } from '../utils/connectionStore';
import {
  createDuplicatedConnectionNode,
  insertDuplicatedNode,
  duplicateErrorToastDetail
} from '../utils/duplicateSidebarConnection';

function getProxyJumpFormState({
  isWallix,
  jumpHost,
  jumpUser,
  jumpPassword,
  jumpPrivateKey
}) {
  if (isWallix) {
    return { active: false, started: false, host: '', user: '' };
  }

  const host = jumpHost?.trim() || '';
  const user = jumpUser?.trim() || '';
  const password = jumpPassword?.trim() || '';
  const privateKey = jumpPrivateKey?.trim() || '';
  const started = !!(host || user || password || privateKey);

  return {
    active: !!(host && user),
    started,
    host,
    user
  };
}

/**
 * Hook para manejar todas las operaciones de formularios de la aplicación
 * Incluye: creación, edición y validación de SSH, RDP, carpetas
 */
export const useFormHandlers = ({
  // Referencias y funciones de utilidad
  toast,
  
  // Estados y setters de diálogos
  setShowRdpDialog,
  setShowEditSSHDialog,
  setShowEditFolderDialog,

  setShowUnifiedConnectionDialog,
  setShowFileConnectionDialog,
  setShowProtocolSelectionDialog,

  // Estados de formularios SSH
  sshName, sshHost, sshUser, sshPassword, sshRemoteFolder, sshPort, sshTargetFolder, setSSHTargetFolder, sshAutoCopyPassword, sshX11Forwarding, sshAgentForwarding, sshAutoRecording, sshPersistSession, sshTmuxSessionName, sshProxyJumpEnabled, sshJumpHost, sshJumpPort, sshJumpUser, sshJumpAuthMethod, sshJumpPassword, sshJumpPrivateKey, sshHostKeyPolicy, sshLegacyCompatibility, sshDescription, sshIcon, sshAuthMethod, sshPrivateKey,
  closeSSHDialogWithReset,
  
  // Estados de formularios Edit SSH  
  editSSHNode, setEditSSHNode,
  editSSHName, setEditSSHName,
  editSSHHost, setEditSSHHost, 
  editSSHUser, setEditSSHUser,
  editSSHPassword, setEditSSHPassword,
  editSSHRemoteFolder, setEditSSHRemoteFolder,
  editSSHPort, setEditSSHPort,
  editSSHAutoCopyPassword, editSSHX11Forwarding, editSSHAgentForwarding, editSSHAutoRecording, editSSHPersistSession, editSSHTmuxSessionName, editSSHProxyJumpEnabled, editSSHJumpHost, editSSHJumpPort, editSSHJumpUser, editSSHJumpAuthMethod, editSSHJumpPassword, editSSHJumpPrivateKey, editSSHHostKeyPolicy, editSSHLegacyCompatibility, setEditSSHLegacyCompatibility, editSSHDescription, setEditSSHDescription,
  editSSHIcon, setEditSSHIcon,
  editSSHAuthMethod, setEditSSHAuthMethod,
  editSSHPrivateKey, setEditSSHPrivateKey,
  closeEditSSHDialogWithReset,
  
  // Estados de formularios RDP
  rdpName, setRdpName,
  rdpServer, setRdpServer,
  rdpUsername, setRdpUsername, 
  rdpPassword, setRdpPassword,
  rdpPort, setRdpPort,
  rdpClientType, setRdpClientType,
  rdpTargetFolder, setRdpTargetFolder,
  rdpNodeData, setRdpNodeData,
  editingRdpNode, setEditingRdpNode,
  
  // Estados de formularios VNC
  vncName, setVncName,
  vncServer, setVncServer,
  vncPassword, setVncPassword,
  vncPort, setVncPort,
  vncTargetFolder, setVncTargetFolder,
  vncNodeData, setVncNodeData,
  editingVncNode, setEditingVncNode,
  setShowVncDialog,
  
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
  folderName, parentNodeKey,
  folderColor, setFolderColor,
  folderIcon, setFolderIcon,
  editFolderNode, setEditFolderNode,
  editFolderName, setEditFolderName,
  editFolderColor, setEditFolderColor,
  editFolderIcon, setEditFolderIcon,
  closeFolderDialogWithReset,
  
  // Estados de formularios SSH Tunnel
  setShowSSHTunnelDialog,
  closeSSHTunnelDialogWithReset,
  editingSSHTunnelNode,
  setEditingSSHTunnelNode,
  
  // Funciones de gestión de datos
  nodes, setNodes,
  findNodeByKey, findParentNodeAndIndex, deepCopy, generateUniqueKey, parseWallixUser,
  rdpTabs, setRdpTabs
}) => {

  // === FUNCIONES DE CREACIÓN ===
  
  /**
   * Crear nueva carpeta
   */
  // Función para obtener el color por defecto del tema actual
  const getThemeDefaultColor = (themeName) => {
    const theme = iconThemes[themeName];
    if (!theme || !theme.icons || !theme.icons.folder) return '#5e81ac'; // Nord color por defecto
    
    const folderIcon = theme.icons.folder;
    
    // Si el SVG tiene fill y no es "none", usar ese color
    if (folderIcon.props && folderIcon.props.fill && folderIcon.props.fill !== 'none') {
      return folderIcon.props.fill;
    }
    
    // Si el SVG tiene stroke, usar ese color (para temas como linea que usan stroke)
    if (folderIcon.props && folderIcon.props.stroke) {
      return folderIcon.props.stroke;
    }
    
    // Fallback: buscar en los children del SVG
    if (folderIcon.props && folderIcon.props.children) {
      const children = Array.isArray(folderIcon.props.children) 
        ? folderIcon.props.children 
        : [folderIcon.props.children];
      
      for (const child of children) {
        if (child.props && child.props.fill && child.props.fill !== 'none') {
          return child.props.fill;
        }
        if (child.props && child.props.stroke) {
          return child.props.stroke;
        }
      }
    }
    
    return '#5e81ac'; // Nord color por defecto
  };

  const notify = useCallback((options) => {
    if (toast?.current?.show) {
      toast.current.show(options);
    } else if (window.toast?.current?.show) {
      window.toast.current.show(options);
    } else {
      console.warn('[useFormHandlers] Toast no disponible:', options);
    }
  }, [toast]);

  const createNewFolder = useCallback(() => {
    if (!folderName.trim()) {
      notify({
        severity: 'error',
        summary: translate('dialogs.formHandlers.error'),
        detail: translate('dialogs.formHandlers.folderNameEmpty'),
        life: 3000
      });
      return;
    }
    
    try {
      const newKey = generateUniqueKey();
      // Determinar si el color es personalizado (diferente al del tema)
      const themeDefaultColor = getThemeDefaultColor(iconTheme);
      const isCustomColor = folderColor && folderColor !== themeDefaultColor;
      
      
      
      const newFolder = {
        key: newKey,
        label: folderName.trim(),
        droppable: true,
        children: [],
        uid: newKey,
        createdAt: new Date().toISOString(),
        isUserCreated: true,
        color: folderColor || themeDefaultColor,
        hasCustomColor: isCustomColor,
        folderIcon: folderIcon && folderIcon !== 'general' ? folderIcon : null
      };
      
      const nodesCopy = deepCopy(nodes);
      if (parentNodeKey === null) {
        nodesCopy.push(newFolder);
      } else {
        const parentNode = findNodeByKey(nodesCopy, parentNodeKey);
        if (!parentNode) {
          throw new Error(`Parent node with key ${parentNodeKey} not found`);
        }
        parentNode.children = parentNode.children || [];
        parentNode.children.unshift(newFolder);
      }
      
      setNodes(nodesCopy);
      closeFolderDialogWithReset();
      
      notify({
        severity: 'success',
        summary: translate('dialogs.formHandlers.success'),
        detail: translate('dialogs.formHandlers.folderCreated', { name: folderName }),
        life: 3000
      });
    } catch (error) {
      console.error("Error creating folder:", error);
      notify({
        severity: 'error',
        summary: translate('dialogs.formHandlers.error'),
        detail: translate('dialogs.formHandlers.folderCreateFailed'),
        life: 3000
      });
    }
  }, [folderName, folderColor, folderIcon, parentNodeKey, nodes, setNodes, findNodeByKey, deepCopy, generateUniqueKey, closeFolderDialogWithReset, toast]);

  /**
   * Crear nueva conexión SSH
   */
  const createNewSSH = useCallback(() => {
    const authMethod = sshAuthMethod === 'key' ? 'key' : 'password';
    const missingBaseFields = !sshName?.trim() || !sshHost?.trim() || !sshUser?.trim();
    const missingPassword = authMethod === 'password' && !sshPassword?.trim();
    const missingPrivateKey = authMethod === 'key' && !sshPrivateKey?.trim();

    if (missingBaseFields || missingPassword || missingPrivateKey) {
      notify({
        severity: 'error',
        summary: translate('dialogs.formHandlers.error'),
        detail: authMethod === 'key'
          ? translate('dialogs.formHandlers.sshRequiredKey')
          : translate('dialogs.formHandlers.sshRequiredPassword'),
        life: 3000
      });
      return;
    }
    
    // Detectar automáticamente si es formato Wallix
    const userInfo = parseWallixUser(sshUser.trim());
    const proxyJumpState = getProxyJumpFormState({
      isWallix: userInfo.isWallix,
      jumpHost: sshJumpHost,
      jumpUser: sshJumpUser,
      jumpPassword: sshJumpPassword,
      jumpPrivateKey: sshJumpPrivateKey
    });

    if (proxyJumpState.started && !proxyJumpState.active) {
      notify({
        severity: 'error',
        summary: translate('dialogs.formHandlers.error'),
        detail: translate('dialogs.formHandlers.proxyJumpHostUser'),
        life: 3000
      });
      return;
    }

    if (proxyJumpState.active) {
      const jumpAuthMethod = sshJumpAuthMethod === 'key' ? 'key' : 'password';
      if (jumpAuthMethod === 'password' && !sshJumpPassword?.trim()) {
        notify({
          severity: 'error',
          summary: translate('dialogs.formHandlers.error'),
          detail: translate('dialogs.formHandlers.proxyJumpPassword'),
          life: 3000
        });
        return;
      }
      if (jumpAuthMethod === 'key' && !sshJumpPrivateKey?.trim()) {
        notify({
          severity: 'error',
          summary: translate('dialogs.formHandlers.error'),
          detail: translate('dialogs.formHandlers.proxyJumpKey'),
          life: 3000
        });
        return;
      }
    }
    
    const newKey = generateUniqueKey();
    const newSSHNode = {
      key: newKey,
      label: sshName.trim(),
      data: {
        host: sshHost.trim(),
        user: userInfo.isWallix ? userInfo.targetUser : sshUser.trim(),
        password: authMethod === 'password' ? sshPassword.trim() : '',
        privateKey: authMethod === 'key' ? sshPrivateKey.trim() : '',
        authMethod,
        remoteFolder: sshRemoteFolder ? sshRemoteFolder.trim() : '',
        port: sshPort,
        type: 'ssh',
        // Datos del bastión Wallix (si aplica)
        useBastionWallix: userInfo.isWallix,
        bastionHost: userInfo.isWallix ? sshHost.trim() : '', // En Wallix, el host es el bastión
        bastionUser: userInfo.isWallix ? userInfo.bastionUser : '',
        targetServer: userInfo.isWallix ? userInfo.targetServer : '',
        // Opción de copiar password automáticamente
        autoCopyPassword: sshAutoCopyPassword || false,
        x11Forwarding: sshX11Forwarding || false,
        agentForwarding: sshAgentForwarding || false,
        autoRecording: sshAutoRecording || false,
        persistSession: !userInfo.isWallix && !!sshPersistSession,
        tmuxSessionName: (!userInfo.isWallix && sshPersistSession && sshTmuxSessionName)
          ? String(sshTmuxSessionName).trim()
          : '',
        proxyJumpEnabled: proxyJumpState.active,
        jumpHost: proxyJumpState.active ? proxyJumpState.host : '',
        jumpPort: proxyJumpState.active ? (sshJumpPort || 22) : 22,
        jumpUser: proxyJumpState.active ? proxyJumpState.user : '',
        jumpAuthMethod: proxyJumpState.active ? (sshJumpAuthMethod === 'key' ? 'key' : 'password') : 'password',
        jumpPassword: proxyJumpState.active && sshJumpAuthMethod !== 'key' ? sshJumpPassword.trim() : '',
        jumpPrivateKey: proxyJumpState.active && sshJumpAuthMethod === 'key' ? sshJumpPrivateKey.trim() : '',
        hostKeyPolicy: userInfo.isWallix ? 'warn_new' : (sshHostKeyPolicy || 'warn_new'),
        legacyCompatibility: !!sshLegacyCompatibility,
        // Descripción de la conexión
        description: sshDescription || '',
        customIcon: sshIcon && sshIcon !== 'default' ? sshIcon : null
      },
      draggable: true,
      droppable: false, // Las sesiones SSH NO pueden contener otros elementos
      uid: newKey,
      createdAt: new Date().toISOString(),
      isUserCreated: true
    };
    
    const nodesCopy = deepCopy(nodes);
    if (sshTargetFolder) {
      const parentNode = findNodeByKey(nodesCopy, sshTargetFolder);
      if (parentNode) {
        parentNode.children = parentNode.children || [];
        parentNode.children.unshift(newSSHNode);
      } else {
        nodesCopy.push(newSSHNode);
      }
    } else {
      nodesCopy.unshift(newSSHNode);
    }
    
    setNodes(nodesCopy);
    setShowUnifiedConnectionDialog(false); // Cerrar el diálogo unificado
    
    notify({
      severity: 'success',
      summary: translate('dialogs.formHandlers.sshAdded'),
      detail: translate('dialogs.formHandlers.sshAddedDetail', { name: sshName }),
      life: 3000
    });
  }, [sshName, sshHost, sshUser, sshPassword, sshPrivateKey, sshAuthMethod, sshRemoteFolder, sshPort, sshTargetFolder, sshAutoCopyPassword, sshX11Forwarding, sshAgentForwarding, sshAutoRecording, sshPersistSession, sshTmuxSessionName, sshProxyJumpEnabled, sshJumpHost, sshJumpPort, sshJumpUser, sshJumpAuthMethod, sshJumpPassword, sshJumpPrivateKey, sshHostKeyPolicy, sshLegacyCompatibility, sshDescription, sshIcon, nodes, setNodes, findNodeByKey, deepCopy, generateUniqueKey, parseWallixUser, setShowUnifiedConnectionDialog, toast]);

  /**
   * Crear nueva conexión RDP
   */
  const createNewRdp = useCallback(() => {
    if (!rdpName.trim() || !rdpServer.trim() || !rdpUsername.trim() || !rdpPassword.trim()) {
      notify({
        severity: 'error',
        summary: translate('dialogs.formHandlers.error'),
        detail: translate('dialogs.formHandlers.allRequired'),
        life: 3000
      });
      return;
    }
    
    const newKey = generateUniqueKey();
    const newRdpNode = {
      key: newKey,
      label: rdpName.trim(),
      data: {
        server: rdpServer.trim(),
        username: rdpUsername.trim(),
        password: rdpPassword.trim(),
        port: rdpPort,
        clientType: rdpClientType,
        resolution: '1920x1080',
        colorDepth: 32,
        redirectFolders: true,
        redirectClipboard: true,
        redirectPrinters: false,
        redirectAudio: false, // Desactivar audio por defecto
        fullscreen: false,
        span: false,
        admin: false,
        public: false,
        type: 'rdp',
        // Activar ajuste automático por defecto para evitar reconexiones
        autoResize: true,
        // Activar mostrar fondo por defecto
        guacEnableWallpaper: true
      },
      draggable: true,
      droppable: false,
      uid: newKey,
      createdAt: new Date().toISOString(),
      isUserCreated: true
    };
    
    const nodesCopy = deepCopy(nodes);
    if (rdpTargetFolder) {
      const parentNode = findNodeByKey(nodesCopy, rdpTargetFolder);
      if (parentNode) {
        parentNode.children = parentNode.children || [];
        parentNode.children.unshift(newRdpNode);
      } else {
        nodesCopy.push(newRdpNode);
      }
    } else {
      nodesCopy.unshift(newRdpNode);
    }
    
    setNodes(nodesCopy);
    closeRdpDialog();
    
    notify({
      severity: 'success',
      summary: translate('dialogs.formHandlers.rdpAdded'),
      detail: translate('dialogs.formHandlers.rdpAddedDetail', { name: rdpName }),
      life: 3000
    });
  }, [rdpName, rdpServer, rdpUsername, rdpPassword, rdpPort, rdpClientType, rdpTargetFolder, nodes, setNodes, findNodeByKey, deepCopy, generateUniqueKey, toast]);

  /**
   * Crear nueva conexión de túnel SSH
   */
  const createNewSSHTunnel = useCallback((tunnelData) => {
    // Validar campos obligatorios
    if (!tunnelData.name || !tunnelData.sshHost || !tunnelData.sshUser) {
      notify({
        severity: 'error',
        summary: translate('dialogs.formHandlers.error'),
        detail: translate('dialogs.formHandlers.tunnelRequired'),
        life: 3000
      });
      return;
    }
    
    if (tunnelData.authType === 'password' && !tunnelData.sshPassword) {
      notify({
        severity: 'error',
        summary: translate('dialogs.formHandlers.error'),
        detail: translate('dialogs.formHandlers.passwordRequired'),
        life: 3000
      });
      return;
    }
    
    if (tunnelData.authType === 'key' && !tunnelData.privateKeyPath) {
      notify({
        severity: 'error',
        summary: translate('dialogs.formHandlers.error'),
        detail: translate('dialogs.formHandlers.privateKeyPathRequired'),
        life: 3000
      });
      return;
    }
    
    const nodesCopy = deepCopy(nodes);
    const isEditing = editingSSHTunnelNode !== null;
    
    if (isEditing && editingSSHTunnelNode) {
      // Modo edición: actualizar nodo existente
      const nodeToEdit = findNodeByKey(nodesCopy, editingSSHTunnelNode.key);
      if (nodeToEdit) {
        nodeToEdit.label = tunnelData.name.trim();
        nodeToEdit.data = {
          ...nodeToEdit.data,
          type: 'ssh-tunnel',
          tunnelType: tunnelData.tunnelType,
          sshHost: tunnelData.sshHost.trim(),
          sshPort: tunnelData.sshPort || 22,
          sshUser: tunnelData.sshUser.trim(),
          sshPassword: tunnelData.sshPassword || '',
          authType: tunnelData.authType || 'password',
          privateKeyPath: tunnelData.privateKeyPath || '',
          passphrase: tunnelData.passphrase || '',
          localHost: tunnelData.localHost || '127.0.0.1',
          localPort: tunnelData.localPort || 0,
          remoteHost: tunnelData.remoteHost || '',
          remotePort: tunnelData.remotePort || 0,
          bindHost: tunnelData.bindHost || '0.0.0.0'
        };
        
        setNodes(nodesCopy);
        if (setShowSSHTunnelDialog) {
          setShowSSHTunnelDialog(false);
        }
        if (setEditingSSHTunnelNode) {
          setEditingSSHTunnelNode(null);
        }
        
        notify({
          severity: 'success',
          summary: translate('dialogs.formHandlers.tunnelUpdated'),
          detail: translate('dialogs.formHandlers.tunnelUpdatedDetail', { name: tunnelData.name }),
          life: 3000
        });
        return;
      }
    }
    
    // Modo creación: crear nuevo nodo
    const newKey = generateUniqueKey();
    const newTunnelNode = {
      key: newKey,
      label: tunnelData.name.trim(),
      data: {
        type: 'ssh-tunnel',
        tunnelType: tunnelData.tunnelType,
        sshHost: tunnelData.sshHost.trim(),
        sshPort: tunnelData.sshPort || 22,
        sshUser: tunnelData.sshUser.trim(),
        sshPassword: tunnelData.sshPassword || '',
        authType: tunnelData.authType || 'password',
        privateKeyPath: tunnelData.privateKeyPath || '',
        passphrase: tunnelData.passphrase || '',
        localHost: tunnelData.localHost || '127.0.0.1',
        localPort: tunnelData.localPort || 0,
        remoteHost: tunnelData.remoteHost || '',
        remotePort: tunnelData.remotePort || 0,
        bindHost: tunnelData.bindHost || '0.0.0.0',
        // Estado del túnel (se actualiza cuando se inicia)
        tunnelStatus: 'stopped',
        activeTunnelId: null
      },
      draggable: true,
      droppable: false,
      uid: newKey,
      createdAt: new Date().toISOString(),
      isUserCreated: true
    };
    
    if (tunnelData.targetFolder) {
      const parentNode = findNodeByKey(nodesCopy, tunnelData.targetFolder);
      if (parentNode) {
        parentNode.children = parentNode.children || [];
        parentNode.children.unshift(newTunnelNode);
      } else {
        nodesCopy.push(newTunnelNode);
      }
    } else {
      nodesCopy.unshift(newTunnelNode);
    }
    
    setNodes(nodesCopy);
    if (setShowSSHTunnelDialog) {
      setShowSSHTunnelDialog(false);
    }
    
    notify({
      severity: 'success',
      summary: translate('dialogs.formHandlers.tunnelCreated'),
      detail: translate('dialogs.formHandlers.tunnelCreatedDetail', { name: tunnelData.name }),
      life: 3000
    });
  }, [nodes, setNodes, deepCopy, findNodeByKey, generateUniqueKey, setShowSSHTunnelDialog, editingSSHTunnelNode, setEditingSSHTunnelNode, toast]);

  /**
   * Abrir diálogo de edición de túnel SSH
   */
  const openEditSSHTunnelDialog = useCallback((node) => {
    if (!node || !node.data) {
      notify({
        severity: 'error',
        summary: translate('dialogs.formHandlers.error'),
        detail: translate('dialogs.formHandlers.invalidNode'),
        life: 3000
      });
      return;
    }
    
    // Establecer el nodo que estamos editando
    if (setEditingSSHTunnelNode) {
      setEditingSSHTunnelNode(node);
    }
    
    // Abrir el diálogo (el DialogsManager pasará initialData basado en editingSSHTunnelNode)
    if (setShowSSHTunnelDialog) {
      setShowSSHTunnelDialog(true);
    }
  }, [setEditingSSHTunnelNode, setShowSSHTunnelDialog, toast]);

  /**
   * Duplicar túnel SSH (misma carpeta, raíz u otra carpeta principal).
   */
  const duplicateSSHTunnel = useCallback((node, options = {}) => {
    if (!node || !node.data) return;

    const duplicatedNode = createDuplicatedConnectionNode(node, {
      keyPrefix: 'ssh-tunnel',
      labelSuffix: ' (copia)',
      dataTransform: () => ({
        tunnelStatus: 'stopped',
        activeTunnelId: null
      })
    });
    duplicatedNode.draggable = true;
    duplicatedNode.droppable = false;
    duplicatedNode.createdAt = new Date().toISOString();
    duplicatedNode.isUserCreated = true;

    const nodesCopy = deepCopy(nodes);
    const result = insertDuplicatedNode(nodesCopy, node, duplicatedNode, options);
    if (!result.ok) {
      notify({
        severity: 'warn',
        summary: translate('dialogs.formHandlers.duplicateFailed'),
        detail: duplicateErrorToastDetail(result.error),
        life: 3000
      });
      return;
    }

    setNodes(nodesCopy);
    notify({
      severity: 'success',
      summary: translate('dialogs.formHandlers.duplicated'),
      detail: translate('dialogs.formHandlers.tunnelDuplicated', { name: duplicatedNode.label }),
      life: 3000
    });
  }, [nodes, setNodes, deepCopy, toast]);

  /**
   * Crear nueva entrada de Password
   */
  const createNewPasswordEntry = useCallback((targetFolderKey = null, entry) => {
    const title = (entry?.title || '').trim();
    if (!title) {
      notify({ severity: 'error', summary: translate('dialogs.formHandlers.error'), detail: translate('dialogs.formHandlers.titleRequired'), life: 2500 });
      return;
    }
    const newKey = generateUniqueKey();
    const newNode = {
      key: newKey,
      label: title,
      data: {
        type: 'password',
        username: entry?.username || '',
        password: entry?.password || '',
        url: entry?.url || '',
        group: entry?.group || '',
        notes: entry?.notes || ''
      },
      draggable: true,
      droppable: false,
      uid: newKey,
      createdAt: new Date().toISOString(),
      isUserCreated: true
    };
    const nodesCopy = deepCopy(nodes);
    if (targetFolderKey) {
      const parentNode = findNodeByKey(nodesCopy, targetFolderKey);
      if (parentNode && parentNode.droppable) {
        parentNode.children = parentNode.children || [];
        parentNode.children.unshift(newNode);
      } else {
        nodesCopy.push(newNode);
      }
    } else {
      nodesCopy.push(newNode);
    }
    setNodes(nodesCopy);
    notify({ severity: 'success', summary: translate('dialogs.formHandlers.created'), detail: translate('dialogs.formHandlers.entryAdded', { title }), life: 2500 });
    return newNode;
  }, [nodes, setNodes, findNodeByKey, deepCopy, generateUniqueKey, toast]);

  // === FUNCIONES DE EDICIÓN ===

  /**
   * Guardar edición SSH
   */
  const saveEditSSH = useCallback(() => {
    const authMethod = editSSHAuthMethod === 'key' ? 'key' : 'password';
    const missingBaseFields = !editSSHName?.trim() || !editSSHHost?.trim() || !editSSHUser?.trim();
    const missingPassword = authMethod === 'password' && !editSSHPassword?.trim();
    const missingPrivateKey = authMethod === 'key' && !editSSHPrivateKey?.trim();

    if (missingBaseFields || missingPassword || missingPrivateKey) {
      notify({
        severity: 'error',
        summary: translate('dialogs.formHandlers.error'),
        detail: authMethod === 'key'
          ? translate('dialogs.formHandlers.sshRequiredKey')
          : translate('dialogs.formHandlers.sshRequiredPassword'),
        life: 3000
      });
      return;
    }
    
    // Detectar automáticamente si es formato Wallix
    const userInfo = parseWallixUser(editSSHUser.trim());
    const proxyJumpState = getProxyJumpFormState({
      isWallix: userInfo.isWallix,
      jumpHost: editSSHJumpHost,
      jumpUser: editSSHJumpUser,
      jumpPassword: editSSHJumpPassword,
      jumpPrivateKey: editSSHJumpPrivateKey
    });

    if (proxyJumpState.started && !proxyJumpState.active) {
      notify({
        severity: 'error',
        summary: translate('dialogs.formHandlers.error'),
        detail: translate('dialogs.formHandlers.proxyJumpHostUser'),
        life: 3000
      });
      return;
    }

    if (proxyJumpState.active) {
      const jumpAuthMethod = editSSHJumpAuthMethod === 'key' ? 'key' : 'password';
      if (jumpAuthMethod === 'password' && !editSSHJumpPassword?.trim()) {
        notify({
          severity: 'error',
          summary: translate('dialogs.formHandlers.error'),
          detail: translate('dialogs.formHandlers.proxyJumpPassword'),
          life: 3000
        });
        return;
      }
      if (jumpAuthMethod === 'key' && !editSSHJumpPrivateKey?.trim()) {
        notify({
          severity: 'error',
          summary: translate('dialogs.formHandlers.error'),
          detail: translate('dialogs.formHandlers.proxyJumpKey'),
          life: 3000
        });
        return;
      }
    }
    
    // Guardar datos antiguos para actualizar favoritos
    const oldConnection = connectionHelpers.fromSidebarNode(editSSHNode);
    
    const nodesCopy = deepCopy(nodes);
    const nodeToEdit = findNodeByKey(nodesCopy, editSSHNode.key);
    if (nodeToEdit) {
      nodeToEdit.label = editSSHName.trim();
      nodeToEdit.data = { 
        ...nodeToEdit.data, 
        host: userInfo.isWallix ? userInfo.targetServer : editSSHHost.trim(), // Si es Wallix, el host real es el targetServer
        user: userInfo.isWallix ? userInfo.targetUser : editSSHUser.trim(),
        password: authMethod === 'password' ? editSSHPassword.trim() : '',
        privateKey: authMethod === 'key' ? editSSHPrivateKey.trim() : '',
        authMethod,
        remoteFolder: editSSHRemoteFolder ? editSSHRemoteFolder.trim() : '',
        port: editSSHPort,
        type: 'ssh',
        // Datos del bastión Wallix (si aplica)
        useBastionWallix: userInfo.isWallix,
        bastionHost: userInfo.isWallix ? editSSHHost.trim() : '', // En Wallix, el host ingresado es el bastión
        bastionUser: userInfo.isWallix ? userInfo.bastionUser : '',
        targetServer: userInfo.isWallix ? userInfo.targetServer : '',
        // Opción de copiar password automáticamente
        autoCopyPassword: editSSHAutoCopyPassword || false,
        x11Forwarding: editSSHX11Forwarding || false,
        agentForwarding: editSSHAgentForwarding || false,
        autoRecording: editSSHAutoRecording || false,
        persistSession: !userInfo.isWallix && !!editSSHPersistSession,
        tmuxSessionName: (!userInfo.isWallix && editSSHPersistSession && editSSHTmuxSessionName)
          ? String(editSSHTmuxSessionName).trim()
          : '',
        proxyJumpEnabled: proxyJumpState.active,
        jumpHost: proxyJumpState.active ? proxyJumpState.host : '',
        jumpPort: proxyJumpState.active ? (editSSHJumpPort || 22) : 22,
        jumpUser: proxyJumpState.active ? proxyJumpState.user : '',
        jumpAuthMethod: proxyJumpState.active ? (editSSHJumpAuthMethod === 'key' ? 'key' : 'password') : 'password',
        jumpPassword: proxyJumpState.active && editSSHJumpAuthMethod !== 'key' ? editSSHJumpPassword.trim() : '',
        jumpPrivateKey: proxyJumpState.active && editSSHJumpAuthMethod === 'key' ? editSSHJumpPrivateKey.trim() : '',
        hostKeyPolicy: userInfo.isWallix ? 'warn_new' : (editSSHHostKeyPolicy || 'warn_new'),
        legacyCompatibility: !!editSSHLegacyCompatibility,
        // Descripción de la conexión
        description: editSSHDescription || '',
        // Icono personalizado (tratar 'default' como null para usar el icono del tema)
        customIcon: editSSHIcon && editSSHIcon !== 'default' ? editSSHIcon : null
      };
      nodeToEdit.droppable = false; // Asegurar que las sesiones SSH no sean droppable
      
      // Actualizar favoritos si la conexión estaba en favoritos
      if (oldConnection) {
        const newConnection = connectionHelpers.fromSidebarNode(nodeToEdit);
        updateFavoriteOnEdit(oldConnection, newConnection);
      }

      const { parentNode: currentParent, parentList, index } = findParentNodeAndIndex(nodesCopy, editSSHNode.key);
      const currentParentKey = currentParent?.key ?? null;
      const desiredParentKey = sshTargetFolder || null;

      if (currentParentKey !== desiredParentKey && parentList && index !== -1) {
        const [movedNode] = parentList.splice(index, 1);
        if (desiredParentKey) {
          const newParent = findNodeByKey(nodesCopy, desiredParentKey);
          if (newParent) {
            newParent.children = newParent.children || [];
            newParent.children.unshift(movedNode);
          } else {
            nodesCopy.unshift(movedNode);
          }
        } else {
          nodesCopy.unshift(movedNode);
        }
      }
    }
    
    setNodes(nodesCopy);
    closeEditSSHDialogWithReset();
    setShowUnifiedConnectionDialog(false); // Cerrar diálogo unificado
    setEditSSHNode(null);
    setEditSSHName(''); 
    setEditSSHHost(''); 
    setEditSSHUser('');
    setEditSSHPassword('');
    setEditSSHRemoteFolder('');
    setEditSSHPort(22);
    setEditSSHDescription('');
    if (setEditSSHIcon) setEditSSHIcon(null);
    if (setSSHTargetFolder) setSSHTargetFolder(null);
    
    notify({
      severity: 'success',
      summary: translate('dialogs.formHandlers.sshEdited'),
      detail: translate('dialogs.formHandlers.sshUpdated'),
      life: 3000
    });
  }, [editSSHName, editSSHHost, editSSHUser, editSSHPassword, editSSHPrivateKey, editSSHAuthMethod, editSSHRemoteFolder, editSSHPort, editSSHAutoCopyPassword, editSSHX11Forwarding, editSSHAgentForwarding, editSSHAutoRecording, editSSHPersistSession, editSSHTmuxSessionName, editSSHProxyJumpEnabled, editSSHJumpHost, editSSHJumpPort, editSSHJumpUser, editSSHJumpAuthMethod, editSSHJumpPassword, editSSHJumpPrivateKey, editSSHHostKeyPolicy, editSSHLegacyCompatibility, editSSHDescription, editSSHIcon, editSSHNode, sshTargetFolder, nodes, setNodes, findNodeByKey, findParentNodeAndIndex, deepCopy, parseWallixUser, closeEditSSHDialogWithReset, setShowUnifiedConnectionDialog, setEditSSHNode, setEditSSHName, setEditSSHHost, setEditSSHUser, setEditSSHPassword, setEditSSHRemoteFolder, setEditSSHPort, setEditSSHDescription, setEditSSHIcon, setSSHTargetFolder, toast]);

  /**
   * Guardar SSH en sidebar desde tab
   */
  const handleSaveSshToSidebar = useCallback((sshData, isEditing = false, originalNode = null, silent = false) => {
    if (!sshData) return;

    const name = sshData.name || '';
    const host = sshData.host || '';
    const user = sshData.user || '';
    const password = sshData.password || '';
    const port = sshData.port || 22;
    const remoteFolder = sshData.remoteFolder || '';
    const authMethod = sshData.authMethod || 'password';
    const privateKey = sshData.privateKey || '';
    const autoCopyPassword = sshData.autoCopyPassword || false;
    const x11Forwarding = sshData.x11Forwarding || false;
    const agentForwarding = sshData.agentForwarding || false;
    const autoRecording = sshData.autoRecording || false;
    const persistSession = !!sshData.persistSession;
    const tmuxSessionName = sshData.tmuxSessionName ? String(sshData.tmuxSessionName).trim() : '';
    const proxyJumpEnabled = sshData.proxyJumpEnabled || false;
    const jumpHost = sshData.jumpHost || '';
    const jumpPort = sshData.jumpPort || 22;
    const jumpUser = sshData.jumpUser || '';
    const jumpAuthMethod = sshData.jumpAuthMethod || 'password';
    const jumpPassword = sshData.jumpPassword || '';
    const jumpPrivateKey = sshData.jumpPrivateKey || '';
    const hostKeyPolicy = sshData.hostKeyPolicy || 'warn_new';
    const legacyCompatibility = !!sshData.legacyCompatibility;
    const description = sshData.description || '';
    const customIcon = sshData.customIcon || null;
    const targetFolder = sshData.targetFolder || null;

    const missingBaseFields = !name.trim() || !host.trim() || !user.trim();
    const missingPassword = authMethod === 'password' && !password.trim();
    const missingPrivateKey = authMethod === 'key' && !privateKey.trim();

    if (missingBaseFields || missingPassword || missingPrivateKey) {
      notify({
        severity: 'error',
        summary: translate('dialogs.formHandlers.error'),
        detail: authMethod === 'key'
          ? translate('dialogs.formHandlers.sshRequiredKey')
          : translate('dialogs.formHandlers.sshRequiredPassword'),
        life: 3000
      });
      return;
    }

    const userInfo = parseWallixUser(user.trim());
    const proxyJumpState = getProxyJumpFormState({
      isWallix: userInfo.isWallix,
      jumpHost,
      jumpUser,
      jumpPassword,
      jumpPrivateKey
    });

    if (proxyJumpState.started && !proxyJumpState.active) {
      notify({
        severity: 'error',
        summary: translate('dialogs.formHandlers.error'),
        detail: translate('dialogs.formHandlers.proxyJumpHostUser'),
        life: 3000
      });
      return;
    }

    if (proxyJumpState.active) {
      const jumpAuth = jumpAuthMethod === 'key' ? 'key' : 'password';
      if (jumpAuth === 'password' && !jumpPassword.trim()) {
        notify({
          severity: 'error',
          summary: translate('dialogs.formHandlers.error'),
          detail: translate('dialogs.formHandlers.proxyJumpPassword'),
          life: 3000
        });
        return;
      }
      if (jumpAuth === 'key' && !jumpPrivateKey.trim()) {
        notify({
          severity: 'error',
          summary: translate('dialogs.formHandlers.error'),
          detail: translate('dialogs.formHandlers.proxyJumpKey'),
          life: 3000
        });
        return;
      }
    }

    const isBastion = sshData.useBastionWallix !== undefined
      ? !!sshData.useBastionWallix
      : (userInfo.isWallix || !!originalNode?.data?.useBastionWallix || !!originalNode?.data?.isBastion);

    if (isEditing && originalNode && !originalNode.isNew) {
      const oldConnection = connectionHelpers.fromSidebarNode(originalNode);
      const nodesCopy = deepCopy(nodes);
      const nodeToEdit = findNodeByKey(nodesCopy, originalNode.key);

      if (nodeToEdit) {
        nodeToEdit.label = name.trim();
        nodeToEdit.data = {
          ...nodeToEdit.data,
          host: userInfo.isWallix ? userInfo.targetServer : host.trim(),
          user: userInfo.isWallix ? userInfo.targetUser : user.trim(),
          password: authMethod === 'password' ? password.trim() : '',
          privateKey: authMethod === 'key' ? privateKey.trim() : '',
          authMethod,
          remoteFolder: remoteFolder ? remoteFolder.trim() : '',
          port,
          type: 'ssh',
          useBastionWallix: isBastion,
          isBastion: isBastion,
          // Prioridad: formulario actual (sshData/host/user). No reutilizar bastión stale del nodo.
          bastionHost: isBastion ? (sshData.bastionHost || host.trim()) : '',
          bastionUser: isBastion
            ? (sshData.bastionUser || (userInfo.isWallix ? userInfo.bastionUser : user.trim()))
            : '',
          targetServer: isBastion
            ? (sshData.targetServer || (userInfo.isWallix ? userInfo.targetServer : '') || nodeToEdit.data?.targetServer || '')
            : '',
          wallixService: isBastion
            ? (sshData.wallixService || (userInfo.isWallix ? userInfo.protocol : '') || nodeToEdit.data?.wallixService || '')
            : (nodeToEdit.data?.wallixService || ''),
          autoCopyPassword,
          x11Forwarding,
          agentForwarding,
          autoRecording,
          persistSession: !isBastion && persistSession,
          tmuxSessionName: (!isBastion && persistSession) ? tmuxSessionName : '',
          proxyJumpEnabled: proxyJumpState.active,
          jumpHost: proxyJumpState.active ? proxyJumpState.host : '',
          jumpPort: proxyJumpState.active ? (jumpPort || 22) : 22,
          jumpUser: proxyJumpState.active ? proxyJumpState.user : '',
          jumpAuthMethod: proxyJumpState.active ? (jumpAuthMethod === 'key' ? 'key' : 'password') : 'password',
          jumpPassword: proxyJumpState.active && jumpAuthMethod !== 'key' ? jumpPassword.trim() : '',
          jumpPrivateKey: proxyJumpState.active && jumpAuthMethod === 'key' ? jumpPrivateKey.trim() : '',
          hostKeyPolicy: userInfo.isWallix ? 'warn_new' : (hostKeyPolicy || 'warn_new'),
          legacyCompatibility,
          description,
          customIcon: customIcon && customIcon !== 'default' ? customIcon : null
        };
        nodeToEdit.droppable = false;

        if (oldConnection) {
          const newConnection = connectionHelpers.fromSidebarNode(nodeToEdit);
          updateFavoriteOnEdit(oldConnection, newConnection);
        }

        const { parentNode: currentParent, parentList, index } = findParentNodeAndIndex(nodesCopy, originalNode.key);
        const currentParentKey = currentParent?.key ?? null;
        const desiredParentKey = targetFolder || null;

        if (currentParentKey !== desiredParentKey && parentList && index !== -1) {
          const [movedNode] = parentList.splice(index, 1);
          if (desiredParentKey) {
            const newParent = findNodeByKey(nodesCopy, desiredParentKey);
            if (newParent) {
              newParent.children = newParent.children || [];
              newParent.children.unshift(movedNode);
            } else {
              nodesCopy.unshift(movedNode);
            }
          } else {
            nodesCopy.unshift(movedNode);
          }
        }
      }
      setNodes(nodesCopy);
    } else {
      // Crear nueva conexión SSH e insertarla en la barra lateral
      const newKey = generateUniqueKey(nodes, name.trim());
      const newSSHNode = {
        key: newKey,
        label: name.trim(),
        data: {
          host: userInfo.isWallix ? userInfo.targetServer : host.trim(),
          user: userInfo.isWallix ? userInfo.targetUser : user.trim(),
          password: authMethod === 'password' ? password.trim() : '',
          privateKey: authMethod === 'key' ? privateKey.trim() : '',
          authMethod,
          remoteFolder: remoteFolder ? remoteFolder.trim() : '',
          port,
          type: 'ssh',
          useBastionWallix: isBastion,
          isBastion: isBastion,
          bastionHost: isBastion ? (sshData.bastionHost || host.trim()) : '',
          bastionUser: isBastion
            ? (sshData.bastionUser || (userInfo.isWallix ? userInfo.bastionUser : user.trim()))
            : '',
          targetServer: isBastion
            ? (sshData.targetServer || (userInfo.isWallix ? userInfo.targetServer : ''))
            : '',
          wallixService: isBastion
            ? (sshData.wallixService || (userInfo.isWallix ? userInfo.protocol : '') || '')
            : '',
          autoCopyPassword: autoCopyPassword || false,
          x11Forwarding: x11Forwarding || false,
          agentForwarding: agentForwarding || false,
          autoRecording: autoRecording || false,
          persistSession: !isBastion && persistSession,
          tmuxSessionName: (!isBastion && persistSession) ? tmuxSessionName : '',
          proxyJumpEnabled: proxyJumpState.active,
          jumpHost: proxyJumpState.active ? proxyJumpState.host : '',
          jumpPort: proxyJumpState.active ? (jumpPort || 22) : 22,
          jumpUser: proxyJumpState.active ? proxyJumpState.user : '',
          jumpAuthMethod: proxyJumpState.active ? (jumpAuthMethod === 'key' ? 'key' : 'password') : 'password',
          jumpPassword: proxyJumpState.active && jumpAuthMethod !== 'key' ? jumpPassword.trim() : '',
          jumpPrivateKey: proxyJumpState.active && jumpAuthMethod === 'key' ? jumpPrivateKey.trim() : '',
          hostKeyPolicy: userInfo.isWallix ? 'warn_new' : (hostKeyPolicy || 'warn_new'),
          legacyCompatibility,
          description: description || '',
          customIcon: customIcon && customIcon !== 'default' ? customIcon : null
        },
        draggable: true,
        droppable: false,
        uid: newKey,
        createdAt: new Date().toISOString(),
        isUserCreated: true
      };

      const nodesCopy = deepCopy(nodes);
      if (targetFolder) {
        const parentNode = findNodeByKey(nodesCopy, targetFolder);
        if (parentNode) {
          parentNode.children = parentNode.children || [];
          parentNode.children.unshift(newSSHNode);
        } else {
          nodesCopy.unshift(newSSHNode);
        }
      } else {
        nodesCopy.unshift(newSSHNode);
      }
      setNodes(nodesCopy);
    }

    if (!silent) {
      notify({
        severity: 'success',
        summary: isEditing && originalNode && !originalNode.isNew ? translate('dialogs.formHandlers.sshEdited') : translate('dialogs.formHandlers.sshAdded'),
        detail: isEditing && originalNode && !originalNode.isNew ? translate('dialogs.formHandlers.sshUpdated') : translate('dialogs.formHandlers.sshAddedDetail', { name }),
        life: 3000
      });
    }
  }, [nodes, setNodes, findNodeByKey, findParentNodeAndIndex, deepCopy, parseWallixUser, generateUniqueKey, toast]);

  /**
   * Guardar túnel SSH en sidebar desde tab
   */
  const handleSaveSSHTunnelToSidebar = useCallback((tunnelData, isEditing = false, originalNode = null, silent = false) => {
    if (!tunnelData) return;

    if (!tunnelData.name || !tunnelData.sshHost || !tunnelData.sshUser) {
      notify({
        severity: 'error',
        summary: translate('dialogs.formHandlers.error'),
        detail: translate('dialogs.formHandlers.tunnelRequired'),
        life: 3000
      });
      return;
    }
    
    if (tunnelData.authType === 'password' && !tunnelData.sshPassword) {
      notify({
        severity: 'error',
        summary: translate('dialogs.formHandlers.error'),
        detail: translate('dialogs.formHandlers.passwordRequired'),
        life: 3000
      });
      return;
    }
    
    if (tunnelData.authType === 'key' && !tunnelData.privateKeyPath) {
      notify({
        severity: 'error',
        summary: translate('dialogs.formHandlers.error'),
        detail: translate('dialogs.formHandlers.privateKeyPathRequired'),
        life: 3000
      });
      return;
    }
    
    const nodesCopy = deepCopy(nodes);
    
    if (isEditing && originalNode && !originalNode.isNew) {
      const nodeToEdit = findNodeByKey(nodesCopy, originalNode.key);
      if (nodeToEdit) {
        const oldConnection = connectionHelpers.fromSidebarNode(originalNode);

        nodeToEdit.label = tunnelData.name.trim();
        nodeToEdit.data = {
          ...nodeToEdit.data,
          type: 'ssh-tunnel',
          tunnelType: tunnelData.tunnelType,
          sshHost: tunnelData.sshHost.trim(),
          sshPort: tunnelData.sshPort || 22,
          sshUser: tunnelData.sshUser.trim(),
          sshPassword: tunnelData.sshPassword || '',
          authType: tunnelData.authType || 'password',
          privateKeyPath: tunnelData.privateKeyPath || '',
          passphrase: tunnelData.passphrase || '',
          localHost: tunnelData.localHost || '127.0.0.1',
          localPort: tunnelData.localPort || 0,
          remoteHost: tunnelData.remoteHost || '',
          remotePort: tunnelData.remotePort || 0,
          bindHost: tunnelData.bindHost || '0.0.0.0'
        };

        if (oldConnection) {
          const newConnection = connectionHelpers.fromSidebarNode(nodeToEdit);
          updateFavoriteOnEdit(oldConnection, newConnection);
        }
        
        setNodes(nodesCopy);
        
        if (!silent) {
          notify({
            severity: 'success',
            summary: translate('dialogs.formHandlers.tunnelUpdated'),
            detail: translate('dialogs.formHandlers.tunnelUpdatedTree', { name: tunnelData.name }),
            life: 3000
          });
        }
      }
    } else {
      const newKey = `ssh-tunnel_${Date.now()}`;
      const newTunnelNode = {
        key: newKey,
        label: tunnelData.name.trim(),
        data: {
          type: 'ssh-tunnel',
          tunnelType: tunnelData.tunnelType,
          sshHost: tunnelData.sshHost.trim(),
          sshPort: tunnelData.sshPort || 22,
          sshUser: tunnelData.sshUser.trim(),
          sshPassword: tunnelData.sshPassword || '',
          authType: tunnelData.authType || 'password',
          privateKeyPath: tunnelData.privateKeyPath || '',
          passphrase: tunnelData.passphrase || '',
          localHost: tunnelData.localHost || '127.0.0.1',
          localPort: tunnelData.localPort || 0,
          remoteHost: tunnelData.remoteHost || '',
          remotePort: tunnelData.remotePort || 0,
          bindHost: tunnelData.bindHost || '0.0.0.0'
        },
        draggable: true,
        droppable: false,
        uid: newKey,
        createdAt: new Date().toISOString(),
        isUserCreated: true
      };
      nodesCopy.unshift(newTunnelNode);
      setNodes(nodesCopy);

      if (!silent) {
        notify({
          severity: 'success',
          summary: translate('dialogs.formHandlers.tunnelAdded'),
          detail: translate('dialogs.formHandlers.tunnelCreatedDetail', { name: tunnelData.name }),
          life: 3000
        });
      }
    }
  }, [nodes, setNodes, findNodeByKey, deepCopy, toast]);

  /**
   * Guardar edición de carpeta
   */
  const saveEditFolder = useCallback(() => {
    if (!editFolderName.trim()) {
      notify({
        severity: 'error',
        summary: translate('dialogs.formHandlers.error'),
        detail: translate('dialogs.formHandlers.folderNameRequired'),
        life: 3000
      });
      return;
    }
    
    const nodesCopy = deepCopy(nodes);
    const nodeToEdit = findNodeByKey(nodesCopy, editFolderNode.key);
    if (nodeToEdit) {
      nodeToEdit.label = editFolderName.trim();
      
      // Determinar si el color es personalizado (diferente al del tema)
      const themeDefaultColor = getThemeDefaultColor(iconTheme);
      const isCustomColor = editFolderColor && editFolderColor !== themeDefaultColor;
      
      
      
      nodeToEdit.color = editFolderColor || themeDefaultColor;
      nodeToEdit.hasCustomColor = isCustomColor;
      nodeToEdit.folderIcon = editFolderIcon && editFolderIcon !== 'general' ? editFolderIcon : null;
    }
    
    setNodes(nodesCopy);
    closeFolderDialogWithReset();
    setEditFolderNode(null);
    setEditFolderName('');
    
    notify({
      severity: 'success',
      summary: translate('dialogs.formHandlers.folderEdited'),
      detail: translate('dialogs.formHandlers.nameUpdated'),
      life: 3000
    });
  }, [editFolderName, editFolderColor, editFolderIcon, editFolderNode, nodes, setNodes, findNodeByKey, deepCopy, closeFolderDialogWithReset, setEditFolderNode, setEditFolderName, toast]);

  // === FUNCIONES DE DIÁLOGOS ===

  /**
   * Abrir diálogo de edición SSH
   */
  const openEditSSHDialog = useCallback((node) => {
    setEditSSHNode(node);
    setEditSSHName(node.label);
    setEditSSHHost(node.data?.bastionHost || node.data?.host || '');
    // Mostrar el usuario original completo si es Wallix, o el usuario simple si es directo
    setEditSSHUser(node.data?.useBastionWallix ? node.data?.bastionUser || '' : node.data?.user || '');
    setEditSSHPassword(node.data?.password || '');
    setEditSSHPrivateKey(node.data?.privateKey || '');
    setEditSSHAuthMethod(
      node.data?.authMethod === 'key' || node.data?.authMethod === 'password'
        ? node.data.authMethod
        : (node.data?.privateKey?.trim() ? 'key' : 'password')
    );
    setEditSSHRemoteFolder(node.data?.remoteFolder || '');
    setEditSSHPort(node.data?.port || 22);
    setEditSSHDescription(node.data?.description || '');
    if (setEditSSHLegacyCompatibility) setEditSSHLegacyCompatibility(!!node.data?.legacyCompatibility);
    // Cargar icono personalizado si existe
    if (setEditSSHIcon) setEditSSHIcon(node.data?.customIcon || null);
    if (setSSHTargetFolder && findParentNodeAndIndex) {
      const { parentNode } = findParentNodeAndIndex(nodes, node.key);
      setSSHTargetFolder(parentNode?.key ?? null);
    }
    // Usar el diálogo unificado en modo edición SSH
    setShowUnifiedConnectionDialog(true);
  }, [nodes, setEditSSHNode, setEditSSHName, setEditSSHHost, setEditSSHUser, setEditSSHPassword, setEditSSHPrivateKey, setEditSSHAuthMethod, setEditSSHRemoteFolder, setEditSSHPort, setEditSSHDescription, setEditSSHLegacyCompatibility, setEditSSHIcon, setSSHTargetFolder, findParentNodeAndIndex, setShowUnifiedConnectionDialog]);

  /**
   * Abrir diálogo de selección de protocolo para nueva conexión (limpia todos los estados de edición)
   */
  const openNewUnifiedConnectionDialog = useCallback(() => {
    // Limpiar SOLO los estados de edición esenciales para asegurar modo creación
    setEditSSHNode(null);
    setEditingRdpNode(null);
    setEditingFileConnectionNode(null);

    // Abrir diálogo de selección de protocolo
    if (setShowProtocolSelectionDialog) {
      setShowProtocolSelectionDialog(true);
    } else {
      // Fallback: abrir diálogo unificado directamente si no está disponible el diálogo de selección
    setShowUnifiedConnectionDialog(true);
    }
  }, [setEditSSHNode, setEditingRdpNode, setEditingFileConnectionNode, setShowUnifiedConnectionDialog, setShowProtocolSelectionDialog]);

  /**
   * Abrir diálogo nuevo RDP
   */
  const openNewRdpDialog = useCallback((targetFolder = null) => {
    setRdpTargetFolder(targetFolder);
    setRdpName('');
    setRdpServer('');
    setRdpUsername('');
    setRdpPassword('');
    setRdpPort(3389);
    setShowRdpDialog(true);
  }, [setRdpTargetFolder, setRdpName, setRdpServer, setRdpUsername, setRdpPassword, setRdpPort, setShowRdpDialog]);

  /**
   * Cerrar diálogo RDP
   */
  const closeRdpDialog = useCallback(() => {
    setShowRdpDialog(false);
    setRdpTargetFolder(null);
    setRdpName('');
    setRdpServer('');
    setRdpUsername('');
    setRdpPassword('');
    setRdpPort(3389);
    setRdpClientType('web-rdp');
  }, [setShowRdpDialog, setRdpTargetFolder, setRdpName, setRdpServer, setRdpUsername, setRdpPassword, setRdpPort, setRdpClientType]);

  /**
   * Abrir diálogo de edición RDP
   */
  const openEditRdpDialog = useCallback((node) => {
    // Abrir el gestor de conexiones RDP con los datos del nodo para editar
    setRdpNodeData(node.data);
    setEditingRdpNode(node);
    // Usar el diálogo unificado en modo edición RDP
    setShowUnifiedConnectionDialog(true);
  }, [setRdpNodeData, setEditingRdpNode, setShowUnifiedConnectionDialog]);

  /**
   * Guardar RDP en sidebar
   */
  const handleSaveRdpToSidebar = useCallback((rdpData, isEditing = false, originalNode = null, silent = false) => {
    if (isEditing && originalNode && !originalNode.isNew) {
      // Guardar datos antiguos para actualizar favoritos
      const oldConnection = connectionHelpers.fromSidebarNode(originalNode);
      
      // Actualizar nodo existente
      setNodes(prevNodes => {
        const nodesCopy = Array.isArray(prevNodes) ? [...prevNodes] : [];
        const nodeToEdit = findNodeByKey(nodesCopy, originalNode.key);
        
        if (nodeToEdit) {
          const isBastion = rdpData.useBastionWallix !== undefined
            ? !!rdpData.useBastionWallix
            : !!(nodeToEdit.data?.useBastionWallix || nodeToEdit.data?.isBastion);
          const wallixInfo = parseWallixUser(String(rdpData.bastionUser || rdpData.username || '').trim());

          nodeToEdit.label = rdpData.name || `${rdpData.server}:${rdpData.port}`;
          nodeToEdit.data = {
            ...nodeToEdit.data,
            type: 'rdp',
            name: rdpData.name,
            server: rdpData.server,
            username: rdpData.username,
            password: rdpData.password,
            port: rdpData.port || 3389,
            clientType: rdpData.clientType || 'web-rdp',
            preset: rdpData.preset || 'default',
            resolution: rdpData.resolution || '1920x1080',
            colorDepth: rdpData.colorDepth || 32,
            redirectFolders: rdpData.redirectFolders !== false && (rdpData.redirectFolders === true || rdpData.guacEnableDrive !== false),
            redirectClipboard: rdpData.redirectClipboard !== false,
            redirectPrinters: rdpData.redirectPrinters === true,
            redirectAudio: rdpData.redirectAudio !== false,
            fullscreen: rdpData.fullscreen === true,
            smartSizing: rdpData.smartSizing !== false,
            span: rdpData.span === true,
            admin: rdpData.admin === true,
            public: rdpData.public === true,
            // Campos específicos de Guacamole
            autoResize: rdpData.autoResize !== false, // Por defecto true, solo false si explícitamente se establece
            guacDpi: rdpData.guacDpi || 96,
            guacSecurity: rdpData.guacSecurity || 'any',
            guacEnableWallpaper: rdpData.guacEnableWallpaper !== false,
            guacEnableDrive: rdpData.guacEnableDrive !== false && (rdpData.guacEnableDrive === true || rdpData.redirectFolders !== false),
            guacDriveHostDir: (typeof rdpData.guacDriveHostDir === 'string') ? rdpData.guacDriveHostDir : '',
            guacEnableGfx: (rdpData.guacEnableGfx === true) || (rdpData.guacWin11Compat === true),
            ironRdpGraphics: (rdpData.ironRdpGraphics === 'bitmap' || rdpData.ironRdpGraphics === 'progressive')
              ? rdpData.ironRdpGraphics
              : 'egfx',
            useH264: rdpData.useH264 === true,
            bastionLogicalDesktop: rdpData.bastionLogicalDesktop !== false,
            // Nuevos flags avanzados
            guacEnableDesktopComposition: rdpData.guacEnableDesktopComposition === true,
            guacEnableFontSmoothing: rdpData.guacEnableFontSmoothing === true,
            guacEnableTheming: rdpData.guacEnableTheming === true,
            guacEnableFullWindowDrag: rdpData.guacEnableFullWindowDrag === true,
            guacEnableMenuAnimations: rdpData.guacEnableMenuAnimations === true,
            guacDisableGlyphCaching: rdpData.guacDisableGlyphCaching === true,
            guacDisableOffscreenCaching: rdpData.guacDisableOffscreenCaching === true,
            guacDisableBitmapCaching: rdpData.guacDisableBitmapCaching === true,
            guacDisableCopyRect: rdpData.guacDisableCopyRect === true,
            useBastionWallix: isBastion,
            isBastion: isBastion,
            // La UI RDP edita server/username: esos valores ganan sobre bastion* stale del form/nodo
            bastionHost: isBastion ? (rdpData.server || rdpData.bastionHost || '') : '',
            bastionUser: isBastion ? (rdpData.username || rdpData.bastionUser || '') : '',
            targetServer: isBastion
              ? (rdpData.targetServer || (wallixInfo.isWallix ? wallixInfo.targetServer : '') || nodeToEdit.data?.targetServer || '')
              : '',
            wallixService: isBastion
              ? (rdpData.wallixService || (wallixInfo.isWallix ? wallixInfo.protocol : '') || nodeToEdit.data?.wallixService || '')
              : ''
          };
          
          // Actualizar favoritos si la conexión estaba en favoritos
          if (oldConnection) {
            const newConnection = connectionHelpers.fromSidebarNode(nodeToEdit);
            updateFavoriteOnEdit(oldConnection, newConnection);
          }
        }
        
        return nodesCopy;
      });
    } else {
      // Crear un nuevo nodo RDP en la sidebar
      const newNode = {
        key: `rdp_${Date.now()}`,
        label: rdpData.name || `${rdpData.server}:${rdpData.port}`,
        data: {
          type: 'rdp',
          name: rdpData.name,
          server: rdpData.server,
          username: rdpData.username,
          password: rdpData.password,
          port: rdpData.port || 3389,
          clientType: rdpData.clientType || 'web-rdp',
          preset: rdpData.preset || 'default',
          resolution: rdpData.resolution || '1920x1080',
          colorDepth: rdpData.colorDepth || 32,
          redirectFolders: rdpData.redirectFolders !== false && (rdpData.redirectFolders === true || rdpData.guacEnableDrive !== false),
          redirectClipboard: rdpData.redirectClipboard !== false,
          redirectPrinters: rdpData.redirectPrinters === true,
          redirectAudio: rdpData.redirectAudio !== false,
          fullscreen: rdpData.fullscreen === true,
          smartSizing: rdpData.smartSizing !== false,
          span: rdpData.span === true,
          admin: rdpData.admin === true,
          public: rdpData.public === true,
          // Campos específicos de Guacamole
          autoResize: rdpData.autoResize !== false, // Por defecto true, solo false si explícitamente se establece
          guacDpi: rdpData.guacDpi || 96,
          guacSecurity: rdpData.guacSecurity || 'any',
          guacEnableWallpaper: rdpData.guacEnableWallpaper !== false,
          guacEnableDrive: rdpData.guacEnableDrive !== false && (rdpData.guacEnableDrive === true || rdpData.redirectFolders !== false),
          guacDriveHostDir: (typeof rdpData.guacDriveHostDir === 'string') ? rdpData.guacDriveHostDir : '',
          guacEnableGfx: (rdpData.guacEnableGfx === true) || (rdpData.guacWin11Compat === true),
          ironRdpGraphics: (rdpData.ironRdpGraphics === 'bitmap' || rdpData.ironRdpGraphics === 'progressive')
              ? rdpData.ironRdpGraphics
              : 'egfx',
          useH264: rdpData.useH264 === true,
          bastionLogicalDesktop: rdpData.bastionLogicalDesktop !== false,
          // Nuevos flags avanzados
          guacEnableDesktopComposition: rdpData.guacEnableDesktopComposition === true,
          guacEnableFontSmoothing: rdpData.guacEnableFontSmoothing === true,
          guacEnableTheming: rdpData.guacEnableTheming === true,
          guacEnableFullWindowDrag: rdpData.guacEnableFullWindowDrag === true,
          guacEnableMenuAnimations: rdpData.guacEnableMenuAnimations === true,
          guacDisableGlyphCaching: rdpData.guacDisableGlyphCaching === true,
          guacDisableOffscreenCaching: rdpData.guacDisableOffscreenCaching === true,
          guacDisableBitmapCaching: rdpData.guacDisableBitmapCaching === true,
          guacDisableCopyRect: rdpData.guacDisableCopyRect === true,
          useBastionWallix: !!(rdpData.useBastionWallix || rdpData.isBastion),
          isBastion: !!(rdpData.useBastionWallix || rdpData.isBastion),
          bastionHost: (rdpData.useBastionWallix || rdpData.isBastion)
            ? (rdpData.server || rdpData.bastionHost || '')
            : '',
          bastionUser: (rdpData.useBastionWallix || rdpData.isBastion)
            ? (rdpData.username || rdpData.bastionUser || '')
            : '',
          targetServer: (rdpData.useBastionWallix || rdpData.isBastion)
            ? (rdpData.targetServer || '')
            : '',
          wallixService: (rdpData.useBastionWallix || rdpData.isBastion)
            ? (rdpData.wallixService || '')
            : ''
        },
        draggable: true,
        droppable: false,
        uid: `rdp_${Date.now()}`,
        createdAt: new Date().toISOString(),
        isUserCreated: true
      };

      // Agregar el nodo al principio de la raíz del árbol
      setNodes(prevNodes => {
        const newNodes = Array.isArray(prevNodes) ? [...prevNodes] : [];
        newNodes.unshift(newNode);
        return newNodes;
      });
    }

    // Actualizar pestañas RDP si están abiertas
    if (isEditing && originalNode) {
      setRdpTabs(prevTabs => {
        return prevTabs.map(tab => {
          if (tab.originalKey === originalNode.key) {
            return {
              ...tab,
              label: rdpData.name || `${rdpData.server}:${rdpData.port}`,
              rdpConfig: {
                name: rdpData.name,
                server: rdpData.server,
                username: rdpData.username,
                domain: rdpData.domain,
                password: rdpData.password,
                port: rdpData.port || 3389,
                clientType: rdpData.clientType || 'web-rdp',
                preset: rdpData.preset || 'default',
                resolution: rdpData.resolution || '1920x1080',
                colorDepth: rdpData.colorDepth || 32,
                redirectFolders: rdpData.redirectFolders !== false && (rdpData.redirectFolders === true || rdpData.guacEnableDrive !== false),
                redirectClipboard: rdpData.redirectClipboard !== false,
                redirectPrinters: rdpData.redirectPrinters === true,
                redirectAudio: rdpData.redirectAudio !== false,
                fullscreen: rdpData.fullscreen === true,
                smartSizing: rdpData.smartSizing !== false,
                span: rdpData.span === true,
                admin: rdpData.admin === true,
                public: rdpData.public === true,
                // Campos específicos de Guacamole
                autoResize: rdpData.autoResize !== false, // Por defecto true, solo false si explícitamente se establece
                guacDpi: rdpData.guacDpi || 96,
                guacSecurity: rdpData.guacSecurity || 'any',
                guacEnableWallpaper: rdpData.guacEnableWallpaper !== false,
                guacEnableDrive: rdpData.guacEnableDrive !== false && (rdpData.guacEnableDrive === true || rdpData.redirectFolders !== false),
                guacDriveHostDir: (typeof rdpData.guacDriveHostDir === 'string') ? rdpData.guacDriveHostDir : '',
                guacEnableGfx: (rdpData.guacEnableGfx === true) || (rdpData.guacWin11Compat === true),
                ironRdpGraphics: (rdpData.ironRdpGraphics === 'bitmap' || rdpData.ironRdpGraphics === 'progressive')
              ? rdpData.ironRdpGraphics
              : 'egfx',
                useH264: rdpData.useH264 === true,
                bastionLogicalDesktop: rdpData.bastionLogicalDesktop !== false,
                guacDisableGlyphCaching: rdpData.guacDisableGlyphCaching === true,
                guacDisableOffscreenCaching: rdpData.guacDisableOffscreenCaching === true,
                guacDisableBitmapCaching: rdpData.guacDisableBitmapCaching === true,
                guacDisableCopyRect: rdpData.guacDisableCopyRect === true
              }
            };
          }
          return tab;
        });
      });
    }

    if (!silent) {
      notify({
        severity: 'success',
        summary: isEditing && originalNode && !originalNode.isNew ? translate('dialogs.formHandlers.rdpEdited') : translate('dialogs.formHandlers.rdpAdded'),
        detail: isEditing && originalNode && !originalNode.isNew ? translate('dialogs.formHandlers.rdpUpdated') : translate('dialogs.formHandlers.rdpAddedDetail', { name: rdpData.name || rdpData.server }),
        life: 3000
      });
    }

    setShowUnifiedConnectionDialog(false); // Cerrar diálogo unificado
    setRdpNodeData(null);
    setEditingRdpNode(null);
  }, [setNodes, findNodeByKey, setRdpTabs, setShowUnifiedConnectionDialog, setRdpNodeData, setEditingRdpNode, parseWallixUser, toast]);

  /**
   * Abrir diálogo de nueva conexión VNC
   */
  const openNewVncDialog = useCallback((targetFolder = null) => {
    setVncTargetFolder(targetFolder);
    setVncName('');
    setVncServer('');
    setVncPassword('');
    setVncPort(5900);
    setShowVncDialog(true);
  }, [setVncTargetFolder, setVncName, setVncServer, setVncPassword, setVncPort, setShowVncDialog]);

  /**
   * Cerrar diálogo VNC
   */
  const closeVncDialog = useCallback(() => {
    setShowVncDialog(false);
    setVncTargetFolder(null);
    setVncName('');
    setVncServer('');
    setVncPassword('');
    setVncPort(5900);
  }, [setShowVncDialog, setVncTargetFolder, setVncName, setVncServer, setVncPassword, setVncPort]);

  /**
   * Abrir diálogo de edición VNC
   */
  const openEditVncDialog = useCallback((node) => {
    setVncNodeData(node.data);
    setEditingVncNode(node);
    setShowUnifiedConnectionDialog(true);
  }, [setVncNodeData, setEditingVncNode, setShowUnifiedConnectionDialog]);

  /**
   * Guardar VNC en sidebar
   */
  const handleSaveVncToSidebar = useCallback((vncData, isEditing = false, originalNode = null, silent = false) => {
    if (isEditing && originalNode && !originalNode.isNew) {
      // Guardar datos antiguos para actualizar favoritos
      const oldConnection = connectionHelpers.fromSidebarNode(originalNode);
      
      // Actualizar nodo existente
      setNodes(prevNodes => {
        const nodesCopy = Array.isArray(prevNodes) ? [...prevNodes] : [];
        const nodeToEdit = findNodeByKey(nodesCopy, originalNode.key);
        
        if (nodeToEdit) {
          nodeToEdit.label = vncData.name || `${vncData.server}:${vncData.port}`;
          nodeToEdit.data = {
            ...nodeToEdit.data,
            type: 'vnc',
            name: vncData.name,
            server: vncData.server,
            username: vncData.username || '',
            password: vncData.password,
            port: vncData.port || 5900,
            clientType: vncData.clientType || 'web-vnc',
            explicitGuacamole: vncData.clientType === 'guacamole',
            resolution: vncData.resolution || '1024x768',
            colorDepth: vncData.colorDepth || 32,
            // Opciones VNC
            readOnly: vncData.readOnly === true,
            enableCompression: vncData.enableCompression !== false,
            imageQuality: vncData.imageQuality || 'lossless',
            autoReconnect: vncData.autoReconnect !== false,
            autoResize: vncData.autoResize !== false,
            redirectClipboard: vncData.redirectClipboard !== false,
            guacDpi: vncData.guacDpi || 96
          };
          
          // Actualizar favoritos si la conexión estaba en favoritos
          if (oldConnection) {
            const newConnection = connectionHelpers.fromSidebarNode(nodeToEdit);
            updateFavoriteOnEdit(oldConnection, newConnection);
          }
        }
        
        return nodesCopy;
      });
    } else {
      // Crear un nuevo nodo VNC en la sidebar
      const newNode = {
        key: `vnc_${Date.now()}`,
        label: vncData.name || `${vncData.server}:${vncData.port}`,
        data: {
          type: 'vnc',
          name: vncData.name,
          server: vncData.server,
          username: vncData.username || '',
          password: vncData.password,
          port: vncData.port || 5900,
          clientType: vncData.clientType || 'web-vnc',
          explicitGuacamole: vncData.clientType === 'guacamole',
          resolution: vncData.resolution || '1024x768',
          colorDepth: vncData.colorDepth || 32,
          // Opciones VNC
          readOnly: vncData.readOnly === true,
          enableCompression: vncData.enableCompression !== false,
          imageQuality: vncData.imageQuality || 'lossless',
          autoReconnect: vncData.autoReconnect !== false,
          autoResize: vncData.autoResize !== false,
          redirectClipboard: vncData.redirectClipboard !== false,
          guacDpi: vncData.guacDpi || 96
        },
        draggable: true,
        droppable: false,
        uid: `vnc_${Date.now()}`,
        createdAt: new Date().toISOString(),
        isUserCreated: true
      };

      // Agregar el nodo al principio de la raíz del árbol
      setNodes(prevNodes => {
        const newNodes = Array.isArray(prevNodes) ? [...prevNodes] : [];
        newNodes.unshift(newNode);
        return newNodes;
      });
    }

    // Actualizar pestañas VNC si están abiertas
    if (isEditing && originalNode) {
      setRdpTabs(prevTabs => {
        return prevTabs.map(tab => {
          if (tab.originalKey === originalNode.key && tab.type === 'vnc-guacamole') {
            return {
              ...tab,
              label: vncData.name || `${vncData.server}:${vncData.port}`,
              rdpConfig: {
                connectionType: 'vnc',
                clientType: vncData.clientType || 'web-vnc',
                hostname: vncData.server,
                username: vncData.username || '',
                password: vncData.password,
                port: vncData.port || 5900,
                resolution: vncData.resolution || '1600x1000',
                width: parseInt(vncData.resolution?.split('x')[0]) || 1024,
                height: parseInt(vncData.resolution?.split('x')[1]) || 768,
                dpi: vncData.guacDpi || 96,
                colorDepth: vncData.colorDepth || 32,
                readOnly: vncData.readOnly === true,
                enableCompression: vncData.enableCompression !== false,
                imageQuality: vncData.imageQuality || 'lossless',
                autoReconnect: vncData.autoReconnect !== false,
                autoResize: vncData.autoResize !== false,
                redirectClipboard: vncData.redirectClipboard !== false
              },
              vncConfig: {
                connectionType: 'vnc',
                clientType: vncData.clientType || 'web-vnc',
                hostname: vncData.server,
                username: vncData.username || '',
                password: vncData.password,
                port: vncData.port || 5900,
                resolution: vncData.resolution || '1600x1000',
                width: parseInt(vncData.resolution?.split('x')[0]) || 1024,
                height: parseInt(vncData.resolution?.split('x')[1]) || 768,
                dpi: vncData.guacDpi || 96,
                colorDepth: vncData.colorDepth || 32,
                readOnly: vncData.readOnly === true,
                enableCompression: vncData.enableCompression !== false,
                imageQuality: vncData.imageQuality || 'lossless',
                autoReconnect: vncData.autoReconnect !== false,
                autoResize: vncData.autoResize !== false,
                redirectClipboard: vncData.redirectClipboard !== false
              }
            };
          }
          return tab;
        });
      });
    }

    if (!silent) {
      notify({
        severity: 'success',
        summary: isEditing && originalNode && !originalNode.isNew ? translate('dialogs.formHandlers.vncEdited') : translate('dialogs.formHandlers.vncAdded'),
        detail: isEditing && originalNode && !originalNode.isNew ? translate('dialogs.formHandlers.vncUpdated') : translate('dialogs.formHandlers.vncAddedDetail', { name: vncData.name || vncData.server }),
        life: 3000
      });
    }

    // Solo cerrar diálogo unificado si estamos editando (no creando nueva)
    if (isEditing) {
      setShowUnifiedConnectionDialog(false);
      setVncNodeData(null);
      setEditingVncNode(null);
    }
    // Si es nueva conexión, el diálogo se cierra con onHide() en NewVNCConnectionDialog
  }, [setNodes, findNodeByKey, setRdpTabs, setShowUnifiedConnectionDialog, setVncNodeData, setEditingVncNode, toast]);

  /**
   * Guardar conexión de archivos (SFTP/FTP/SCP) en sidebar
   */
  const handleSaveFileConnectionToSidebar = useCallback((fileData, isEditing = false, originalNode = null, silent = false) => {
    // Validar que fileData existe y tiene los campos requeridos
    if (!fileData) {
      console.error('❌ handleSaveFileConnectionToSidebar: fileData es undefined');
      return;
    }

    if (!fileData.name || !fileData.host || !fileData.username) {
      console.error('❌ handleSaveFileConnectionToSidebar: Faltan campos requeridos', fileData);
      return;
    }
    
    const fileType = fileData.protocol || 'sftp'; // sftp, ftp, scp
    
    if (isEditing && originalNode && !originalNode.isNew) {
      // Guardar datos antiguos para actualizar favoritos
      const oldConnection = connectionHelpers.fromSidebarNode(originalNode);
      
      // Actualizar nodo existente
      setNodes(prevNodes => {
        const nodesCopy = Array.isArray(prevNodes) ? [...prevNodes] : [];
        const nodeToEdit = findNodeByKey(nodesCopy, originalNode.key);
        
        if (nodeToEdit) {
          nodeToEdit.label = fileData.name || `${fileData.host}:${fileData.port}`;
          nodeToEdit.data = {
            ...nodeToEdit.data,
            type: fileType,
            name: fileData.name,
            host: fileData.host,
            user: fileData.username,
            username: fileData.username,
            password: fileData.password || '',
            port: fileData.port || (fileType === 'ftp' ? 21 : 22),
            protocol: fileType,
            remoteFolder: fileData.remoteFolder || '',
            targetFolder: fileData.targetFolder || ''
          };
          
          // Actualizar favoritos si la conexión estaba en favoritos
          if (oldConnection) {
            const newConnection = connectionHelpers.fromSidebarNode(nodeToEdit);
            updateFavoriteOnEdit(oldConnection, newConnection);
          }
        }
        
        return nodesCopy;
      });
    } else {
      // Crear un nuevo nodo de archivos en la sidebar
      const newNode = {
        key: `${fileType}_${Date.now()}`,
        label: fileData.name || `${fileData.host}:${fileData.port}`,
        data: {
          type: fileType,
          name: fileData.name,
          host: fileData.host,
          user: fileData.username,
          username: fileData.username,
          password: fileData.password || '',
          port: fileData.port || (fileType === 'ftp' ? 21 : 22),
          protocol: fileType,
          remoteFolder: fileData.remoteFolder || '',
          targetFolder: fileData.targetFolder || ''
        },
        draggable: true,
        droppable: false,
        uid: `${fileType}_${Date.now()}`,
        createdAt: new Date().toISOString(),
        isUserCreated: true
      };

      // Agregar el nodo al principio de la raíz del árbol
      setNodes(prevNodes => {
        const newNodes = Array.isArray(prevNodes) ? [...prevNodes] : [];
        newNodes.unshift(newNode);
        return newNodes;
      });
    }

    if (!silent) {
      notify({
        severity: 'success',
        summary: isEditing ? translate('dialogs.formHandlers.connectionUpdated') : translate('dialogs.formHandlers.connectionAdded'),
        detail: isEditing ? translate('dialogs.formHandlers.fileUpdatedDetail', { name: fileData.name }) : translate('dialogs.formHandlers.fileAddedDetail', { name: fileData.name }),
        life: 3000
      });
    }

    setShowFileConnectionDialog(false); // Cerrar diálogo de archivos
  }, [setNodes, findNodeByKey, setShowFileConnectionDialog, toast]);

  /**
   * Abrir diálogo de edición de conexión de archivos
   */
  const openEditFileConnectionDialog = useCallback((node) => {
    // Guardar el nodo que se está editando
    setEditingFileConnectionNode(node);

    // Abrir el diálogo independiente de archivos
    setShowFileConnectionDialog(true);
  }, [setEditingFileConnectionNode, setShowFileConnectionDialog]);

  /**
   * Abrir diálogo nuevo de archivos
   */
  const openNewFileConnectionDialog = useCallback(() => {
    setShowFileConnectionDialog(true);
  }, [setShowFileConnectionDialog]);

  return {
    // Funciones de creación
    createNewFolder,
    createNewSSH,
    createNewRdp,
    createNewSSHTunnel,
    openEditSSHTunnelDialog,
    duplicateSSHTunnel,

    // Funciones de edición
    saveEditSSH,
    handleSaveSshToSidebar,
    handleSaveSSHTunnelToSidebar,
    saveEditFolder,

    // Funciones de diálogos
    openEditSSHDialog,
    openNewRdpDialog,
    closeRdpDialog,
    openEditRdpDialog,
    handleSaveRdpToSidebar,
    
    // Funciones VNC
    openNewVncDialog,
    closeVncDialog,
    openEditVncDialog,
    handleSaveVncToSidebar,
    handleSaveFileConnectionToSidebar,
    openEditFileConnectionDialog,
    openNewFileConnectionDialog,
    openNewUnifiedConnectionDialog,
    createNewPasswordEntry
  };
};

