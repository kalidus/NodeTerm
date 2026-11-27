import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { useTranslation } from '../i18n/hooks/useTranslation';
import { SidePanel, NavSection, NavGroup, NavItem } from './ui/SidePanel';
import {
  SETTINGS_GROUP_IDS,
  settingsTargetKey,
  resolveFilteredSettingsNav
} from './settings/settingsNavConfig';

/**
 * Settings navigation panel for the main Sidebar.
 */
const SettingsSidebar = ({
  explorerFont,
  explorerFontSize = 14,
  explorerFontColor,
  onSessionOpened
}) => {
  const { t } = useTranslation('settings');

  const [expandedGroups, setExpandedGroups] = useState({
    apariencia: true,
    seguridad: false,
    exploradores: false,
    pantallas: false,
    integraciones: false
  });
  const [activeKey, setActiveKey] = useState(null);
  const [query, setQuery] = useState('');

  const tr = useCallback((key, fallback) => {
    if (!key) return fallback || '';
    const value = t(key);
    return value && value !== key ? value : (fallback || '');
  }, [t]);

  useEffect(() => {
    const onOpen = (e) => {
      const { mainTab, subTab } = e.detail || {};
      if (mainTab) setActiveKey(settingsTargetKey([mainTab, subTab || null]));
    };
    window.addEventListener('open-settings-tab', onOpen);
    return () => window.removeEventListener('open-settings-tab', onOpen);
  }, []);

  const allExpanded = useMemo(
    () => SETTINGS_GROUP_IDS.every(id => expandedGroups[id]),
    [expandedGroups]
  );

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('settings-sidebar:expand-state', { detail: { allExpanded } }));
  }, [allExpanded]);

  useEffect(() => {
    const handleToggleAll = () => {
      setExpandedGroups(() =>
        SETTINGS_GROUP_IDS.reduce((acc, id) => ({ ...acc, [id]: !allExpanded }), {})
      );
    };
    window.addEventListener('settings-sidebar:toggle-expand-all', handleToggleAll);
    return () => window.removeEventListener('settings-sidebar:toggle-expand-all', handleToggleAll);
  }, [allExpanded]);

  const openSection = useCallback((target) => {
    const [mainTab, subTab] = target;
    setActiveKey(settingsTargetKey(target));
    window.dispatchEvent(new CustomEvent('open-settings-tab', { detail: { mainTab, subTab } }));
    onSessionOpened?.();
  }, [onSessionOpened]);

  const toggleGroup = useCallback((id) => {
    setExpandedGroups(prev => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const sections = useMemo(() => resolveFilteredSettingsNav(query, tr), [query, tr]);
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
                active={settingsTargetKey(entry.target) === activeKey}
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
