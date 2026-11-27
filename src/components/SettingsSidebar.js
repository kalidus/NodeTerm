import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { useTranslation } from '../i18n/hooks/useTranslation';
import { SidePanel, NavSection, NavGroup, NavItem } from './ui/SidePanel';

/**
 * Settings navigation panel for the main Sidebar.
 *
 * Agrupa las secciones de configuración en tres bloques (Personalización,
 * Seguridad y datos, Sistema). Los ids de destino (mainTab / subTab) son los
 * mismos que entiende SettingsDialog, así que solo cambia la presentación.
 *
 * Clicking an item dispatches `open-settings-tab` to open/focus the single
 * settings tab and navigate to the corresponding section within it.
 */

// item:  { id, labelKey, icon, target: [mainTab, subTab|null], descriptionKey? }
// group: { id, labelKey, icon, children: [item…] }
const SETTINGS_NAV = [
  {
    id: 'personalization',
    titleKey: 'sidebarNav.groupPersonalization',
    entries: [
      { id: 'general', labelKey: 'sidebar.general', icon: 'Settings', target: ['general', null], descriptionKey: 'sidebarDescriptions.general' },
      {
        id: 'apariencia',
        labelKey: 'sidebar.appearance',
        icon: 'Palette',
        children: [
          { id: 'interfaz', labelKey: 'sidebarNav.theme', target: ['apariencia', 'interfaz'], descriptionKey: 'sidebarDescriptions.interface' },
          { id: 'layouts', labelKey: 'sidebarNav.styles', target: ['apariencia', 'layouts'], descriptionKey: 'sidebarDescriptions.layouts' },
          { id: 'pestanas', labelKey: 'sidebar.tabs', target: ['apariencia', 'pestanas'], descriptionKey: 'sidebarDescriptions.tabs' },
          { id: 'status-bar', labelKey: 'sidebar.statusBar', target: ['apariencia', 'status-bar'], descriptionKey: 'sidebarDescriptions.statusBar' },
          { id: 'presets', labelKey: 'sidebar.presets', target: ['apariencia', 'presets'], descriptionKey: 'sidebarDescriptions.presets' }
        ]
      },
      { id: 'terminal', labelKey: 'sidebar.terminal', icon: 'SquareTerminal', target: ['apariencia', 'terminal'], descriptionKey: 'sidebarDescriptions.terminal' },
      {
        id: 'exploradores',
        labelKey: 'sidebarNav.explorers',
        icon: 'ListTree',
        children: [
          { id: 'explorador-sesiones', labelKey: 'sidebarNav.sessions', target: ['apariencia', 'explorador-sesiones'], descriptionKey: 'sidebarDescriptions.sessionExplorer' },
          { id: 'explorador-archivos', labelKey: 'sidebarNav.files', target: ['apariencia', 'explorador-archivos'], descriptionKey: 'sidebarDescriptions.fileExplorer' }
        ]
      },
      {
        id: 'pantallas',
        labelKey: 'sidebarNav.screens',
        icon: 'Monitor',
        children: [
          { id: 'pagina-inicio', labelKey: 'sidebarNav.home', target: ['apariencia', 'pagina-inicio'], descriptionKey: 'sidebarDescriptions.homePage' },
          { id: 'splash-screen', labelKey: 'sidebarNav.splash', target: ['apariencia', 'splash-screen'], descriptionKey: 'sidebarDescriptions.splashScreen' },
          { id: 'unlock-screen', labelKey: 'sidebarNav.unlock', target: ['apariencia', 'unlock-screen'], descriptionKey: 'sidebarDescriptions.unlockScreen' }
        ]
      }
    ]
  },
  {
    id: 'security-data',
    titleKey: 'sidebarNav.groupSecurityData',
    entries: [
      {
        id: 'seguridad',
        labelKey: 'sidebar.security',
        icon: 'Shield',
        children: [
          { id: 'clave-maestra', labelKey: 'sidebar.masterKey', target: ['seguridad', 'clave-maestra'], descriptionKey: 'sidebarDescriptions.masterKey' },
          { id: 'vaults', labelKey: 'sidebar.vaults', target: ['seguridad', 'vaults'], descriptionKey: 'sidebarDescriptions.vaults' },
          { id: 'auditoria', labelKey: 'sidebar.audit', target: ['seguridad', 'auditoria'], descriptionKey: 'sidebarDescriptions.audit' }
        ]
      },
      { id: 'usuarios', labelKey: 'sidebar.users', icon: 'Users', target: ['usuarios', null], descriptionKey: 'sidebarDescriptions.users' },
      { id: 'sincronizacion', labelKey: 'sidebar.sync', icon: 'Cloud', target: ['sincronizacion', null], descriptionKey: 'sidebarDescriptions.sync' },
      { id: 'importar-exportar', labelKey: 'sidebar.importExport', icon: 'ArrowLeftRight', target: ['importar-exportar', null], descriptionKey: 'sidebarDescriptions.importExport' }
    ]
  },
  {
    id: 'system',
    titleKey: 'sidebarNav.groupSystem',
    entries: [
      { id: 'apps', labelKey: 'sidebar.apps', icon: 'LayoutGrid', target: ['apps', null], descriptionKey: 'sidebarDescriptions.apps' },
      {
        id: 'integraciones',
        labelKey: 'sidebar.integrations',
        icon: 'Plug',
        children: [
          { id: 'mcp', labelKey: 'sidebar.mcp', target: ['integraciones', 'mcp'], descriptionKey: 'sidebarDescriptions.mcp' }
        ]
      },
      { id: 'actualizaciones', labelKey: 'sidebar.updates', icon: 'RefreshCw', target: ['actualizaciones', null], descriptionKey: 'sidebarDescriptions.updates' },
      { id: 'informacion', labelKey: 'sidebar.info', icon: 'Info', target: ['informacion', null], descriptionKey: 'sidebarDescriptions.info' }
    ]
  }
];

