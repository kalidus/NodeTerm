import React, { useRef, useState, useLayoutEffect } from 'react';
import { getAgentSession, setHumanInputLocked } from '../../services/terminalAgentState';
import { openTerminalSearch } from '../../utils/terminalSearch';
import { isSplittableLocal } from '../../utils/localPtyChannel';
import { clampFixedMenuPosition } from '../ui/AppMenu';
import { useTranslation } from '../../i18n/hooks/useTranslation';

const TerminalContextMenu = ({
  terminalContextMenu,
  setTerminalContextMenu,
  onCopy,
  onPaste,
  onSelectAll,
  onClear,
  onStartRecording,
  onStopRecording,
  isRecording = false,
  handleToggleBroadcast,
  handleToggleBroadcastTarget,
  getAllTabs,
  onShowSystemMonitor,
  onShowFileExplorer,
  isSSHSession = false,
  openInSplit,
  openLocalInSplit
}) => {
  const { t } = useTranslation('session');
  const menuRef = useRef(null);
  const [position, setPosition] = useState({ left: -9999, top: -9999, maxHeight: undefined });

  useLayoutEffect(() => {
    if (terminalContextMenu && menuRef.current) {
      const el = menuRef.current;
      const { left, top, maxHeight } = clampFixedMenuPosition({
        x: terminalContextMenu.mouseX,
        y: terminalContextMenu.mouseY,
        width: el.offsetWidth,
        height: el.offsetHeight
      });
      setPosition({ left, top, maxHeight });
    }
  }, [terminalContextMenu]);

  if (!terminalContextMenu) return null;

  const allTabs = getAllTabs ? getAllTabs() : [];

  let parentTab = allTabs.find(t => t.key === terminalContextMenu.tabKey);
  if (!parentTab) {
    parentTab = allTabs.find(tab => {
      if (tab.type !== 'split') return false;

      const hasChild = (node) => {
        if (!node) return false;
        if (node.key === terminalContextMenu.tabKey) return true;
        if (node.type === 'split') return hasChild(node.first) || hasChild(node.second);
        return false;
      };

      if (tab.first || tab.second) {
        return hasChild(tab.first) || hasChild(tab.second);
      } else if (Array.isArray(tab.terminals)) {
        return tab.terminals.some(t => t.key === terminalContextMenu.tabKey);
      } else if (tab.leftTerminal && tab.rightTerminal) {
        return tab.leftTerminal.key === terminalContextMenu.tabKey ||
          tab.rightTerminal.key === terminalContextMenu.tabKey;
      }
      return false;
    });
  }

  const isBroadcasting = parentTab ? parentTab.isBroadcastActive : false;

  const handleCopy = () => {
    onCopy(terminalContextMenu.tabKey);
  };

  const handlePaste = () => {
    onPaste(terminalContextMenu.tabKey);
  };

  const handleSelectAll = () => {
    onSelectAll(terminalContextMenu.tabKey);
  };

  const handleClear = () => {
    onClear(terminalContextMenu.tabKey);
  };

  const handleSearch = () => {
    const key = terminalContextMenu.tabKey;
    setTerminalContextMenu(null);
    if (key) openTerminalSearch(key);
  };

  const handleToggleRecording = () => {
    if (isRecording) {
      onStopRecording && onStopRecording(terminalContextMenu.tabKey);
    } else {
      onStartRecording && onStartRecording(terminalContextMenu.tabKey);
    }
  };

  const findTerminalInTab = (node, key) => {
    if (!node) return null;
    if (node.key === key) return node;
    if (node.type === 'split') {
      if (node.first || node.second) {
        return findTerminalInTab(node.first, key) || findTerminalInTab(node.second, key);
      }
      if (node.leftTerminal || node.rightTerminal) {
        return findTerminalInTab(node.leftTerminal, key) || findTerminalInTab(node.rightTerminal, key);
      }
      if (Array.isArray(node.terminals)) {
        for (const t of node.terminals) {
          const found = findTerminalInTab(t, key);
          if (found) return found;
        }
      }
    }
    return null;
  };

  const activeTerminal = (() => {
    if (!terminalContextMenu) return null;
    for (const tab of allTabs) {
      const found = findTerminalInTab(tab, terminalContextMenu.tabKey);
      if (found) return found;
    }
    // Fallback: la propia pestaña (local-terminal / legacy powershell)
    return allTabs.find((tab) => tab.key === terminalContextMenu.tabKey) || null;
  })();

  const hasSSHConfig = !!(activeTerminal?.sshConfig?.host || activeTerminal?.sshConfig?.username);
  const localSplitSource = (() => {
    if (hasSSHConfig) return null;
    if (activeTerminal && isSplittableLocal(activeTerminal)) return activeTerminal;
    if (parentTab && isSplittableLocal(parentTab)) return parentTab;
    return null;
  })();

  const handleOpenInSplit = (orientation) => {
    if (!activeTerminal || !activeTerminal.sshConfig) {
      console.warn('No active terminal or sshConfig found for split');
      setTerminalContextMenu(null);
      return;
    }

    const sshNode = {
      key: activeTerminal.originalKey || activeTerminal.sshConfig.originalKey || activeTerminal.key,
      label: activeTerminal.label || activeTerminal.sshConfig.name || 'Terminal',
      data: {
        host: activeTerminal.sshConfig.host,
        user: activeTerminal.sshConfig.username,
        password: activeTerminal.sshConfig.password,
        port: activeTerminal.sshConfig.port,
        useBastionWallix: activeTerminal.sshConfig.useBastionWallix || false,
        bastionHost: activeTerminal.sshConfig.bastionHost || '',
        bastionUser: activeTerminal.sshConfig.bastionUser || '',
        x11Forwarding: activeTerminal.sshConfig.x11Forwarding || false,
        agentForwarding: activeTerminal.sshConfig.agentForwarding || false,
        autoRecording: activeTerminal.sshConfig.autoRecording || false,
        proxyJumpEnabled: activeTerminal.sshConfig.proxyJumpEnabled || false,
        jumpHost: activeTerminal.sshConfig.jumpHost || '',
        jumpPort: activeTerminal.sshConfig.jumpPort || 22,
        jumpUser: activeTerminal.sshConfig.jumpUser || '',
        jumpAuthMethod: activeTerminal.sshConfig.jumpAuthMethod || 'password',
        jumpPassword: activeTerminal.sshConfig.jumpPassword || '',
        jumpPrivateKey: activeTerminal.sshConfig.jumpPrivateKey || '',
        hostKeyPolicy: activeTerminal.sshConfig.hostKeyPolicy || 'warn_new',
        legacyCompatibility: !!activeTerminal.sshConfig.legacyCompatibility
      }
    };

    if (openInSplit) {
      openInSplit(sshNode, { key: terminalContextMenu.tabKey }, orientation);
    }
    setTerminalContextMenu(null);
  };

  const handleOpenLocalSplit = (orientation) => {
    if (!localSplitSource || !openLocalInSplit) {
      setTerminalContextMenu(null);
      return;
    }
    openLocalInSplit(localSplitSource, { key: terminalContextMenu.tabKey }, orientation);
    setTerminalContextMenu(null);
  };

  const extractTerminals = (tab) => {
    const list = [];
    if (!tab) return list;
    if (tab.type === 'terminal' || tab.type === 'local-terminal') {
      list.push({ key: tab.key, label: tab.label || tab.key });
    } else if (tab.type === 'split') {
      if (tab.first || tab.second) {
        if (tab.first) list.push(...extractTerminals(tab.first));
        if (tab.second) list.push(...extractTerminals(tab.second));
      } else if (Array.isArray(tab.terminals)) {
        tab.terminals.forEach(t => list.push(...extractTerminals(t)));
      } else if (tab.leftTerminal && tab.rightTerminal) {
        list.push(...extractTerminals(tab.leftTerminal));
        list.push(...extractTerminals(tab.rightTerminal));
      }
    }
    return list;
  };

  const terminalsInGroup = isBroadcasting && parentTab ? extractTerminals(parentTab) : [];

  return (
    <>
      <div
        ref={menuRef}
        className="app-menu-surface terminal-context-menu"
        style={{
          position: 'fixed',
          left: position.left,
          top: position.top,
          zIndex: 9999,
          minWidth: '200px',
          maxWidth: '300px',
          maxHeight: position.maxHeight ?? 'calc(100vh - 16px)',
          overflowY: 'auto',
          overflowX: 'hidden',
          visibility: position.left === -9999 ? 'hidden' : 'visible'
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div
          className="menu-item"
          style={{
            padding: '8px 12px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
          onClick={handleCopy}
        >
          <i className="pi pi-copy" style={{ width: '16px' }}></i>
          {t('terminal.menuCopy')}
          <span className="context-kbd">Ctrl+Shift+C</span>
        </div>
        <div
          className="menu-item"
          style={{
            padding: '8px 12px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
          onClick={handlePaste}
        >
          <i className="pi pi-clipboard" style={{ width: '16px' }}></i>
          {t('terminal.menuPaste')}
          <span className="context-kbd">Ctrl+Shift+V</span>
        </div>
        <div className="menu-separator" style={{ height: '1px', margin: '4px 0' }}></div>
        <div
          className="menu-item"
          style={{
            padding: '8px 12px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
          onClick={handleSelectAll}
        >
          <i className="pi pi-list" style={{ width: '16px' }}></i>
          {t('terminal.menuSelectAll')}
        </div>
        <div className="menu-separator" style={{ height: '1px', margin: '4px 0' }}></div>
        <div
          className="menu-item"
          style={{
            padding: '8px 12px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
          onClick={handleSearch}
        >
          <i className="pi pi-search" style={{ width: '16px' }}></i>
          {t('terminal.menuSearch')}
          <span className="context-kbd">Ctrl+F</span>
        </div>
        <div
          className="menu-item"
          style={{
            padding: '8px 12px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
          onClick={handleClear}
        >
          <i className="pi pi-eraser" style={{ width: '16px' }}></i>
          {t('terminal.menuClear')}
        </div>
        {terminalContextMenu?.tabKey && (() => {
          const isLocked = !!getAgentSession(terminalContextMenu.tabKey).humanInputLocked;
          return (
            <>
              <div className="menu-separator" style={{ height: '1px', margin: '4px 0' }}></div>
              <div
                className="menu-item"
                style={{
                  padding: '8px 12px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  color: isLocked ? '#f59e0b' : 'inherit'
                }}
                onClick={() => {
                  setHumanInputLocked(terminalContextMenu.tabKey, !isLocked);
                  setTerminalContextMenu(null);
                }}
              >
                <i className={`pi ${isLocked ? 'pi-lock-open' : 'pi-lock'}`} style={{ width: '16px', color: isLocked ? '#f59e0b' : 'inherit' }}></i>
                {isLocked ? t('terminal.unlockKeyboard') : t('terminal.lockKeyboard')}
              </div>
            </>
          );
        })()}
        <div className="menu-separator" style={{ height: '1px', margin: '4px 0' }}></div>
        {(onStartRecording || onStopRecording) && (
          <div
            className="menu-item"
            style={{
              padding: '8px 12px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              color: isRecording ? '#d32f2f' : '#4caf50'
            }}
            onClick={handleToggleRecording}
          >
            <i className={isRecording ? 'pi pi-stop-circle' : 'pi pi-circle'} style={{ width: '16px', color: isRecording ? '#d32f2f' : '#4caf50' }}></i>
            {isRecording ? t('terminal.menuStopRecording') : t('terminal.menuStartRecording')}
          </div>
        )}
        {handleToggleBroadcast && parentTab && (
          <>
            <div className="menu-separator" style={{ height: '1px', margin: '4px 0' }}></div>
            <div
              className="menu-item"
              style={{
                padding: '8px 12px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}
              onClick={(e) => {
                e.stopPropagation();
                if (parentTab) {
                  handleToggleBroadcast(parentTab.key);
                }
              }}
            >
              <i className={`pi ${isBroadcasting ? 'pi-eye-slash' : 'pi-wifi'}`} style={{ width: '16px' }}></i>
              {isBroadcasting ? t('terminal.broadcastOff') : t('terminal.broadcastOnMenu')}
            </div>

            {isBroadcasting && terminalsInGroup.length > 0 && (
              <div style={{ marginTop: '4px' }}>
                <div className="menu-header" style={{ padding: '8px 12px 4px 12px', fontWeight: 'bold', fontSize: 'calc(var(--ui-font-size, 14px) - 3px)', color: 'var(--ui-context-text)', opacity: 0.7, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  {t('terminal.broadcastTargets')}
                </div>
                {terminalsInGroup.map(term => {
                  const isExcluded = parentTab.broadcastExcludedTargets?.includes(term.key);
                  const isChecked = !isExcluded;

                  return (
                    <div
                      key={term.key}
                      className="menu-item"
                      style={{
                        padding: '6px 12px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        fontSize: 'calc(var(--ui-font-size, 14px) - 1px)'
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (handleToggleBroadcastTarget) {
                          handleToggleBroadcastTarget(parentTab.key, term.key);
                        }
                      }}
                    >
                      <i className={`pi ${isChecked ? 'pi-check-square' : 'pi-stop'}`} style={{ width: '16px', color: isChecked ? '#4caf50' : 'inherit', opacity: isChecked ? 1 : 0.5 }}></i>
                      <span style={{ opacity: isChecked ? 1 : 0.6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '140px' }}>
                        {term.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* SSH System Monitor */}
        {isSSHSession && onShowSystemMonitor && (
          <>
            <div className="menu-separator" style={{ height: '1px', margin: '4px 0' }} />
            <div
              className="menu-item"
              style={{
                padding: '8px 12px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                color: '#58a6ff'
              }}
              onClick={() => {
                onShowSystemMonitor(terminalContextMenu.tabKey);
                setTerminalContextMenu(null);
              }}
            >
              <i className="pi pi-chart-bar" style={{ width: '16px', color: '#58a6ff' }} />
              {t('terminal.systemMonitorMenu')}
            </div>
          </>
        )}

        {/* SSH File Explorer */}
        {isSSHSession && onShowFileExplorer && (
          <>
            <div className="menu-separator" style={{ height: '1px', margin: '4px 0' }} />
            <div
              className="menu-item"
              style={{
                padding: '8px 12px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                color: '#eab308'
              }}
              onClick={() => {
                onShowFileExplorer(terminalContextMenu.tabKey);
                setTerminalContextMenu(null);
              }}
            >
              <i className="pi pi-folder-open" style={{ width: '16px', color: '#eab308' }} />
              {t('terminal.fileExplorerMenu')}
            </div>
          </>
        )}

        {/* SSH Split Option */}
        {hasSSHConfig && openInSplit && (
          <>
            <div className="menu-separator" style={{ height: '1px', margin: '4px 0' }} />
            <div
              className="menu-item"
              style={{
                padding: '8px 12px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                color: '#38bdf8'
              }}
              onClick={() => {
                handleOpenInSplit('vertical');
              }}
            >
              <i className="pi pi-arrows-v" style={{ width: '16px', color: '#38bdf8' }} />
              {t('terminal.splitVertical')}
            </div>
            <div
              className="menu-item"
              style={{
                padding: '8px 12px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                color: '#38bdf8'
              }}
              onClick={() => {
                handleOpenInSplit('horizontal');
              }}
            >
              <i className="pi pi-arrows-h" style={{ width: '16px', color: '#38bdf8' }} />
              {t('terminal.splitHorizontal')}
            </div>
          </>
        )}

        {!!localSplitSource && openLocalInSplit && (
          <>
            <div className="menu-separator" style={{ height: '1px', margin: '4px 0' }} />
            <div
              className="menu-item"
              style={{
                padding: '8px 12px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                color: '#38bdf8'
              }}
              onClick={() => handleOpenLocalSplit('vertical')}
            >
              <i className="pi pi-arrows-v" style={{ width: '16px', color: '#38bdf8' }} />
              {t('terminal.splitLocalVertical')}
            </div>
            <div
              className="menu-item"
              style={{
                padding: '8px 12px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                color: '#38bdf8'
              }}
              onClick={() => handleOpenLocalSplit('horizontal')}
            >
              <i className="pi pi-arrows-h" style={{ width: '16px', color: '#38bdf8' }} />
              {t('terminal.splitLocalHorizontal')}
            </div>
          </>
        )}
      </div>

      {/* Overlay para cerrar menú al hacer clic fuera */}
      <div
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 9998
        }}
        onClick={() => setTerminalContextMenu(null)}
        onContextMenu={(e) => {
          e.preventDefault();
          setTerminalContextMenu(null);
        }}
      />
    </>
  );
};

export default TerminalContextMenu;
