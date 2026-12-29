import React, { useState, useRef, useCallback, useEffect } from 'react';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { useTranslation } from '../i18n/hooks/useTranslation';
import '../styles/components/connection-details-panel.css';
import { iconThemes } from '../themes/icon-themes';
import { FolderIconPresets, FolderIconRenderer } from './FolderIconSelector';
import { SSHIconPresets, SSHIconRenderer } from './SSHIconSelector';
import TerminalFrame from './TerminalFrame';
import { writeText as clipboardWriteText } from '../utils/clipboard';
import { getUiFontSizePx } from '../utils/sidebarFontStack';

// Wrapper estable (no definir componentes dentro del render — remonta hijos y pierde foco al escribir)
const DetailsPanelWrapper = ({
  collapsed,
  isResizing,
  panelHeight,
  panelRef,
  onResizeStart,
  label,
  iconNode,
  closeBtn,
  rightButtons,
  children,
  onMinimize,
  onMaximize,
  onClose
}) => (
  <div
    className={`connection-details-panel ${collapsed ? 'collapsed' : ''} ${isResizing ? 'resizing' : ''}`}
    style={!collapsed ? { height: `${panelHeight}px`, maxHeight: `${panelHeight}px` } : {}}
    ref={panelRef}
  >
    {!collapsed && (
      <div
        className="panel-resizer"
        onMouseDown={onResizeStart}
        style={{ zIndex: 100, top: '-2px', height: '6px' }}
      />
    )}
    <TerminalFrame
      style={{ height: '100%', width: '100%' }}
      showControls={false}
      title={
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', minHeight: '20px' }}>
          <div style={{ position: 'absolute', left: 0, display: 'flex', alignItems: 'center' }}>
            {closeBtn}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
            {iconNode}
            <span>{label}</span>
          </div>
        </div>
      }
      headerExtra={
        <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
          {rightButtons}
        </div>
      }
      onMinimize={onMinimize}
      onMaximize={onMaximize}
      onClose={onClose}
    >
      {!collapsed && (
        <div className="details-content">
          {children}
        </div>
      )}
    </TerminalFrame>
  </div>
);

// Componente para campos editables
const EditableField = ({
  label,
  value,
  onEdit,
  isEditing,
  editValue,
  onValueChange,
  onSave,
  onKeyDown,
  isPassword = false,
  onCopy = null,
  copyValue = null
}) => {
  const { t } = useTranslation('dialogs');
  const rowRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!isEditing) return;
    const timer = requestAnimationFrame(() => {
      const el = inputRef.current;
      const input = el?.input || el?.querySelector?.('input') || el;
      if (input?.focus) {
        input.focus();
        input.select?.();
      }
    });
    return () => cancelAnimationFrame(timer);
  }, [isEditing]);

  const handleBlur = () => {
    requestAnimationFrame(() => {
      if (!rowRef.current?.contains(document.activeElement)) {
        onSave();
      }
    });
  };

  const handleCopy = (e) => {
    e.stopPropagation();
    if (onCopy && copyValue) {
      onCopy(copyValue, label);
    }
  };

  if (isEditing) {
    return (
      <div className="detail-row editing" ref={rowRef}>
        <div className="detail-label">{label}</div>
        <div className="detail-value detail-value--editing">
          <InputText
            ref={inputRef}
            type={isPassword ? 'password' : 'text'}
            value={editValue}
            onChange={(e) => onValueChange(e.target.value)}
            onKeyDown={onKeyDown}
            onBlur={handleBlur}
            className="editable-input"
            autoComplete="off"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="detail-row" onClick={onEdit} style={{ cursor: 'pointer' }}>
      <div className="detail-label">{label}</div>
      <div className="detail-value editable-value" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
        <span style={{ flex: 1 }}>{value || <span style={{ opacity: 0.5 }}>{t('connectionDetails.clickToEdit')}</span>}</span>
        {onCopy && copyValue && (
          <i
            className="pi pi-copy"
            style={{
              fontSize: '10px',
              opacity: 0.5,
              cursor: 'pointer',
              padding: '2px',
              transition: 'opacity 0.2s'
            }}
            onClick={handleCopy}
            onMouseEnter={(e) => e.currentTarget.style.opacity = '1'}
            onMouseLeave={(e) => e.currentTarget.style.opacity = '0.5'}
            title={t('connectionDetails.copy')}
          ></i>
        )}
        <i className="pi pi-pencil" style={{ fontSize: '10px', opacity: 0.5 }}></i>
      </div>
    </div>
  );
};

