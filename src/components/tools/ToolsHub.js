import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { TOOL_CATEGORIES, getLocalizedToolCategories } from '../network-tools/toolRegistry';
import Icon from '../ui/Icon';
import { useTranslation } from '../../i18n/hooks/useTranslation';
import '../../styles/components/tools-hub.css';

const NetworkToolsDialog = React.lazy(() => import('../NetworkToolsDialog'));

const RECENT_STORAGE_KEY = 'nodeterm_tools_recent';
const RECENT_MAX = 4;
const TOOL_IDS = new Set(TOOL_CATEGORIES.flatMap((cat) => cat.tools.map((tool) => tool.id)));

const normalize = (value) => (value || '')
  .toString()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase();

const readRecent = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_STORAGE_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((id) => TOOL_IDS.has(id)).slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
};

const initialToolId = (tabToolId) => {
  if (tabToolId && TOOL_IDS.has(tabToolId)) return tabToolId;
  const recent = readRecent()[0];
  return recent || 'ping';
};

const ToolsHub = ({ tab, isActiveTab = true }) => {
  const { t, locale } = useTranslation('tools');
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState(readRecent);
  const [selectedId, setSelectedId] = useState(() => initialToolId(tab?.toolId));
  const [activeCategory, setActiveCategory] = useState(
    () => TOOL_CATEGORIES.find((cat) => cat.tools.some((tool) => tool.id === initialToolId(tab?.toolId)))?.id || 'connectivity'
  );

  const categories = useMemo(() => getLocalizedToolCategories(), [locale]);
  const allTools = useMemo(() => categories.flatMap((cat) =>
    cat.tools.map((tool) => ({
      ...tool,
      categoryId: cat.id,
      categoryLabel: cat.label,
      categoryColor: cat.color
    }))
  ), [categories]);
  const toolsById = useMemo(
    () => allTools.reduce((acc, tool) => ({ ...acc, [tool.id]: tool }), {}),
    [allTools]
  );

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('tools-hub:visibility', { detail: { active: !!isActiveTab } }));
    return () => {
      window.dispatchEvent(new CustomEvent('tools-hub:visibility', { detail: { active: false } }));
    };
  }, [isActiveTab]);

  useEffect(() => {
    const next = tab?.toolId;
    if (!next || !TOOL_IDS.has(next) || next === selectedId) return;
    setSelectedId(next);
    setActiveCategory(toolsById[next]?.categoryId || 'connectivity');
  }, [tab?.toolId, selectedId, toolsById]);

  const remember = useCallback((toolId) => {
    setRecent((prev) => {
      const next = [toolId, ...prev.filter((id) => id !== toolId)].slice(0, RECENT_MAX);
      try { localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next)); } catch { /* noop */ }
      return next;
    });
  }, []);

  const selectTool = useCallback((tool) => {
    remember(tool.id);
    setSelectedId(tool.id);
    setActiveCategory(tool.categoryId);
    window.dispatchEvent(new CustomEvent('tools-hub:select', { detail: { toolId: tool.id } }));
  }, [remember]);

  const q = normalize(query.trim());
  const isSearching = q.length > 0;

  const filteredCategories = useMemo(() => {
    if (!isSearching) return categories;
    return categories
      .map((cat) => ({
        ...cat,
        tools: cat.tools.filter((tool) =>
          normalize(`${tool.label} ${tool.description} ${cat.label} ${tool.id}`).includes(q)
        )
      }))
      .filter((cat) => cat.tools.length > 0);
  }, [categories, isSearching, q]);

  const selected = toolsById[selectedId] || null;

  const openInTab = () => {
    if (!selected) return;
    window.dispatchEvent(new CustomEvent('open-network-tool', {
      detail: { toolId: selected.id, toolLabel: selected.label, mode: 'new' }
    }));
  };

  const renderTool = (tool, category) => {
    const full = { ...tool, categoryId: category.id, categoryLabel: category.label, categoryColor: category.color };
    const active = full.id === selectedId;
    return (
      <button
        key={full.id}
        type="button"
        className={`tools-hub__tool${active ? ' is-active' : ''}`}
        style={{ '--nt-category-color': category.color }}
        onClick={() => selectTool(full)}
      >
        <span className="tools-hub__tool-icon" aria-hidden="true">
          <Icon name={full.lucideIcon || 'Settings'} size={15} />
        </span>
        <span className="tools-hub__tool-copy">
          <b>{full.label}</b>
          <small>{full.description}</small>
        </span>
      </button>
    );
  };

  return (
    <div className="tools-hub">
      <aside className="tools-hub__index" aria-label={t('hub.index')}>
        <div className="tools-hub__search">
          <Icon name="Search" size={14} className="tools-hub__search-icon" />
          <input
            type="search"
            value={query}
            placeholder={t('hub.search')}
            aria-label={t('hub.search')}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && query) {
                event.stopPropagation();
                setQuery('');
              }
            }}
          />
          {query ? (
            <button type="button" className="tools-hub__search-clear" aria-label={t('hub.clearSearch')} onClick={() => setQuery('')}>
              <Icon name="X" size={14} />
            </button>
          ) : null}
        </div>
        <div className="tools-hub__scroll">
          {!isSearching && recent.length > 0 && (
            <section className="tools-hub__chapter">
              <div className="tools-hub__chapter-btn" aria-hidden="true">
                <span>{t('hub.recent')}</span>
              </div>
              {recent.map((id) => toolsById[id]).filter(Boolean).map((tool) => {
                const category = categories.find((cat) => cat.id === tool.categoryId) || {
                  id: tool.categoryId,
                  color: tool.categoryColor
                };
                return renderTool(tool, category);
              })}
            </section>
          )}
          {filteredCategories.length === 0 ? (
            <div className="tools-hub__empty">{t('hub.empty')}</div>
          ) : filteredCategories.map((cat) => {
            const open = isSearching || cat.id === activeCategory;
            return (
              <section key={cat.id} className="tools-hub__chapter">
                <button
                  type="button"
                  className="tools-hub__chapter-btn"
                  aria-expanded={open}
                  onClick={() => setActiveCategory((prev) => (prev === cat.id && !isSearching ? '' : cat.id))}
                >
                  <Icon name="ChevronRight" size={12} className={`tools-hub__chevron${open ? ' is-open' : ''}`} />
                  <span>{cat.label}</span>
                  <em className="tools-hub__count">{cat.tools.length}</em>
                </button>
                {open ? cat.tools.map((tool) => renderTool(tool, cat)) : null}
              </section>
            );
          })}
        </div>
      </aside>

      <div className="tools-hub__stage-wrap">
        <section className="tools-hub__stage" aria-label={selected ? selected.label : t('hub.tool')}>
          <span className="tools-hub__corner tools-hub__corner--tl" aria-hidden="true" />
          <span className="tools-hub__corner tools-hub__corner--tr" aria-hidden="true" />
          <span className="tools-hub__corner tools-hub__corner--bl" aria-hidden="true" />
          <span className="tools-hub__corner tools-hub__corner--br" aria-hidden="true" />
          {selected ? (
            <>
              <div className="tools-hub__stage-bar">
                <p className="tools-hub__stage-kicker">{selected.categoryLabel}</p>
                <button type="button" className="tools-hub__detach" onClick={openInTab}>
                  <Icon name="ExternalLink" size={13} />
                  {t('hub.openInTab')}
                </button>
              </div>
              <div className="tools-hub__body">
                <Suspense fallback={<p className="tools-hub__placeholder">{t('hub.loading')}</p>}>
                  <NetworkToolsDialog key={selected.id} standalone toolId={selected.id} />
                </Suspense>
              </div>
            </>
          ) : (
            <p className="tools-hub__placeholder">{t('hub.pick')}</p>
          )}
        </section>
      </div>
    </div>
  );
};

export default ToolsHub;
