import React, { useCallback, useRef, useEffect, useState } from 'react';
import ReactDOM from 'react-dom';
import { useTranslation } from '../i18n/hooks/useTranslation';

/**
 * Formatea una fecha de timestamp a string legible.
 */
function formatDate(ts, t) {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  const diffMs = now - d;
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays === 0) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  if (diffDays === 1) return t ? t('quickNotes.yesterday', 'Ayer') : 'Ayer';
  if (diffDays < 7) return t ? t('quickNotes.daysAgo', 'Hace {count} días', { count: diffDays }) : `Hace ${diffDays} días`;
  return d.toLocaleDateString([], { day: '2-digit', month: 'short' });
}

/**
 * Extrae texto plano de HTML para la vista previa.
 */
function htmlToPlainText(html) {
  if (!html) return '';
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  return (tmp.textContent || tmp.innerText || '').replace(/\s+/g, ' ').trim();
}

/**
 * Panel lateral vertical estilo Joplin para listar las notas rápidas.
 * Se ancla vía position:fixed a la derecha del sidebar de documentos.
 */
const QuickNotesSidePanel = ({
  isOpen,
  anchorRef,
  notes = [],
  onClose,
  onOpenNote,
  onCreateNote,
  onDeleteNote,
  onContextMenuNote,
  explorerFont,
  explorerFontSize = 14,
  title,
  iconClass = 'pi pi-bolt',
  iconColor = '#ffc107',
  selectedNoteKey = null,
}) => {
  const { t } = useTranslation();
  const displayTitle = title || t('quickNotes.title', 'Notas rápidas');
  const [rect, setRect] = useState(null);
  const noteClickTimerRef = useRef(null);

  // Actualizar posición cuando se abre o se redimensiona
  useEffect(() => {
    if (!isOpen || !anchorRef?.current) return;

    const update = () => {
      const r = anchorRef.current?.getBoundingClientRect();
      if (r) setRect(r);
    };

    update();

    const ro = new ResizeObserver(update);
    if (anchorRef.current) ro.observe(anchorRef.current);
    window.addEventListener('resize', update);

    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [isOpen, anchorRef]);

  useEffect(() => {
    return () => {
      if (noteClickTimerRef.current) {
        clearTimeout(noteClickTimerRef.current);
      }
    };
  }, []);

  const handleNoteClick = useCallback((e, node) => {
    e.stopPropagation();
    if (noteClickTimerRef.current) {
      clearTimeout(noteClickTimerRef.current);
    }
    noteClickTimerRef.current = setTimeout(() => {
      noteClickTimerRef.current = null;
      onOpenNote?.(node, 'reuse');
    }, 250);
  }, [onOpenNote]);

  const handleNoteDoubleClick = useCallback((e, node) => {
    e.stopPropagation();
    if (noteClickTimerRef.current) {
      clearTimeout(noteClickTimerRef.current);
      noteClickTimerRef.current = null;
    }
    onOpenNote?.(node, 'new');
  }, [onOpenNote]);

  const handleDeleteClick = useCallback((e, node) => {
    e.stopPropagation();
    onDeleteNote?.(node);
  }, [onDeleteNote]);

  const panelStyle = rect
    ? {
        position: 'fixed',
        left: rect.right,
        top: rect.top,
        height: rect.height,
        width: 220,
        fontFamily: explorerFont || 'inherit',
        fontSize: `${explorerFontSize}px`,
      }
    : {
        position: 'fixed',
        left: -9999,
        top: 0,
        height: '100vh',
        width: 220,
        fontFamily: explorerFont || 'inherit',
        fontSize: `${explorerFontSize}px`,
      };

  const handlePanelContextMenu = useCallback((e) => {
    if (typeof onContextMenuNote === 'function') {
      onContextMenuNote(e, null);
    }
  }, [onContextMenuNote]);

  const panel = (
    <div
      className={`quick-notes-side-panel${isOpen && rect ? ' open' : ''}`}
      style={panelStyle}
      onContextMenu={handlePanelContextMenu}
    >
      {/* Header */}
      <div className="qnp-header">
        <div className="qnp-header-title">
          <i className={iconClass} style={{ color: iconColor, fontSize: '0.95rem' }} />
          <span>{displayTitle}</span>
        </div>
        <div className="qnp-header-actions">
          <button
            className="qnp-icon-btn"
            onClick={(e) => { e.stopPropagation(); onCreateNote?.(); }}
            title={t('quickNotes.newNote', 'Nueva nota rápida')}
          >
            <i className="pi pi-plus" />
          </button>
          <button
            className="qnp-icon-btn qnp-close-btn"
            onClick={(e) => { e.stopPropagation(); onClose?.(); }}
            title={t('quickNotes.closePanel', 'Cerrar panel')}
          >
            <i className="pi pi-times" />
          </button>
        </div>
      </div>

      {/* List */}
      <div className="qnp-list">
        {notes.length === 0 ? (
          <div className="qnp-empty-state">
            <i className="pi pi-bolt" style={{ fontSize: '2rem', opacity: 0.3 }} />
            <p>{t('quickNotes.noNotes', 'Sin notas rápidas')}</p>
            <button
              className="qnp-create-first-btn"
              onClick={(e) => { e.stopPropagation(); onCreateNote?.(); }}
            >
              <i className="pi pi-plus" /> {t('quickNotes.createNote', 'Crear nota')}
            </button>
          </div>
        ) : (
          notes.map((note) => {
            const preview = htmlToPlainText(note.data?.content);
            const updatedAt = note.data?.updatedAt || note.data?.createdAt;
            const isSelected = selectedNoteKey === note.key;
            return (
              <div
                key={note.key}
                className={`qnp-note-item${isSelected ? ' selected' : ''}`}
                onClick={(e) => handleNoteClick(e, note)}
                onDoubleClick={(e) => handleNoteDoubleClick(e, note)}
                onContextMenu={(e) => {
                  e.stopPropagation();
                  onContextMenuNote?.(e, note);
                }}
                title={note.label}
              >
                <div className="qnp-note-header">
                  <span className="qnp-note-title">{note.label}</span>
                  <button
                    className="qnp-delete-btn"
                    onClick={(e) => handleDeleteClick(e, note)}
                    title={t('details.deleteNote')}
                  >
                    <i className="pi pi-trash" />
                  </button>
                </div>
                {updatedAt && (
                  <span className="qnp-note-date">{formatDate(updatedAt, t)}</span>
                )}
                {Array.isArray(note.data?.tags) && note.data.tags.length > 0 && (
                  <div className="qnp-note-tags">
                    {note.data.tags.slice(0, 3).map((tag) => (
                      <span key={tag} className="qnp-note-tag">#{tag}</span>
                    ))}
                  </div>
                )}
                {preview && (
                  <p className="qnp-note-preview">{preview}</p>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  // Renderizar vía portal para escapar de cualquier overflow:hidden padre
  return ReactDOM.createPortal(panel, document.body);
};

export default QuickNotesSidePanel;
