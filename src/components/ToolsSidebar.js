import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { getHomeTabActive } from '../utils/homeTabActiveBus';
import { TOOL_CATEGORIES } from './network-tools/toolRegistry';
import { SidePanel, NavSection, NavItem } from './ui/SidePanel';

/**
 * Panel de Herramientas de la barra lateral.
 *
 * - Buscador por nombre / descripción / categoría.
 * - Grupo "Recientes" con las últimas herramientas abiertas.
 * - Categorías colapsables (compatibles con "expandir / colapsar todo").
 * - Clic: abre o reutiliza la pestaña · Doble clic: abre en pestaña nueva.
 */

const RECENT_STORAGE_KEY = 'nodeterm_tools_recent';
const RECENT_MAX = 3;

const ALL_TOOLS = TOOL_CATEGORIES.flatMap(cat =>
  cat.tools.map(tool => ({ ...tool, categoryId: cat.id, categoryLabel: cat.label }))
);
const TOOLS_BY_ID = ALL_TOOLS.reduce((acc, tool) => ({ ...acc, [tool.id]: tool }), {});

const normalize = (s) => (s || '').toString().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const readRecent = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_STORAGE_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter(id => TOOLS_BY_ID[id]).slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
};

const ToolsSidebar = ({
  onOpenTool,
  explorerFont,
  explorerFontSize = 14,
  explorerFontColor,
  onSessionOpened
}) => {
  const [expandedKeys, setExpandedKeys] = useState(
    TOOL_CATEGORIES.reduce((acc, cat) => ({ ...acc, [cat.id]: true }), {})
  );
  const [selectedToolKey, setSelectedToolKey] = useState(null);
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState(readRecent);
  const toolClickTimerRef = useRef(null);

  useEffect(() => () => {
    if (toolClickTimerRef.current) {
      clearTimeout(toolClickTimerRef.current);
      toolClickTimerRef.current = null;
    }
  }, []);

  // --- Expandir / colapsar todo (botón de la cabecera de la sidebar) ---
  useEffect(() => {
    const allExpanded = Object.values(expandedKeys).every(Boolean);
    window.dispatchEvent(new CustomEvent('tools-sidebar:expand-state', { detail: { allExpanded } }));
  }, [expandedKeys]);

  useEffect(() => {
    const handleToggleExpandAll = () => {
      setExpandedKeys(prev => {
        const allExpanded = Object.values(prev).every(Boolean);
        return TOOL_CATEGORIES.reduce((acc, cat) => ({ ...acc, [cat.id]: !allExpanded }), {});
      });
    };
    window.addEventListener('tools-sidebar:toggle-expand-all', handleToggleExpandAll);
    return () => window.removeEventListener('tools-sidebar:toggle-expand-all', handleToggleExpandAll);
  }, []);

  const rememberTool = useCallback((toolId) => {
    setRecent(prev => {
      const next = [toolId, ...prev.filter(id => id !== toolId)].slice(0, RECENT_MAX);
      try { localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next)); } catch { /* noop */ }
      return next;
    });
  }, []);

  const handleClick = useCallback((tool) => {
    setSelectedToolKey(tool.id);
    if (toolClickTimerRef.current) clearTimeout(toolClickTimerRef.current);
    toolClickTimerRef.current = setTimeout(() => {
      toolClickTimerRef.current = null;
      rememberTool(tool.id);
      if (getHomeTabActive()) {
        window.dispatchEvent(new CustomEvent('open-home-tool-panel', {
          detail: { toolId: tool.id, toolLabel: tool.label, toolIcon: tool.icon }
        }));
        onSessionOpened?.();
        return;
      }
      if (onOpenTool) {
        onOpenTool(tool.id, tool.label, 'reuse');
        onSessionOpened?.();
      }
    }, 250);
  }, [onOpenTool, onSessionOpened, rememberTool]);

  const handleDoubleClick = useCallback((tool) => {
    if (toolClickTimerRef.current) {
      clearTimeout(toolClickTimerRef.current);
      toolClickTimerRef.current = null;
    }
    setSelectedToolKey(tool.id);
    rememberTool(tool.id);
    if (onOpenTool) {
      onOpenTool(tool.id, tool.label, 'new');
      onSessionOpened?.();
    }
  }, [onOpenTool, onSessionOpened, rememberTool]);

  const q = normalize(query.trim());
  const isSearching = q.length > 0;

  const filteredCategories = useMemo(() => {
    if (!isSearching) return TOOL_CATEGORIES;
    return TOOL_CATEGORIES
      .map(cat => ({
        ...cat,
        tools: cat.tools.filter(tool =>
          normalize(`${tool.label} ${tool.description} ${cat.label} ${tool.id}`).includes(q)
        )
      }))
      .filter(cat => cat.tools.length > 0);
  }, [isSearching, q]);

  const renderTool = (tool, keyPrefix = '') => (
    <NavItem
      key={`${keyPrefix}${tool.id}`}
      icon={tool.lucideIcon || tool.icon}
      label={tool.label}
      description={tool.description}
      active={selectedToolKey === tool.id}
      onClick={() => handleClick(tool)}
      onDoubleClick={() => handleDoubleClick(tool)}
      title={`${tool.label} — ${tool.description}\nDoble clic: abrir en una pestaña nueva`}
    />
  );

  return (
    <SidePanel
      ariaLabel="Herramientas"
      searchValue={query}
      onSearchChange={setQuery}
      searchPlaceholder="Buscar herramienta…"
      emptyText="Ninguna herramienta coincide con la búsqueda"
      isEmpty={filteredCategories.length === 0}
      fontSize={explorerFontSize}
      fontFamily={explorerFont || undefined}
      textColor={explorerFontColor || undefined}
    >
      {!isSearching && recent.length > 0 && (
        <NavSection title="Recientes">
          {recent.map(id => TOOLS_BY_ID[id]).filter(Boolean).map(tool => renderTool(tool, 'recent-'))}
        </NavSection>
      )}
      {filteredCategories.map(cat => (
        <NavSection
          key={cat.id}
          title={cat.label}
          collapsible
          expanded={isSearching || !!expandedKeys[cat.id]}
          onToggle={() => setExpandedKeys(prev => ({ ...prev, [cat.id]: !prev[cat.id] }))}
        >
          {cat.tools.map(tool => renderTool({ ...tool, categoryId: cat.id }))}
        </NavSection>
      ))}
    </SidePanel>
  );
};

export default ToolsSidebar;
