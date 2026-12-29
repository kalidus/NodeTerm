import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collectSearchHits,
  connectionHost,
  connectionUser,
  isConnectionFolder,
  protocolLabel,
} from '../connections/connectionsBrowse';
import { useTranslation } from '../../i18n/hooks/useTranslation';

const MAX_RESULTS = 40;

/**
 * Popover compacto de búsqueda rápida de conexiones en el sidebar.
 * Solo localiza; no abre la sesión.
 */
const SidebarQuickSearch = ({
  open,
  onClose,
  nodes,
  onSelect,
  anchorRef,
  placeholder,
  emptyLabel,
  hintLabel,
}) => {
  const { t } = useTranslation('palette');
  const resolvedPlaceholder = placeholder ?? t('search.quickPlaceholder');
  const resolvedEmptyLabel = emptyLabel ?? t('search.quickEmpty');
  const resolvedHintLabel = hintLabel ?? t('search.quickHint');
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);
  const panelRef = useRef(null);
  const listRef = useRef(null);

  const results = useMemo(() => {
    const hits = collectSearchHits(nodes, query).filter((node) => !isConnectionFolder(node));
    return hits.slice(0, MAX_RESULTS);
  }, [nodes, query]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setActiveIndex(0);
      return undefined;
    }
    const id = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select?.();
    });
    return () => window.cancelAnimationFrame(id);
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (event) => {
      const target = event.target;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef?.current?.contains?.(target)) return;
      onClose?.();
    };

    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose?.();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleEscape, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleEscape, true);
    };
  }, [open, onClose, anchorRef]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const active = listRef.current.querySelector('[data-active="true"]');
    active?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, open, results]);

  const pick = useCallback((node) => {
    if (!node?.key) return;
    onSelect?.(node);
    onClose?.();
  }, [onSelect, onClose]);

  const onKeyDown = useCallback((event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (results.length === 0) return;
      setActiveIndex((prev) => (prev + 1) % results.length);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (results.length === 0) return;
      setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const node = results[activeIndex];
      if (node) pick(node);
    }
  }, [results, activeIndex, pick]);

  if (!open) return null;

  const trimmed = query.trim();

  return (
    <div
      ref={panelRef}
      className="sidebar-quick-search app-surface app-surface-lg"
      role="dialog"
      aria-modal="true"
      aria-label={resolvedPlaceholder}
    >
      <div className="sidebar-quick-search-input-wrap">
        <i className="pi pi-search" aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          className="sidebar-quick-search-input"
          value={query}
          placeholder={resolvedPlaceholder}
          aria-label={resolvedPlaceholder}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
        />
        {trimmed ? (
          <button
            type="button"
            className="sidebar-quick-search-clear"
            onClick={() => setQuery('')}
            title={t('search.quickClear')}
            aria-label={t('search.quickClear')}
          >
            <i className="pi pi-times" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="sidebar-quick-search-results" ref={listRef} role="listbox">
        {!trimmed ? (
          <div className="sidebar-quick-search-empty">{resolvedHintLabel}</div>
        ) : results.length === 0 ? (
          <div className="sidebar-quick-search-empty">{resolvedEmptyLabel}</div>
        ) : (
          results.map((node, index) => {
            const host = connectionHost(node);
            const user = connectionUser(node);
            const meta = [protocolLabel(node), user, host].filter(Boolean).join(' · ');
            const isActive = index === activeIndex;
            return (
              <button
                key={node.key}
                type="button"
                role="option"
                aria-selected={isActive}
                data-active={isActive ? 'true' : 'false'}
                className={`sidebar-quick-search-item${isActive ? ' is-active' : ''}`}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => pick(node)}
              >
                <span className="sidebar-quick-search-item-label">{node.label || node.key}</span>
                {meta ? (
                  <span className="sidebar-quick-search-item-meta">{meta}</span>
                ) : null}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};

export default SidebarQuickSearch;