const GROUP_IDS = SETTINGS_NAV.flatMap(s => s.entries.filter(e => e.children).map(e => e.id));
const targetKey = (target) => (target ? `${target[0]}::${target[1] || ''}` : '');
const normalize = (s) => (s || '').toString().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const SettingsSidebar = ({
  explorerFont,
  explorerFontSize = 14,
  explorerFontColor,
  onSessionOpened
}) => {
  const { t } = useTranslation('settings');

  const [expandedGroups, setExpandedGroups] = useState({ apariencia: true, seguridad: false, exploradores: false, pantallas: false, integraciones: false });
  const [activeKey, setActiveKey] = useState(null);
  const [query, setQuery] = useState('');

  const tr = useCallback((key, fallback) => {
    if (!key) return fallback || '';
    const value = t(key);
    return value && value !== key ? value : (fallback || '');
  }, [t]);

  // Mantener la selección sincronizada si la pestaña de ajustes se abre desde otro sitio
  useEffect(() => {
    const onOpen = (e) => {
      const { mainTab, subTab } = e.detail || {};
      if (mainTab) setActiveKey(targetKey([mainTab, subTab || null]));
    };
    window.addEventListener('open-settings-tab', onOpen);
    return () => window.removeEventListener('open-settings-tab', onOpen);
  }, []);

  // Compatibilidad con el botón "expandir / colapsar todo" de la cabecera
  const allExpanded = useMemo(() => GROUP_IDS.every(id => expandedGroups[id]), [expandedGroups]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('settings-sidebar:expand-state', { detail: { allExpanded } }));
  }, [allExpanded]);

  useEffect(() => {
    const handleToggleAll = () => {
      setExpandedGroups(() => GROUP_IDS.reduce((acc, id) => ({ ...acc, [id]: !allExpanded }), {}));
    };
    window.addEventListener('settings-sidebar:toggle-expand-all', handleToggleAll);
    return () => window.removeEventListener('settings-sidebar:toggle-expand-all', handleToggleAll);
  }, [allExpanded]);

  const openSection = useCallback((target) => {
    const [mainTab, subTab] = target;
    setActiveKey(targetKey(target));
    window.dispatchEvent(new CustomEvent('open-settings-tab', { detail: { mainTab, subTab } }));
    onSessionOpened?.();
  }, [onSessionOpened]);

  const toggleGroup = useCallback((id) => {
    setExpandedGroups(prev => ({ ...prev, [id]: !prev[id] }));
  }, []);

  // Resolver textos y aplicar el filtro de búsqueda
  const sections = useMemo(() => {
    const q = normalize(query.trim());
    const matches = (label, description, extra = '') =>
      !q || normalize(`${label} ${description} ${extra}`).includes(q);

    return SETTINGS_NAV.map(section => {
      const entries = section.entries.map(entry => {
        const label = tr(entry.labelKey, entry.id);
        if (entry.children) {
          const children = entry.children
            .map(child => ({
              ...child,
              label: tr(child.labelKey, child.id),
              description: tr(child.descriptionKey)
            }))
            .filter(child => matches(child.label, child.description, label));
          return children.length ? { ...entry, label, children } : null;
        }
        const description = tr(entry.descriptionKey);
        return matches(label, description) ? { ...entry, label, description } : null;
      }).filter(Boolean);
      return entries.length ? { ...section, title: tr(section.titleKey), entries } : null;
    }).filter(Boolean);
  }, [query, tr]);

  const isSearching = query.trim().length > 0;

  return (
    <SidePanel
      ariaLabel={tr('title', 'Configuración')}
      searchValue={query}
      onSearchChange={setQuery}
      searchPlaceholder={tr('sidebarNav.searchPlaceholder', 'Buscar ajustes…')}
      emptyText={tr('sidebarNav.noResults', 'Sin resultados')}
      isEmpty={sections.length === 0}
      fontSize={explorerFontSize}
      fontFamily={explorerFont || undefined}
      textColor={explorerFontColor || undefined}
    >
      {sections.map(section => (
        <NavSection key={section.id} title={section.title}>
          {section.entries.map(entry => {
            if (entry.children) {
              const containsActive = entry.children.some(c => targetKey(c.target) === activeKey);
              return (
                <NavGroup
                  key={entry.id}
                  icon={entry.icon}
                  label={entry.label}
                  expanded={isSearching || !!expandedGroups[entry.id]}
                  onToggle={() => toggleGroup(entry.id)}
                  active={containsActive}
                >
                  {entry.children.map(child => (
                    <NavItem
                      key={child.id}
                      nested
                      label={child.label}
                      title={child.description ? `${child.label} — ${child.description}` : child.label}
                      active={targetKey(child.target) === activeKey}
                      onClick={() => openSection(child.target)}
                    />
                  ))}
                </NavGroup>
              );
            }
            return (
              <NavItem
                key={entry.id}
                icon={entry.icon}
                label={entry.label}
                title={entry.description ? `${entry.label} — ${entry.description}` : entry.label}
                active={targetKey(entry.target) === activeKey}
                onClick={() => openSection(entry.target)}
              />
            );
          })}
        </NavSection>
      ))}
    </SidePanel>
  );
};

export default SettingsSidebar;
