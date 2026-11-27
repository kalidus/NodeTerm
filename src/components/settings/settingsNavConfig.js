/**
 * Estructura única de navegación de Ajustes.
 * Compartida entre SettingsSidebar (panel de la barra lateral principal)
 * y SettingsSidebarNav (barra lateral dentro del diálogo modal de Ajustes).
 *
 * item:  { id, labelKey, icon, target: [mainTab, subTab|null], descriptionKey? }
 * group: { id, labelKey, icon, children: [item…] }
 */
export const SETTINGS_NAV = [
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

export const SETTINGS_GROUP_IDS = SETTINGS_NAV.flatMap(s =>
  s.entries.filter(e => e.children).map(e => e.id)
);

export const settingsTargetKey = (target) =>
  target ? `${target[0]}::${target[1] || ''}` : '';

export const normalizeSearchText = (s) =>
  (s || '').toString().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function resolveFilteredSettingsNav(query, tr) {
  const q = normalizeSearchText((query || '').trim());
  const matches = (label, description, extra = '') =>
    !q || normalizeSearchText(`${label} ${description} ${extra}`).includes(q);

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
}