const ConnectionDetailsPanel = ({
  selectedNode,
  uiTheme = 'Light',
  iconTheme = 'modern',
  sessionActionIconTheme = 'modern',
  onNodeUpdate = null, // Función para actualizar el nodo
  onOpenSSHConnection,
  onOpenVncConnection,
  collapsed: controlledCollapsed,
  onCollapseChange,
  onClose
}) => {
  // TODOS LOS HOOKS DEBEN IR AL PRINCIPIO, ANTES DE CUALQUIER RETORNO CONDICIONAL
  const { t } = useTranslation('dialogs');
  const { t: tCommon } = useTranslation('common');
  const [localCollapsed, setLocalCollapsed] = useState(false);
  const isControlled = controlledCollapsed !== undefined;
  const collapsed = isControlled ? controlledCollapsed : localCollapsed;
  const setCollapsed = (val) => {
    if (isControlled) {
      onCollapseChange?.(val);
    } else {
      setLocalCollapsed(val);
    }
  };
  const [panelHeight, setPanelHeight] = useState(() => {
    // Cargar altura guardada del localStorage
    const saved = localStorage.getItem('connectionDetailsPanelHeight');
    return saved ? parseInt(saved, 10) : 200;
  });
  const [isResizing, setIsResizing] = useState(false);
  const [editingField, setEditingField] = useState(null); // { section, field }
  const [editValue, setEditValue] = useState('');
  const panelRef = useRef(null);
  const resizeStartY = useRef(0);
  const resizeStartHeight = useRef(0);

  // Handlers para redimensionamiento
  const handleResizeStart = useCallback((e) => {
    e.preventDefault();
    setIsResizing(true);
    resizeStartY.current = e.clientY;
    resizeStartHeight.current = panelHeight;
    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';
  }, [panelHeight]);

  const handleResizeMove = useCallback((e) => {
    if (!isResizing) return;

    const delta = resizeStartY.current - e.clientY; // Invertido porque arrastramos hacia arriba
    const newHeight = Math.max(150, Math.min(500, resizeStartHeight.current + delta));
    setPanelHeight(newHeight);
  }, [isResizing]);

  const handleResizeEnd = useCallback(() => {
    if (isResizing) {
      setIsResizing(false);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      // Guardar altura en localStorage
      localStorage.setItem('connectionDetailsPanelHeight', panelHeight.toString());
    }
  }, [isResizing, panelHeight]);

  // Event listeners para el redimensionamiento
  useEffect(() => {
    if (isResizing) {
      document.addEventListener('mousemove', handleResizeMove);
      document.addEventListener('mouseup', handleResizeEnd);

      return () => {
        document.removeEventListener('mousemove', handleResizeMove);
        document.removeEventListener('mouseup', handleResizeEnd);
      };
    }
  }, [isResizing, handleResizeMove, handleResizeEnd]);

  // Función para iniciar edición
  const startEdit = useCallback((section, field, currentValue) => {
    setEditingField({ section, field });
    setEditValue(currentValue || '');
  }, []);

  // Función para guardar cambios
  const saveEdit = useCallback(() => {
    if (!selectedNode || !editingField || !onNodeUpdate) return;

    const { section, field } = editingField;
    const updatedNode = { ...selectedNode };

    // Mapear campos a la estructura del nodo
    if (section === 'display' && field === 'name') {
      updatedNode.label = editValue;
    } else if (section === 'display' && field === 'description') {
      if (!updatedNode.data) updatedNode.data = {};
      updatedNode.data.description = editValue;
    } else if (section === 'connection' && field === 'hostname') {
      if (!updatedNode.data) updatedNode.data = {};
      if (updatedNode.data.useBastionWallix) {
        updatedNode.data.bastionHost = editValue;
      } else {
        updatedNode.data.host = editValue;
        updatedNode.data.hostname = editValue;
        updatedNode.data.server = editValue;
      }
    } else if (section === 'connection' && field === 'username') {
      if (!updatedNode.data) updatedNode.data = {};
      if (updatedNode.data.useBastionWallix) {
        updatedNode.data.bastionUser = editValue;
      } else {
        updatedNode.data.user = editValue;
        updatedNode.data.username = editValue;
      }
    } else if (section === 'connection' && field === 'password') {
      if (!updatedNode.data) updatedNode.data = {};
      updatedNode.data.password = editValue;
    } else if (section === 'connection' && field === 'domain') {
      if (!updatedNode.data) updatedNode.data = {};
      updatedNode.data.domain = editValue;
    } else if (section === 'protocol' && field === 'port') {
      if (!updatedNode.data) updatedNode.data = {};
      updatedNode.data.port = parseInt(editValue, 10) || (isSSH ? 22 : isRDP ? 3389 : 5900);
    } else if (section === 'folders' && field === 'remote') {
      if (!updatedNode.data) updatedNode.data = {};
      updatedNode.data.remoteFolder = editValue;
    } else if (section === 'folders' && field === 'target') {
      if (!updatedNode.data) updatedNode.data = {};
      updatedNode.data.targetFolder = editValue;
    }

    // Actualizar el nodo
    onNodeUpdate(updatedNode);

    setEditingField(null);
    setEditValue('');
  }, [selectedNode, editingField, editValue, onNodeUpdate]);

  // Función para cancelar edición
  const cancelEdit = useCallback(() => {
    setEditingField(null);
    setEditValue('');
  }, []);

  // Manejar Enter y Escape
  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveEdit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelEdit();
    }
  }, [saveEdit, cancelEdit]);

  // Función para copiar al portapapeles (UI; MCP usa inject_secret, no clipboard)
  const copyToClipboard = useCallback(async (text, fieldName) => {
    if (!text) return;

    try {
      await clipboardWriteText(text);

      // Mostrar notificación (si hay un sistema de toast disponible)
      if (window.toast?.current?.show) {
        window.toast.current.show({
          severity: 'success',
          summary: t('connectionDetails.copied'),
          detail: t('connectionDetails.copiedField', { field: fieldName }),
          life: 2000
        });
      }
    } catch (err) {
      console.error('Error copiando al portapapeles:', err);
      if (window.toast?.current?.show) {
        window.toast.current.show({
          severity: 'error',
          summary: tCommon('messages.error'),
          detail: t('connectionDetails.copyFailed'),
          life: 2000
        });
      }
    }
  }, [t, tCommon]);

  // DEFINICIONES DE VARIABLES (Movidas antes de los retornos condicionales)
  const data = selectedNode?.data;
  const label = selectedNode?.label;
  const isFolder = selectedNode?.droppable;
  const isSSH = data && data.type === 'ssh';
  const isRDP = data && (data.type === 'rdp' || data.type === 'rdp-guacamole');
  const isVNC = data && (data.type === 'vnc' || data.type === 'vnc-guacamole');
  const isPassword = data && data.type === 'password';
  const displayHost = data?.useBastionWallix
    ? (data?.bastionHost || data?.host || '')
    : (data?.host || data?.hostname || data?.server || '');

  // Handler for connecting (Movido antes de los retornos condicionales)
  const handleConnect = useCallback((e) => {
    e.stopPropagation();
    if (!selectedNode || !selectedNode.data) return;

    if (isSSH && onOpenSSHConnection) {
      onOpenSSHConnection(selectedNode);
    } else if (isVNC && onOpenVncConnection) {
      onOpenVncConnection(selectedNode);
    } else if (isRDP) {
      // Dispatch event for RDP as Sidebar does
      const newTab = {
        key: selectedNode.key,
        title: selectedNode.label || selectedNode.data.host || 'RDP Session',
        type: 'rdp',
        data: selectedNode.data,
        id: selectedNode.key // Ensure ID is passed
      };
      window.dispatchEvent(new CustomEvent('create-rdp-tab', {
        detail: { tab: newTab }
      }));
    }
  }, [selectedNode, isSSH, isVNC, isRDP, onOpenSSHConnection, onOpenVncConnection]);

  // AHORA SÍ PODEMOS HACER RETORNOS CONDICIONALES
  if (!selectedNode) {
    return null;
  }

  // Si el nodo no tiene data, podría ser una carpeta
  if (!selectedNode.data && !selectedNode.droppable) {
    return null;
  }

  const frameControls = {
    onMinimize: (e) => { e?.stopPropagation(); setCollapsed(true); },
    onMaximize: (e) => { e?.stopPropagation(); setCollapsed(false); },
    onClose: (e) => { e?.stopPropagation(); if (onClose) onClose(); else setCollapsed(true); }
  };

  const closeBtn = (
    <Button
      icon="pi pi-times"
      className="p-button-text p-button-sm panel-toggle-button"
      onClick={(e) => { e.stopPropagation(); onClose?.(); }}
      tooltip={t('connectionDetails.close')}
      tooltipOptions={{ showDelay: 500, position: 'bottom' }}
    />
  );

  const chevronBtn = (
    <Button
      icon={collapsed ? "pi pi-chevron-up" : "pi pi-chevron-down"}
      className="p-button-text p-button-sm panel-toggle-button"
      onClick={(e) => { e.stopPropagation(); setCollapsed(!collapsed); }}
    />
  );

  // Si es una carpeta, mostrar información básica
  if (isFolder) {
    return (
      <DetailsPanelWrapper
        collapsed={collapsed}
        isResizing={isResizing}
        panelHeight={panelHeight}
        panelRef={panelRef}
        onResizeStart={handleResizeStart}
        label={label}
        iconNode={<i className="pi pi-folder" style={{ fontSize: '14px', color: selectedNode.color || 'var(--ui-folder-color, #ffa726)' }}></i>}
        closeBtn={closeBtn}
        rightButtons={chevronBtn}
        {...frameControls}
      >
        <div className="details-section">
          <div className="section-title">{t('connectionDetails.display')}</div>
          <div className="detail-row">
            <div className="detail-label">{t('connectionDetails.name')}</div>
            <div className="detail-value">{label}</div>
          </div>
          <div className="detail-row">
            <div className="detail-label">{t('connectionDetails.icon')}</div>
            <div className="detail-value">
              {selectedNode.icon ?
                <span style={{ fontSize: '16px' }}>{selectedNode.icon.emoji}</span> :
                t('connectionDetails.folder')
              }
            </div>
          </div>
          {selectedNode.color && (
            <div className="detail-row">
              <div className="detail-label">{t('connectionDetails.color')}</div>
              <div className="detail-value">
                <span
                  className="color-indicator"
                  style={{ backgroundColor: selectedNode.color }}
                ></span>
                {selectedNode.color}
              </div>
            </div>
          )}
        </div>
      </DetailsPanelWrapper>
    );
  }

  // Si es un password, mostrar información del password manager
  if (isPassword) {
    return (
      <DetailsPanelWrapper
        collapsed={collapsed}
        isResizing={isResizing}
        panelHeight={panelHeight}
        panelRef={panelRef}
        onResizeStart={handleResizeStart}
        label={label}
        iconNode={<i className="pi pi-key" style={{ fontSize: '14px', color: '#ffc107' }}></i>}
        closeBtn={closeBtn}
        rightButtons={chevronBtn}
        {...frameControls}
      >
        <div className="details-section">
          <div className="section-title">{t('connectionDetails.display')}</div>
          <div className="detail-row">
            <div className="detail-label">{t('connectionDetails.name')}</div>
            <div className="detail-value">{label}</div>
          </div>
          {data?.username && (
            <div className="detail-row">
              <div className="detail-label">{t('connectionDetails.username')}</div>
              <div className="detail-value">{data.username}</div>
            </div>
          )}
          {data?.url && (
            <div className="detail-row">
              <div className="detail-label">{t('connectionDetails.url')}</div>
              <div className="detail-value">{data.url}</div>
            </div>
          )}
          {data?.notes && (
            <div className="detail-row">
              <div className="detail-label">{t('connectionDetails.notes')}</div>
              <div className="detail-value notes-value">{data.notes}</div>
            </div>
          )}
        </div>
      </DetailsPanelWrapper>
    );
  }

  // Helper for node icon
  const getNodeIcon = () => {
    const themeIcons = (iconThemes[iconTheme] || iconThemes['nord'])?.icons || iconThemes['nord'].icons;
    const iconSize = getUiFontSizePx(14);

    if (selectedNode.icon && selectedNode.icon.emoji) {
      return <span style={{ fontSize: `${iconSize}px`, lineHeight: '1' }}>{selectedNode.icon.emoji}</span>;
    }

    if (data?.customIcon && data.customIcon !== 'default' && SSHIconPresets && SSHIconPresets[data.customIcon.toUpperCase()]) {
      const preset = SSHIconPresets[data.customIcon.toUpperCase()];
      return <SSHIconRenderer preset={preset} pixelSize={iconSize} />;
    }

    if (isFolder && selectedNode.folderIcon && selectedNode.folderIcon !== 'general' && FolderIconPresets && FolderIconPresets[selectedNode.folderIcon.toUpperCase()]) {
      const preset = FolderIconPresets[selectedNode.folderIcon.toUpperCase()];
      return <FolderIconRenderer preset={preset} pixelSize={iconSize} />;
    }

    if (isSSH) {
      const sshIcon = themeIcons.ssh;
      if (sshIcon) {
        return React.cloneElement(sshIcon, { width: iconSize, height: iconSize, style: { width: `${iconSize}px`, height: `${iconSize}px` } });
      }
      return <i className="pi pi-desktop" style={{ fontSize: `${iconSize}px`, color: '#4caf50' }}></i>;
    } else if (isRDP) {
      const rdpIcon = themeIcons.rdp;
      if (rdpIcon) {
        return React.cloneElement(rdpIcon, { width: iconSize, height: iconSize, style: { width: `${iconSize}px`, height: `${iconSize}px` } });
      }
      return <i className="pi pi-window-maximize" style={{ fontSize: `${iconSize}px`, color: '#2196f3' }}></i>;
    } else if (isVNC) {
      const vncIcon = themeIcons.vnc || themeIcons.rdp;
      if (vncIcon) {
        return React.cloneElement(vncIcon, { width: iconSize, height: iconSize, style: { width: `${iconSize}px`, height: `${iconSize}px` } });
      }
      return <i className="pi pi-eye" style={{ fontSize: `${iconSize}px`, color: '#ff9800' }}></i>;
    } else if (isFolder) {
      const folderIcon = themeIcons.folder;
      const folderColor = selectedNode.color || 'var(--ui-folder-color, #ffa726)';
      if (folderIcon) {
        return React.cloneElement(folderIcon, {
          width: iconSize,
          height: iconSize,
          style: { width: `${iconSize}px`, height: `${iconSize}px`, color: folderColor, fill: folderColor, '--icon-color': folderColor }
        });
      }
      return <i className="pi pi-folder" style={{ fontSize: `${iconSize}px`, color: folderColor }}></i>;
    } else if (isPassword) {
      return <i className="pi pi-key" style={{ fontSize: `${iconSize}px`, color: '#ffc107' }}></i>;
    }

    return <i className={`pi ${selectedNode.icon && typeof selectedNode.icon === 'string' ? selectedNode.icon : 'pi-file'}`} style={{ fontSize: `${iconSize}px` }}></i>;
  };

  // Para conexiones SSH, RDP, VNC
  return (
    <DetailsPanelWrapper
      collapsed={collapsed}
      isResizing={isResizing}
      panelHeight={panelHeight}
      panelRef={panelRef}
      onResizeStart={handleResizeStart}
      label={label}
      iconNode={getNodeIcon()}
      closeBtn={closeBtn}
      {...frameControls}
      rightButtons={
        <>
          <Button
            icon="pi pi-play"
            className="p-button-text p-button-sm panel-toggle-button"
            onClick={handleConnect}
            tooltip={t('connectionDetails.connect')}
            tooltipOptions={{ showDelay: 500, position: 'bottom' }}
            style={{ color: 'var(--ui-primary-color, #4caf50)', opacity: 0.8 }}
          />
          {chevronBtn}
        </>
      }
    >
          {/* Sección Display */}
          <div className="details-section">
            <div className="section-title">{t('connectionDetails.display')}</div>
            <EditableField
              label={t('connectionDetails.name')}
              value={label}
              onEdit={() => startEdit('display', 'name', label)}
              isEditing={editingField?.section === 'display' && editingField?.field === 'name'}
              editValue={editValue}
              onValueChange={setEditValue}
              onSave={saveEdit}
              onKeyDown={handleKeyDown}
            />
            <EditableField
              label={t('connectionDetails.description')}
              value={data?.description || ''}
              onEdit={() => startEdit('display', 'description', data?.description || '')}
              isEditing={editingField?.section === 'display' && editingField?.field === 'description'}
              editValue={editValue}
              onValueChange={setEditValue}
              onSave={saveEdit}
              onKeyDown={handleKeyDown}
            />
          </div>

          {/* Sección Connection */}
          <div className="details-section">
            <div className="section-title">{t('connectionDetails.connection')}</div>
            <EditableField
              label={t('connectionDetails.hostname')}
              value={displayHost}
              onEdit={() => startEdit('connection', 'hostname', displayHost)}
              isEditing={editingField?.section === 'connection' && editingField?.field === 'hostname'}
              editValue={editValue}
              onValueChange={setEditValue}
              onSave={saveEdit}
              onKeyDown={handleKeyDown}
              onCopy={copyToClipboard}
              copyValue={displayHost}
            />
            <EditableField
              label={t('connectionDetails.username')}
              value={data?.user || data?.username || ''}
              onEdit={() => startEdit('connection', 'username', data?.user || data?.username || '')}
              isEditing={editingField?.section === 'connection' && editingField?.field === 'username'}
              editValue={editValue}
              onValueChange={setEditValue}
              onSave={saveEdit}
              onKeyDown={handleKeyDown}
              onCopy={copyToClipboard}
              copyValue={data?.user || data?.username || ''}
            />
            <EditableField
              label={t('connectionDetails.password')}
              value={data?.password ? '••••••••' : ''}
              onEdit={() => startEdit('connection', 'password', data?.password || '')}
              isEditing={editingField?.section === 'connection' && editingField?.field === 'password'}
              editValue={editValue}
              onValueChange={setEditValue}
              onSave={saveEdit}
              onKeyDown={handleKeyDown}
              isPassword={true}
              onCopy={copyToClipboard}
              copyValue={data?.password || ''}
            />
            {isRDP && (
              <EditableField
                label={t('connectionDetails.domain')}
                value={data?.domain || ''}
                onEdit={() => startEdit('connection', 'domain', data?.domain || '')}
                isEditing={editingField?.section === 'connection' && editingField?.field === 'domain'}
                editValue={editValue}
                onValueChange={setEditValue}
                onSave={saveEdit}
                onKeyDown={handleKeyDown}
              />
            )}
          </div>

          {/* Sección Protocol */}
          <div className="details-section">
            <div className="section-title">{t('connectionDetails.protocol')}</div>
            <div className="detail-row">
              <div className="detail-label">{t('connectionDetails.protocol')}</div>
              <div className="detail-value">
                {isSSH ? 'SSH' : isRDP ? 'RDP' : isVNC ? 'VNC' : t('connectionDetails.unknown')}
              </div>
            </div>
            <EditableField
              label={t('connectionDetails.port')}
              value={String(data?.port || (isSSH ? '22' : isRDP ? '3389' : '5900'))}
              onEdit={() => startEdit('protocol', 'port', String(data?.port || (isSSH ? '22' : isRDP ? '3389' : '5900')))}
              isEditing={editingField?.section === 'protocol' && editingField?.field === 'port'}
              editValue={editValue}
              onValueChange={setEditValue}
              onSave={saveEdit}
              onKeyDown={handleKeyDown}
            />

            {isRDP && (
              <>
                <div className="detail-row">
                  <div className="detail-label">{t('connectionDetails.useConsoleSession')}</div>
                  <div className="detail-value">{data?.useConsoleSession ? t('connectionDetails.yes') : t('connectionDetails.no')}</div>
                </div>
                <div className="detail-row">
                  <div className="detail-label">{t('connectionDetails.serverAuthentication')}</div>
                  <div className="detail-value">
                    {data?.serverAuthentication || t('connectionDetails.alwaysConnect')}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Sección RDP - Resolution */}
          {isRDP && (
            <div className="details-section">
              <div className="section-title">{t('connectionDetails.rdpSettings')}</div>
              <div className="detail-row">
                <div className="detail-label">{t('connectionDetails.resolution')}</div>
                <div className="detail-value">{data?.resolution || '1024x768'}</div>
              </div>
              <div className="detail-row">
                <div className="detail-label">{t('connectionDetails.colors')}</div>
                <div className="detail-value">{data?.colors || '32'} {t('connectionDetails.bit')}</div>
              </div>
              <div className="detail-row">
                <div className="detail-label">{t('connectionDetails.redirectKeys')}</div>
                <div className="detail-value">{data?.redirectKeys === 'true' ? t('connectionDetails.yes') : t('connectionDetails.no')}</div>
              </div>
              <div className="detail-row">
                <div className="detail-label">{t('connectionDetails.redirectDrives')}</div>
                <div className="detail-value">{data?.redirectDrives === 'true' ? t('connectionDetails.yes') : t('connectionDetails.no')}</div>
              </div>
            </div>
          )}

          {/* Sección SSH - Bastion Wallix */}
          {isSSH && data?.useBastionWallix && (
            <div className="details-section">
              <div className="section-title">{t('connectionDetails.bastionWallix')}</div>
              <div className="detail-row">
                <div className="detail-label">{t('connectionDetails.useBastion')}</div>
                <div className="detail-value">{t('connectionDetails.yes')}</div>
              </div>
              <div className="detail-row">
                <div className="detail-label">{t('connectionDetails.bastionHost')}</div>
                <div className="detail-value">{data?.bastionHost || ''}</div>
              </div>
              <div className="detail-row">
                <div className="detail-label">{t('connectionDetails.bastionUser')}</div>
                <div className="detail-value">{data?.bastionUser || ''}</div>
              </div>
              <div className="detail-row">
                <div className="detail-label">{t('connectionDetails.targetServer')}</div>
                <div className="detail-value">{data?.targetServer || ''}</div>
              </div>
            </div>
          )}

          {/* Sección SSH - Folders */}
          {isSSH && (
            <div className="details-section">
              <div className="section-title">{t('connectionDetails.folders')}</div>
              <EditableField
                label={t('connectionDetails.remoteFolder')}
                value={data?.remoteFolder || ''}
                onEdit={() => startEdit('folders', 'remote', data?.remoteFolder || '')}
                isEditing={editingField?.section === 'folders' && editingField?.field === 'remote'}
                editValue={editValue}
                onValueChange={setEditValue}
                onSave={saveEdit}
                onKeyDown={handleKeyDown}
              />
              <EditableField
                label={t('connectionDetails.targetFolder')}
                value={data?.targetFolder || ''}
                onEdit={() => startEdit('folders', 'target', data?.targetFolder || '')}
                isEditing={editingField?.section === 'folders' && editingField?.field === 'target'}
                editValue={editValue}
                onValueChange={setEditValue}
                onSave={saveEdit}
                onKeyDown={handleKeyDown}
              />
            </div>
          )}

          {/* Sección VNC */}
          {isVNC && (
            <div className="details-section">
              <div className="section-title">{t('connectionDetails.vncSettings')}</div>
              <div className="detail-row">
                <div className="detail-label">{t('connectionDetails.colorDepth')}</div>
                <div className="detail-value">{data?.vncColorDepth || t('connectionDetails.default')}</div>
              </div>
              <div className="detail-row">
                <div className="detail-label">{t('connectionDetails.compression')}</div>
                <div className="detail-value">{data?.vncCompression || t('connectionDetails.default')}</div>
              </div>
            </div>
          )}
    </DetailsPanelWrapper>
  );
};

export default ConnectionDetailsPanel;

