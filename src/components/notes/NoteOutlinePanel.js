import React from 'react';
import { useTranslation } from '../../i18n/hooks/useTranslation';

/**
 * Outline / TOC de headings H1–H3 de la nota activa.
 */
const NoteOutlinePanel = ({
  open,
  headings = [],
  onClose,
  onNavigate
}) => {
  const { t } = useTranslation('notes');
  if (!open) return null;

  return (
    <aside className="note-outline-panel">
      <div className="note-outline-header">
        <span>
          <i className="pi pi-list" style={{ marginRight: 6 }} />
          {t('outline.title')}
        </span>
        <button type="button" className="note-outline-close" onClick={onClose} title={t('outline.close')}>
          <i className="pi pi-times" />
        </button>
      </div>
      <div className="note-outline-list">
        {headings.length === 0 ? (
          <div className="note-outline-empty">{t('outline.empty')}</div>
        ) : (
          headings.map((h) => (
            <button
              key={`${h.pos}-${h.level}-${h.text}`}
              type="button"
              className={`note-outline-item level-${h.level}`}
              onClick={() => onNavigate?.(h)}
              title={h.text}
            >
              {h.text || t('outline.noText')}
            </button>
          ))
        )}
      </div>
    </aside>
  );
};

export default NoteOutlinePanel;
