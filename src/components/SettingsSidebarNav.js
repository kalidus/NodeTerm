import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { useTranslation } from '../i18n/hooks/useTranslation';
import { SidePanel, NavSection, NavGroup, NavItem } from './ui/SidePanel';
import {
  SETTINGS_NAV,
  settingsTargetKey,
  resolveFilteredSettingsNav
} from './settings/settingsNavConfig';

/**
 * Navegación lateral dentro del diálogo modal SettingsDialog.
 * Comparte la misma estructura, buscador e iconos Lucide que SettingsSidebar.
 */
const SettingsSidebarNav = ({
  activeMainTab,
  activeSubTab,
  onMainTabChange,
  onSubTabChange
}) => {
  const { t } = useTranslation('settings');
  const [query, setQuery] = useState('');
  const [expandedGroups, setExpandedGroups] = useState({
    apariencia: true,
    seguridad: true,
    exploradores: false,
    pantallas: false,
    integraciones: false
  });

  const tr = useCallback((key, fallback) => {
    if (!key) return fallback || '';
    const value = t(key);
    return value && value !== key ? value : (fallback || '');
  }, [t]);

  // Normalizar activeSubTab por defecto cuando un tab con hijos no trae subTab explícito
  const resolvedSubTab = useMemo(() => {
    if (activeSubTab) return activeSubTab;
    if (activeMainTab === 'apariencia') return 'interfaz';
    if (activeMainTab === 'seguridad') return 'clave-maestra';
    if (activeMainTab === 'integraciones') return 'mcp';
    return null;
  }, [activeMainTab, activeSubTab]);

  const activeKey = settingsTargetKey([activeMainTab || 'general', resolvedSubTab]);

  // Asegurar que el grupo que contiene el item activo esté expandido
  useEffect(() => {
    for (const section of SETTINGS_NAV) {
      for (const entry of section.entries) {
        if (entry.children?.some(c => settingsTargetKey(c.target) === activeKey)) {
          setExpandedGroups(prev => (prev[entry.id] ? prev : { ...prev, [entry.id]: true }));
          return;
        }
      }
    }
  }, [activeKey]);

  const handleSelect = useCallback((target) => {
    const [mainTab, subTab] = target;
    onMainTabChange?.(mainTab);
    onSubTabChange?.(subTab || null);
  }, [onMainTabChange, onSubTabChange]);

  const toggleGroup = useCallback((id) => {
    setExpandedGroups(prev => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const sections = useMemo(() => resolveFilteredSettingsNav(query, tr), [query, tr]);
  const isSearching = query.trim().length > 0;

  return (
    <aside className="settings-sidebar">
      <SidePanel
        ariaLabel={tr('title', 'Configuración')}
        searchValue={query}
        onSearchChange={setQuery}
        searchPlaceholder={tr('sidebarNav.searchPlaceholder', 'Buscar ajustes…')}
        emptyText={tr('sidebarNav.noResults', 'Sin resultados')}
        isEmpty={sections.length === 0}
      >
        {sections.map(section => (
          <NavSection key={section.id} title={section.title}>
            {section.entries.map(entry => {
              if (entry.children) {
                const containsActive = entry.children.some(c => settingsTargetKey(c.target) === activeKey);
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
                        active={settingsTargetKey(child.target) === activeKey}
                        onClick={() => handleSelect(child.target)}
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
                  active={settingsTargetKey(entry.target) === activeKey}
                  onClick={() => handleSelect(entry.target)}
                />
              );
            })}
          </NavSection>
        ))}
      </SidePanel>
    </aside>
  );
};

export default SettingsSidebarNav;
