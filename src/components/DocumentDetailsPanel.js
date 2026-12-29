import React, { useState, useRef, useCallback, useEffect } from 'react';
import { Button } from 'primereact/button';
import DOMPurify from 'dompurify';
import { useTranslation } from '../i18n/hooks/useTranslation';
import TerminalFrame from './TerminalFrame';
import { isFavorite, toggleFavorite } from '../utils/connectionStore';
import { requestOpenHomeNotePanel } from '../utils/homeNotePanelBus';

const DocumentDetailsPanel = ({
  selectedNode,
  uiTheme = 'Light',
  onOpenDocument = null,
  collapsed: controlledCollapsed,
  onCollapseChange,
  onClose
}) => {
  const { t } = useTranslation('common');
  const { t: tNotes } = useTranslation('notes');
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
    const saved = localStorage.getItem('documentDetailsPanelHeight');
    return saved ? parseInt(saved, 10) : 200;
  });
  const [isResizing, setIsResizing] = useState(false);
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
    const delta = resizeStartY.current - e.clientY; // Arrastramos hacia arriba
    const newHeight = Math.max(150, Math.min(500, resizeStartHeight.current + delta));
    setPanelHeight(newHeight);
  }, [isResizing]);

  const handleResizeEnd = useCallback(() => {
    if (isResizing) {
      setIsResizing(false);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      localStorage.setItem('documentDetailsPanelHeight', panelHeight.toString());
    }
  }, [isResizing, panelHeight]);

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

  const data = selectedNode?.data;
  const label = selectedNode?.label;
  const isFolder = selectedNode?.droppable || selectedNode?.type === 'document-folder' || selectedNode?.type === 'quick-notes-group';

  const handleOpenClick = useCallback((e) => {
    e.stopPropagation();
    if (selectedNode && onOpenDocument) {
      onOpenDocument(selectedNode);
    }
  }, [selectedNode, onOpenDocument]);

  const [favStatus, setFavStatus] = useState(false);
  const noteConnection = selectedNode ? {
    id: selectedNode.key,
    type: selectedNode.data?.type || 'document',
    name: selectedNode.label,
    ...selectedNode.data
  } : null;

  useEffect(() => {
    if (noteConnection) {
      setFavStatus(isFavorite(noteConnection));
    }
  }, [selectedNode]);

  useEffect(() => {
    const handleFavsUpdate = () => {
      if (noteConnection) {
        setFavStatus(isFavorite(noteConnection));
      }
    };
    window.addEventListener('connections-updated', handleFavsUpdate);
    return () => {
      window.removeEventListener('connections-updated', handleFavsUpdate);
    };
  }, [selectedNode]);

  const handleToggleFav = (e) => {
    e.stopPropagation();
    if (noteConnection) {
      toggleFavorite(noteConnection);
      setFavStatus(isFavorite(noteConnection));
    }
  };

  const handleAddToHome = (e) => {
    e.stopPropagation();
    if (!selectedNode) return;
    requestOpenHomeNotePanel({
      key: selectedNode.key,
      label: selectedNode.label,
      data: selectedNode.data
    });
  };

  // Si no hay nodo seleccionado o es una carpeta, no mostramos el panel
  if (!selectedNode || isFolder) {
    return null;
  }

  const Wrapper = ({ children, iconNode, closeBtn, rightButtons }) => (
    <div
      className={`connection-details-panel document-details-panel ${collapsed ? 'collapsed' : ''} ${isResizing ? 'resizing' : ''}`}
      style={!collapsed ? { height: `${panelHeight}px`, maxHeight: `${panelHeight}px` } : {}}
      ref={panelRef}
    >
      {!collapsed && (
        <div
          className="panel-resizer"
          onMouseDown={handleResizeStart}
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
        onMinimize={(e) => { e?.stopPropagation(); setCollapsed(true); }}
        onMaximize={(e) => { e?.stopPropagation(); setCollapsed(false); }}
        onClose={(e) => { e?.stopPropagation(); setCollapsed(true); }}
      >
        {!collapsed && (
          <div className="details-content">
            {children}
          </div>
        )}
      </TerminalFrame>
    </div>
  );

  const chevronBtn = (
    <Button
      icon={collapsed ? "pi pi-chevron-up" : "pi pi-chevron-down"}
      className="p-button-text p-button-sm panel-toggle-button"
      onClick={(e) => { e.stopPropagation(); setCollapsed(!collapsed); }}
    />
  );

  // Vista previa HTML o texto
  const sanitizeContent = (content) => {
    if (!content || typeof content !== 'string') return content || '';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="350" height="80" viewBox="0 0 350 80" style="background:#1e1e2f; border:1px dashed #4f46e5; border-radius:8px; font-family:system-ui,-apple-system,sans-serif;"><rect width="100%" height="100%" fill="none"/><text x="50%" y="40%" dominant-baseline="middle" text-anchor="middle" fill="#9ca3af" font-size="12" font-weight="600">📌 Recurso de Evernote</text><text x="50%" y="65%" dominant-baseline="middle" text-anchor="middle" fill="#6b7280" font-size="10">Imagen privada no disponible sin sesion</text></svg>`;
    const evernotePlaceholder = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    const replaced = content.replace(/en-cache:\/\/[^\s"'>\)]*/gi, evernotePlaceholder);
    return DOMPurify.sanitize(replaced, {
      USE_PROFILES: { html: true },
      ADD_ATTR: ['target']
    });
  };

  const sanitizedContent = sanitizeContent(data?.content || '');
  const hasPreview = !!(sanitizedContent && sanitizedContent.trim() !== '<p></p>' && sanitizedContent.trim() !== '');

  const closeBtn = (
    <Button
      icon="pi pi-times"
      className="p-button-text p-button-sm panel-toggle-button"
      onClick={(e) => { e.stopPropagation(); if (onClose) onClose(); else setCollapsed(true); }}
      tooltip={tNotes('details.close')}
      tooltipOptions={{ showDelay: 500, position: 'bottom' }}
    />
  );

  return (
    <Wrapper
      iconNode={<i className="pi pi-file" style={{ fontSize: '14px', color: '#64b5f6' }}></i>}
      closeBtn={closeBtn}
      rightButtons={
        <>
          <Button
            icon={favStatus ? 'pi pi-star-fill' : 'pi pi-star'}
            className="p-button-text p-button-sm panel-toggle-button"
            onClick={handleToggleFav}
            style={{ color: favStatus ? '#ffd700' : undefined }}
            tooltip={favStatus ? tNotes('menu.removeFavorite') : tNotes('menu.addFavorite')}
          />
          <Button
            icon="pi pi-home"
            className="p-button-text p-button-sm panel-toggle-button"
            onClick={handleAddToHome}
            tooltip={tNotes('menu.addToHome')}
            tooltipOptions={{ showDelay: 500, position: 'bottom' }}
          />
          <Button
            icon="pi pi-external-link"
            className="p-button-text p-button-sm panel-toggle-button"
            onClick={handleOpenClick}
            tooltip={tNotes('menu.openNote')}
            tooltipOptions={{ showDelay: 500, position: 'bottom' }}
            style={{ color: 'var(--ui-primary-color, #4caf50)', opacity: 0.8 }}
          />
          {chevronBtn}
        </>
      }
    >
      <div className="note-preview-container">
        {hasPreview ? (
          <div 
            className="note-preview-content" 
            dangerouslySetInnerHTML={{ __html: sanitizedContent }}
          />
        ) : (
          <div className="note-preview-empty">
            {tNotes('details.empty')}
          </div>
        )}
      </div>
    </Wrapper>
  );
};

export default DocumentDetailsPanel;
