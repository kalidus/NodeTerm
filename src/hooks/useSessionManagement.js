import { useState, useEffect, useRef, useCallback } from 'react';
import SessionManager from '../services/SessionManager';
import { createTerminalActionWrapper, handleUnblockForms } from '../utils/tabEventHandlers';
import { EVENT_NAMES, CONNECTION_STATUS } from '../utils/constants';
import { writeText as clipboardWriteText, readText as clipboardReadText } from '../utils/clipboard';
import { shouldBlockHumanInput } from '../services/terminalAgentState';
import { sshStatsStore } from '../services/SshStatsStore';
import { translate } from '../i18n/translate';

export const useSessionManagement = (toast, {
  sshTabs = [],
  setTabDistros,
  resizeTimeoutRef,
  hideTerminalContextMenu
} = {}) => {
  // Referencias para terminales
  const terminalRefs = useRef({});
  const activeListenersRef = useRef(new Set());

  // Session Manager
  const sessionManager = useRef(new SessionManager()).current;

  // Estado para trackear conexiones SSH
  const [sshConnectionStatus, setSshConnectionStatus] = useState({});

  // Efectos de inicialización
  useEffect(() => {
    // Configurar listeners de SSH si están disponibles
    if (window.electron && window.electron.ipcRenderer) {
      // Listener para estadísticas SSH
      window.electron.ipcRenderer.on('ssh:stats', (data) => {
        if (data && data.tabId) {
          sshStatsStore.setStats(data.tabId, data);
        }
      });

      // Cleanup on unmount
      return () => {
        window.electron.ipcRenderer.removeAllListeners('ssh:stats');
      };
    }
  }, []);

  // Effect para escuchar actualizaciones de estadísticas y capturar el distro
  useEffect(() => {
    if (!window.electron) return;

    // Función helper para obtener todos los terminales de un árbol de splits
    const getAllTerminalsFromTree = (node, result = []) => {
      if (!node) return result;
      if (node.type === 'terminal' && node.key) {
        result.push(node.key);
      } else if (node.type === 'split') {
        getAllTerminalsFromTree(node.first, result);
        getAllTerminalsFromTree(node.second, result);
      }
      return result;
    };

    // Obtener todos los tabIds actuales de terminales SSH (incluyendo splits)
    const currentTerminalTabs = [];
    sshTabs.forEach(tab => {
      if (tab.type === 'terminal') {
        currentTerminalTabs.push(tab.key);
      } else if (tab.type === 'split') {
        // Nuevo sistema: árbol de splits anidados
        if (tab.first || tab.second) {
          getAllTerminalsFromTree(tab, currentTerminalTabs);
        }
        // Sistema de array: agregar todos los terminales del array
        else if (tab.terminals && Array.isArray(tab.terminals)) {
          tab.terminals.forEach(terminal => {
            if (terminal && terminal.key) {
              currentTerminalTabs.push(terminal.key);
            }
          });
        }
        // Sistema legacy: agregar leftTerminal y rightTerminal
        else {
          if (tab.leftTerminal) currentTerminalTabs.push(tab.leftTerminal.key);
          if (tab.rightTerminal) currentTerminalTabs.push(tab.rightTerminal.key);
        }
      }
    });

    // Remover listeners de pestañas que ya no existen
    activeListenersRef.current.forEach(tabId => {
      if (!currentTerminalTabs.includes(tabId)) {
        const eventName = `${EVENT_NAMES.SSH_STATS_UPDATE}:${tabId}`;
        window.electron.ipcRenderer.removeAllListeners(eventName);
        activeListenersRef.current.delete(tabId);
        sshStatsStore.removeTab(tabId);
      }
    });

    // Agregar listeners para nuevas pestañas
    currentTerminalTabs.forEach(tabId => {
      if (!activeListenersRef.current.has(tabId)) {
        const eventName = `${EVENT_NAMES.SSH_STATS_UPDATE}:${tabId}`;
        const listener = (stats) => {
          sshStatsStore.setStats(tabId, stats);
          // Mantener compatibilidad con distro tracking
          if (stats && stats.distro && setTabDistros) {
            setTabDistros(prev => ({ ...prev, [tabId]: stats.distro }));
          }
        };

        window.electron.ipcRenderer.on(eventName, listener);
        activeListenersRef.current.add(tabId);
      }
    });

    // Cleanup function al desmontar el componente
    return () => {
      activeListenersRef.current.forEach(tabId => {
        const eventName = `${EVENT_NAMES.SSH_STATS_UPDATE}:${tabId}`;
        window.electron.ipcRenderer.removeAllListeners(eventName);
      });
      activeListenersRef.current.clear();

      // Limpiar timeout de resize si existe
      if (resizeTimeoutRef?.current) {
        clearTimeout(resizeTimeoutRef.current);
      }
    };
  }, [sshTabs, setTabDistros, resizeTimeoutRef]);

  // Listeners para estado de conexión SSH
  useEffect(() => {
    if (!window.electron || !window.electron.ipcRenderer) return;

    // Función para manejar estado de conexión
    const handleConnectionStatus = (originalKey, status) => {
      setSshConnectionStatus(prevStatus => {
        const newStatus = { ...prevStatus, [originalKey]: status };
        return newStatus;
      });
    };

    // Listeners estables con referencias fijas
    const handleSSHReady = async (data) => {
      if (data?.originalKey) {
        handleConnectionStatus(data.originalKey, CONNECTION_STATUS.CONNECTED);

        // Password ya no viaja en el evento; claim one-shot desde main si hubo login manual
        if (data.password) {
          window.dispatchEvent(new CustomEvent('ssh:password-correct', {
            detail: {
              originalKey: data.originalKey,
              password: data.password
            }
          }));
          return;
        }

        if (data.manualPasswordAvailable && window.electron?.ipcRenderer?.invoke) {
          try {
            const claimed = await window.electron.ipcRenderer.invoke('ssh:claim-manual-password', {
              tabId: data.tabId,
              originalKey: data.originalKey
            });
            if (claimed?.ok && claimed.password) {
              window.dispatchEvent(new CustomEvent('ssh:password-correct', {
                detail: {
                  originalKey: data.originalKey,
                  password: claimed.password
                }
              }));
            }
          } catch (e) {
            console.warn('No se pudo reclamar password manual para auto-guardar:', e?.message || e);
          }
        }
      }
    };

    const handleSSHError = (data) => {
      if (data?.originalKey) {
        handleConnectionStatus(data.originalKey, CONNECTION_STATUS.ERROR);
      }
    };

    const handleSSHDisconnected = (data) => {
      if (data?.originalKey) {
        handleConnectionStatus(data.originalKey, CONNECTION_STATUS.DISCONNECTED);
      }
    };

    // Registrar listeners
    window.electron.ipcRenderer.on('ssh-connection-ready', handleSSHReady);
    window.electron.ipcRenderer.on('ssh-connection-error', handleSSHError);
    window.electron.ipcRenderer.on('ssh-connection-disconnected', handleSSHDisconnected);

    // Cleanup usando removeAllListeners para asegurar limpieza completa
    return () => {
      window.electron.ipcRenderer.removeAllListeners('ssh-connection-ready');
      window.electron.ipcRenderer.removeAllListeners('ssh-connection-error');
      window.electron.ipcRenderer.removeAllListeners('ssh-connection-disconnected');
    };
  }, []);

  // Funciones de manejo de terminal (copy UI independiente del lock MCP)
  const handleCopyFromTerminal = useCallback(async (tabKey) => {
    const terminal = terminalRefs.current[tabKey];
    if (!terminal?.getSelection) {
      if (toast?.current?.show) {
        toast.current.show({
          severity: 'warn',
          summary: translate('dialogs.terminalClipboard.copy'),
          detail: translate('dialogs.terminalClipboard.unavailable'),
          life: 2000
        });
      }
      return;
    }
    const selection = terminal.getSelection();
    if (!selection) {
      if (toast?.current?.show) {
        toast.current.show({
          severity: 'info',
          summary: translate('dialogs.terminalClipboard.copy'),
          detail: translate('dialogs.terminalClipboard.noSelection'),
          life: 2000
        });
      }
      return;
    }
    try {
      await clipboardWriteText(selection);
      if (toast?.current?.show) {
        toast.current.show({
          severity: 'success',
          summary: translate('dialogs.terminalClipboard.copied'),
          detail: translate('dialogs.terminalClipboard.copiedDetail'),
          life: 2000
        });
      }
    } catch (error) {
      console.error('Error al copiar texto:', error);
      if (toast?.current?.show) {
        toast.current.show({
          severity: 'error',
          summary: translate('common.messages.error'),
          detail: translate('dialogs.terminalClipboard.copyFailed'),
          life: 3000
        });
      }
    }
  }, [toast]);

  const handlePasteToTerminal = useCallback(async (tabKey) => {
    const terminal = terminalRefs.current[tabKey];
    if (!terminal) return;
    // Solo bloquear envio al PTY cuando el agente tiene el terminal locked
    if (shouldBlockHumanInput(tabKey)) {
      if (toast?.current?.show) {
        toast.current.show({
          severity: 'warn',
          summary: translate('dialogs.terminalClipboard.locked'),
          detail: translate('dialogs.terminalClipboard.lockedDetail'),
          life: 2500
        });
      }
      return;
    }
    try {
      const text = await clipboardReadText();
      if (text) {
        terminal.focus();
        setTimeout(() => {
          terminal.paste(text);
          terminal.focus();
        }, 10);

        if (toast?.current?.show) {
          toast.current.show({
            severity: 'info',
            summary: translate('dialogs.terminalClipboard.pasted'),
            detail: translate('dialogs.terminalClipboard.pastedDetail'),
            life: 2000
          });
        }
      }
    } catch (error) {
      console.error('Error al pegar texto:', error);
      if (toast?.current?.show) {
        toast.current.show({
          severity: 'error',
          summary: translate('common.messages.error'),
          detail: translate('dialogs.terminalClipboard.pasteFailed'),
          life: 3000
        });
      }
    }
  }, [toast]);

  const handleSelectAllTerminal = useCallback((tabKey) => {
    if (terminalRefs.current[tabKey]) {
      const terminal = terminalRefs.current[tabKey];
      terminal.selectAll();
      if (toast?.current?.show) {
        toast.current.show({
          severity: 'info',
          summary: translate('dialogs.terminalClipboard.selected'),
          detail: translate('dialogs.terminalClipboard.selectedDetail'),
          life: 2000
        });
      }
    }
  }, [toast]);

  const handleClearTerminal = useCallback((tabKey) => {
    if (terminalRefs.current[tabKey]) {
      const terminal = terminalRefs.current[tabKey];
      terminal.clear();
      if (toast?.current?.show) {
        toast.current.show({
          severity: 'info',
          summary: translate('dialogs.terminalClipboard.cleared'),
          detail: translate('dialogs.terminalClipboard.clearedDetail'),
          life: 2000
        });
      }
    }
  }, [toast]);

  // Función para limpiar referencias de terminal
  const cleanupTerminalRef = useCallback((tabKey) => {
    if (terminalRefs.current[tabKey]) {
      delete terminalRefs.current[tabKey];
    }
    if (activeListenersRef.current.has(tabKey)) {
      activeListenersRef.current.delete(tabKey);
    }
    // Limpiar stats en el almacén reactivo
    sshStatsStore.removeTab(tabKey);
  }, []);

  // Función para desconectar una sesión SSH
  const disconnectSSHSession = useCallback((tabKey) => {
    // Cancelar cualquier timer de desconexión pendiente
    if (window.__sshDisconnectTimers && window.__sshDisconnectTimers[tabKey]) {
      clearTimeout(window.__sshDisconnectTimers[tabKey]);
      delete window.__sshDisconnectTimers[tabKey];
    }

    if (window.electron && window.electron.ipcRenderer) {
      window.electron.ipcRenderer.send('ssh:disconnect', tabKey);
    }
    cleanupTerminalRef(tabKey);
  }, [cleanupTerminalRef]);

  // Función helper para desconectar todos los terminales de un árbol
  const disconnectTree = useCallback((node) => {
    if (!node) return;
    if (node.type === 'terminal' && node.key) {
      disconnectSSHSession(node.key);
    } else if (node.type === 'split') {
      disconnectTree(node.first);
      disconnectTree(node.second);
    }
  }, [disconnectSSHSession]);

  // Función para desconectar sesión split
  const disconnectSplitSession = useCallback((splitTab) => {
    // Nuevo sistema: árbol de splits anidados
    if (splitTab.first || splitTab.second) {
      disconnectTree(splitTab);
    }
    // Sistema de array: desconectar todos los terminales
    else if (splitTab.terminals && Array.isArray(splitTab.terminals)) {
      splitTab.terminals.forEach(terminal => {
        if (terminal && terminal.key) {
          disconnectSSHSession(terminal.key);
        }
      });
    }
    // Sistema legacy: desconectar leftTerminal y rightTerminal
    else {
      if (splitTab.leftTerminal) {
        disconnectSSHSession(splitTab.leftTerminal.key);
      }
      if (splitTab.rightTerminal) {
        disconnectSSHSession(splitTab.rightTerminal.key);
      }
    }
  }, [disconnectSSHSession, disconnectTree]);

  // Función para desconectar sesión RDP-Guacamole
  const disconnectRDPSession = useCallback((tabKey) => {
    try {
      const ref = terminalRefs.current[tabKey];
      if (ref && typeof ref.disconnect === 'function') {
        ref.disconnect();
      }
    } catch (error) {
      console.error('Error al desconectar RDP:', error);
    }
    cleanupTerminalRef(tabKey);
  }, [cleanupTerminalRef]);

  // Función para redimensionar terminales
  const resizeTerminals = useCallback((activeTab) => {
    requestAnimationFrame(() => {
      if (activeTab.type === 'split') {
        // Para splits, redimensionar ambos terminales
        if (activeTab.leftTerminal && terminalRefs.current[activeTab.leftTerminal.key]) {
          terminalRefs.current[activeTab.leftTerminal.key].fit();
        }
        if (activeTab.rightTerminal && terminalRefs.current[activeTab.rightTerminal.key]) {
          terminalRefs.current[activeTab.rightTerminal.key].fit();
        }
      } else if (activeTab.type === 'terminal') {
        if (terminalRefs.current[activeTab.key]) {
          terminalRefs.current[activeTab.key].fit();
        } else {
          window.electron?.tabViews?.terminalCmd(activeTab.key, 'fit');
        }
      } else if (activeTab.type === 'rdp-guacamole' && terminalRefs.current[activeTab.key]) {
        terminalRefs.current[activeTab.key].fit();
      }
    });
  }, []);

  // Función para recargar sesiones desde almacenamiento
  const reloadSessionsFromStorage = useCallback(async () => {
    await sessionManager.initialize();
    const sessions = sessionManager.getAllSessions();
    const nodesFromSessions = sessions.map(session => ({
      key: session.id,
      label: session.name,
      data: {
        ...session,
        type: 'ssh',
      },
      draggable: true,
      droppable: false,
      uid: session.id,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt
    }));
    return nodesFromSessions;
  }, [sessionManager]);

  // === FUNCIONES WRAPPER DE TERMINAL ===
  const handleCopyFromTerminalWrapper = createTerminalActionWrapper(handleCopyFromTerminal, hideTerminalContextMenu);
  const handlePasteToTerminalWrapper = createTerminalActionWrapper(handlePasteToTerminal, hideTerminalContextMenu);
  const handleSelectAllTerminalWrapper = createTerminalActionWrapper(handleSelectAllTerminal, hideTerminalContextMenu);
  const handleClearTerminalWrapper = createTerminalActionWrapper(handleClearTerminal, hideTerminalContextMenu);

  // === FUNCIÓN WRAPPER PARA DESBLOQUEAR FORMULARIOS ===
  const handleUnblockFormsWrapper = useCallback(() => handleUnblockForms(toast), [toast]);

  return {
    // Referencias
    terminalRefs,
    activeListenersRef,
    sessionManager,

    // Almacén reactivo de stats (sin desencadenar re-renders en App.js)
    sshStatsByTabId: sshStatsStore.getAllStats(),
    setSshStatsByTabId: (cbOrVal) => {
      if (typeof cbOrVal === 'function') {
        const updated = cbOrVal(sshStatsStore.getAllStats());
        if (updated && typeof updated === 'object') {
          Object.entries(updated).forEach(([id, st]) => sshStatsStore.setStats(id, st));
        }
      } else if (cbOrVal && typeof cbOrVal === 'object') {
        Object.entries(cbOrVal).forEach(([id, st]) => sshStatsStore.setStats(id, st));
      }
    },
    sshConnectionStatus,
    setSshConnectionStatus,

    // Funciones de terminal
    handleCopyFromTerminal,
    handlePasteToTerminal,
    handleSelectAllTerminal,
    handleClearTerminal,

    // Funciones wrapper de terminal
    handleCopyFromTerminalWrapper,
    handlePasteToTerminalWrapper,
    handleSelectAllTerminalWrapper,
    handleClearTerminalWrapper,

    // Funciones wrapper adicionales
    handleUnblockFormsWrapper,

    // Funciones de gestión de sesiones
    cleanupTerminalRef,
    disconnectSSHSession,
    disconnectSplitSession,
    disconnectRDPSession,
    resizeTerminals,
    reloadSessionsFromStorage
  };
};
