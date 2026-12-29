import React, { Suspense, useEffect, useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import { isFavorite, toggleFavorite } from '../../utils/connectionStore';
import { LazyTiptapDocumentEditor } from '../tabLoaders';
import { useTranslation } from '../../i18n/hooks/useTranslation';
import '../../styles/components/vault-cyber-terminal.css';
import '../../styles/components/notes-cyber-panel.css';

function sanitizeContent(content, unavailableLabel) {
  if (!content || typeof content !== 'string') return '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="350" height="80" viewBox="0 0 350 80"><rect width="100%" height="100%" fill="#1e1e2f"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#9ca3af" font-size="12">${unavailableLabel}</text></svg>`;
  const placeholder = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  const replaced = content.replace(/en-cache:\/\/[^\s"'>\)]*/gi, placeholder);
  return DOMPurify.sanitize(replaced, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ['target']
  });
}

function noteConnection(node) {
  if (!node) return null;
  return {
    id: node.key,
    type: node.data?.type || 'document',
    name: node.label,
    ...node.data
  };
}

function toDocumentData(node) {
  if (!node) return null;
  const data = node.data || {};
  return {
    key: node.key,
    label: node.label,
    icon: data.icon || '📝',
    content: data.content || '',
    markdownSource: data.markdownSource || '',
    tags: Array.isArray(data.tags) ? data.tags : [],
    type: data.type || 'document',
    createdAt: data.createdAt,
    updatedAt: data.updatedAt
  };
}

export default function NotesCyberPanel({
  node,
  onOpenInTab
}) {
  const { t } = useTranslation('home');
  const data = node?.data || {};
  const type = String(data.type || 'document').toLowerCase();
  const typeLabel = type === 'quick-note' ? t('notesCyber.typeQuick') : (type === 'document' ? t('notesCyber.typeNote') : type);
  const [favStatus, setFavStatus] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editorDocumentData, setEditorDocumentData] = useState(null);

  const connection = useMemo(() => noteConnection(node), [node]);

  useEffect(() => {
    setEditing(false);
    setEditorDocumentData(null);
  }, [node?.key]);

  const startEditing = () => {
    setEditorDocumentData(toDocumentData(node));
    setEditing(true);
  };

  const stopEditing = () => {
    setEditing(false);
    setEditorDocumentData(null);
  };

  useEffect(() => {
    if (connection) setFavStatus(isFavorite(connection));
  }, [connection]);

  useEffect(() => {
    const onFavs = () => {
      if (connection) setFavStatus(isFavorite(connection));
    };
    window.addEventListener('connections-updated', onFavs);
    return () => window.removeEventListener('connections-updated', onFavs);
  }, [connection]);

  const sanitized = useMemo(() => sanitizeContent(data.content || '', t('notesCyber.unavailable')), [data.content, t]);
  const hasPreview = !!(sanitized && sanitized.trim() !== '<p></p>' && sanitized.trim() !== '');

  const tags = Array.isArray(data.tags) ? data.tags.filter(Boolean) : [];
  const updated = data.updatedAt || data.modifiedAt || node?.updatedAt || '';

  const handleFav = () => {
    if (!connection) return;
    toggleFavorite(connection);
    setFavStatus(isFavorite(connection));
  };

  if (!node) return null;

  return (
    <div className={`vault-cyber notes-cyber${editing ? ' is-editing' : ''}`} role="region" aria-label={t('notesCyber.detail')}>
      <div className="vault-cyber-vignette" aria-hidden="true" />
      <div className="vault-cyber-scanlines" aria-hidden="true" />
      <div className="vault-cyber-beam" aria-hidden="true" />

      {!editing && (
        <>
          <header className="vault-cyber-header">
            <div className="vault-cyber-title">{node.label || t('notesCyber.fallback')}</div>
            <div className="vault-cyber-count">{typeLabel}</div>
          </header>

          <div className="vault-cyber-fields" style={{ flex: '0 0 auto' }}>
            <div className="vault-cyber-field">
              <span className="vault-cyber-field-label">{t('notesCyber.type')}</span>
              <span className="vault-cyber-meta">{typeLabel}</span>
            </div>
            {tags.length > 0 && (
              <div className="vault-cyber-field">
                <span className="vault-cyber-field-label">{t('notesCyber.tags')}</span>
                <span className="vault-cyber-meta">{tags.map((t) => `#${t}`).join(' ')}</span>
              </div>
            )}
            {updated ? (
              <div className="vault-cyber-field">
                <span className="vault-cyber-field-label">{t('notesCyber.update')}</span>
                <span className="vault-cyber-meta">
                  {typeof updated === 'number' || /^\d+$/.test(String(updated))
                    ? new Date(Number(updated)).toLocaleString()
                    : String(updated)}
                </span>
              </div>
            ) : null}
          </div>
        </>
      )}

      {editing && editorDocumentData ? (
        <div className="notes-cyber-editor">
          <Suspense fallback={<div className="notes-cyber-editor-loading">{t('notesCyber.loadingEditor')}</div>}>
            <LazyTiptapDocumentEditor
              key={node.key}
              documentKey={node.key}
              documentData={editorDocumentData}
            />
          </Suspense>
        </div>
      ) : hasPreview ? (
        <div
          className="notes-cyber-preview"
          dangerouslySetInnerHTML={{ __html: sanitized }}
        />
      ) : (
        <div className="notes-cyber-preview is-empty">{t('notesCyber.empty')}</div>
      )}

      <div className="notes-cyber-actions">
        {editing ? (
          <>
            <button
              type="button"
              className="notes-cyber-btn is-open"
              onClick={stopEditing}
            >
              {t('notesCyber.view')}
            </button>
            <button
              type="button"
              className="notes-cyber-btn"
              onClick={() => onOpenInTab?.(node)}
            >
              {t('notesCyber.tab')}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="notes-cyber-btn is-open"
            onClick={startEditing}
          >
            {t('notesCyber.open')}
          </button>
        )}
        <button
          type="button"
          className={`notes-cyber-btn is-fav${favStatus ? ' is-on' : ''}`}
          onClick={handleFav}
        >
          {favStatus ? t('notesCyber.favorite') : t('notesCyber.fav')}
        </button>
      </div>

      <footer className="vault-cyber-footer">
        <span>
          {editing
            ? t('notesCyber.footerEditing')
            : t('notesCyber.footerPreview')}
        </span>
        <span className="vault-cyber-status" aria-live="polite" />
      </footer>
    </div>
  );
}
