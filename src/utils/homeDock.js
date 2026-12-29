import { STORAGE_KEYS } from './constants';
import { getPlatformDefaultTerminalType } from './defaultLocalTerminal';
import { persistHomeTabSetting } from './homeTabSync';
import { translate, translateOr } from '../i18n/translate';

export const HOME_DOCK_PINS_KEY = STORAGE_KEYS.HOME_TAB_DOCK_PINS || 'nodeterm_home_dock_pins';
export const HOME_JUMP_PINS_KEY = STORAGE_KEYS.HOME_TAB_JUMP_PINS || 'nodeterm_home_jump_pins';
export const LAUNCHER_ACTION_PINS_KEY = STORAGE_KEYS.LAUNCHER_ACTION_PINS || 'nodeterm_launcher_action_pins';
export const MAX_LAUNCHER_ACTION_PINS = 8;
export const DEFAULT_LAUNCHER_ACTION_PINS = ['new-connection', 'new-group', 'tools', 'vault'];
export const LAUNCHER_HIDDEN_ACTION_IDS = new Set(['palette', 'stats', 'about']);

export const DOCK_GROUPS = [
  { id: 'connect', label: 'Conectar', labelKey: 'palette.groups.connect' },
  { id: 'data', label: 'Datos', labelKey: 'palette.groups.data' },
  { id: 'system', label: 'Sistema', labelKey: 'palette.groups.system' }
];

export const DOCK_ACTIONS = [
  {
    id: 'new-connection',
    label: 'Nueva conexion',
    labelKey: 'palette.dock.newConnection',
    icon: 'pi pi-plus',
    color: '#22c55e',
    keywords: 'nueva ssh rdp vnc host conexion',
    event: 'open-new-unified-connection-dialog',
    group: 'connect'
  },
  {
    id: 'new-group',
    label: 'Nuevo grupo',
    labelKey: 'palette.dock.newGroup',
    icon: 'pi pi-th-large',
    color: '#ff9800',
    keywords: 'grupo pestanas tabs workspace',
    event: 'open-create-group-dialog',
    group: 'connect'
  },
  {
    id: 'tools',
    label: 'Herramientas de red',
    labelKey: 'palette.dock.tools',
    icon: 'pi pi-wrench',
    color: '#06b6d4',
    keywords: 'ping dns scan red wol ssl',
    event: 'open-network-tools-dialog',
    group: 'connect'
  },
  {
    id: 'forensics',
    label: 'Analisis forense',
    labelKey: 'palette.dock.forensics',
    icon: 'pi pi-search',
    color: '#ef4444',
    keywords: 'forense dfir incidente compromiso triage ioc mitre hacking vulnerado',
    event: 'open-forensics-tab',
    group: 'connect'
  },
  {
    id: 'local-terminal',
    label: 'Terminal local',
    labelKey: 'palette.dock.localTerminal',
    icon: 'pi pi-desktop',
    color: '#4fc3f7',
    keywords: 'powershell wsl bash cmd shell',
    run: 'local-terminal',
    group: 'connect'
  },
  {
    id: 'vault',
    label: 'Vault / secretos',
    labelKey: 'palette.dock.vault',
    icon: 'pi pi-lock',
    color: '#f59e0b',
    keywords: 'password secreto vault clave',
    event: 'open-password-manager',
    group: 'data'
  },
  {
    id: 'notes',
    label: 'Notas',
    labelKey: 'palette.dock.notes',
    icon: 'pi pi-file-edit',
    color: '#64b5f6',
    keywords: 'nota notas documento markdown',
    event: 'open-documents-sidebar',
    group: 'data'
  },
  {
    id: 'audit',
    label: 'Auditoria',
    labelKey: 'palette.dock.audit',
    icon: 'pi pi-history',
    color: '#a855f7',
    keywords: 'grabacion audit recording',
    run: 'audit',
    group: 'data'
  },
  {
    id: 'import-export',
    label: 'Importar / Exportar',
    labelKey: 'palette.dock.importExport',
    icon: 'pi pi-arrow-right-arrow-left',
    color: '#34d399',
    keywords: 'import export backup nodeterm mremoteng keepass',
    settingsTab: 'importar-exportar',
    group: 'data'
  },
  {
    id: 'sync',
    label: 'Sincronizacion',
    labelKey: 'palette.dock.sync',
    icon: 'pi pi-cloud',
    color: '#60a5fa',
    keywords: 'nextcloud sync nube cloud',
    settingsTab: 'sincronizacion',
    group: 'data'
  },
  {
    id: 'settings',
    label: 'Configuracion',
    labelKey: 'palette.dock.settings',
    icon: 'pi pi-cog',
    color: '#b0bec5',
    keywords: 'ajustes settings preferencias',
    run: 'settings',
    group: 'system'
  },
  {
    id: 'palette',
    label: 'Paleta de comandos',
    labelKey: 'palette.dock.palette',
    icon: 'pi pi-search',
    color: '#818cf8',
    keywords: 'buscar palette comando ctrl k',
    event: 'open-command-palette',
    group: 'system'
  },
  {
    id: 'stats',
    label: 'Estadisticas',
    labelKey: 'palette.dock.stats',
    icon: 'pi pi-chart-pie',
    color: '#ec4899',
    keywords: 'stats estadisticas metricas',
    run: 'stats',
    group: 'system'
  },
  {
    id: 'about',
    label: 'Acerca de',
    labelKey: 'palette.dock.about',
    icon: 'pi pi-info-circle',
    color: '#94a3b8',
    keywords: 'about version informacion',
    settingsTab: 'informacion',
    group: 'system'
  }
];

export const DEFAULT_DOCK_PINS = [
  { type: 'action', id: 'new-connection' },
  { type: 'action', id: 'tools' },
  { type: 'action', id: 'vault' },
  { type: 'action', id: 'local-terminal' },
  { type: 'action', id: 'settings' }
];

function safeParse(raw, fallback) {
  try {
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function getDockPins() {
  try {
    return safeParse(localStorage.getItem(HOME_DOCK_PINS_KEY), DEFAULT_DOCK_PINS);
  } catch {
    return DEFAULT_DOCK_PINS;
  }
}

export function saveDockPins(pins) {
  const next = Array.isArray(pins) ? pins.slice(0, 12) : DEFAULT_DOCK_PINS;
  persistHomeTabSetting(HOME_DOCK_PINS_KEY, JSON.stringify(next));
  try {
    window.dispatchEvent(new CustomEvent('home-dock-pins-changed', { detail: { pins: next } }));
  } catch {
    // ignore
  }
  return next;
}

export function getJumpPins() {
  try {
    return safeParse(localStorage.getItem(HOME_JUMP_PINS_KEY), []);
  } catch {
    return [];
  }
}

export function saveJumpPins(ids) {
  const next = Array.isArray(ids) ? ids.filter(Boolean).slice(0, 8) : [];
  persistHomeTabSetting(HOME_JUMP_PINS_KEY, JSON.stringify(next));
  try {
    window.dispatchEvent(new CustomEvent('home-jump-pins-changed', { detail: { ids: next } }));
  } catch {
    // ignore
  }
  return next;
}

export function pinHostToDock(connection) {
  if (!connection) return getDockPins();
  const connId = connection.id || connection.key;
  if (!connId) return getDockPins();
  const pins = getDockPins();
  if (pins.some((p) => p.type === 'host' && (p.id === connId || p.connectionId === connId))) {
    return pins;
  }
  return saveDockPins([
    ...pins,
    {
      type: 'host',
      id: `host:${connId}`,
      connectionId: connId,
      name: connection.name || connection.label || connId,
      hostType: connection.type,
      host: connection.host || connection.hostname || ''
    }
  ]);
}

export function unpinDockItem(pinId) {
  return saveDockPins(getDockPins().filter((p) => p.id !== pinId));
}

export function reorderDockPins(fromIndex, toIndex) {
  const pins = getDockPins().slice();
  if (fromIndex < 0 || toIndex < 0 || fromIndex >= pins.length || toIndex >= pins.length) {
    return pins;
  }
  const [moved] = pins.splice(fromIndex, 1);
  pins.splice(toIndex, 0, moved);
  return saveDockPins(pins);
}

export function localizeDockAction(action) {
  if (!action) return null;
  return {
    ...action,
    label: action.labelKey ? translateOr(action.labelKey, action.label) : action.label
  };
}

export function getLocalizedDockActions() {
  return DOCK_ACTIONS.map(localizeDockAction);
}

export function getDockAction(id) {
  return localizeDockAction(DOCK_ACTIONS.find((a) => a.id === id) || null);
}

export function getLauncherCatalogActions() {
  return DOCK_ACTIONS
    .filter((action) => !LAUNCHER_HIDDEN_ACTION_IDS.has(action.id))
    .map(localizeDockAction);
}

function normalizeLauncherPins(pins) {
  const ids = Array.isArray(pins) ? pins : [];
  const seen = new Set();
  const next = [];
  ids.forEach((id) => {
    if (typeof id !== 'string' || seen.has(id) || LAUNCHER_HIDDEN_ACTION_IDS.has(id) || !getDockAction(id)) return;
    seen.add(id);
    next.push(id);
  });
  return next.slice(0, MAX_LAUNCHER_ACTION_PINS);
}

export function getLauncherActionPins() {
  try {
    const raw = localStorage.getItem(LAUNCHER_ACTION_PINS_KEY);
    if (!raw) return DEFAULT_LAUNCHER_ACTION_PINS.slice();
    return normalizeLauncherPins(safeParse(raw, DEFAULT_LAUNCHER_ACTION_PINS));
  } catch {
    return DEFAULT_LAUNCHER_ACTION_PINS.slice();
  }
}

export function saveLauncherActionPins(pins) {
  const next = normalizeLauncherPins(pins);
  persistHomeTabSetting(LAUNCHER_ACTION_PINS_KEY, JSON.stringify(next));
  try {
    window.dispatchEvent(new CustomEvent('launcher-action-pins-changed', { detail: { pins: next } }));
  } catch {
    // ignore
  }
  return next;
}

export function pinLauncherAction(actionId) {
  const pins = getLauncherActionPins();
  if (
    pins.includes(actionId)
    || pins.length >= MAX_LAUNCHER_ACTION_PINS
    || LAUNCHER_HIDDEN_ACTION_IDS.has(actionId)
    || !getDockAction(actionId)
  ) {
    return pins;
  }
  return saveLauncherActionPins([...pins, actionId]);
}

export function unpinLauncherAction(actionId) {
  return saveLauncherActionPins(getLauncherActionPins().filter((id) => id !== actionId));
}

export function groupDockActions(actions) {
  const list = Array.isArray(actions) ? actions : [];
  return DOCK_GROUPS
    .map((group) => ({
      ...group,
      label: group.labelKey ? translateOr(group.labelKey, group.label) : group.label,
      actions: list.filter((action) => action.group === group.id).map(localizeDockAction)
    }))
    .filter((group) => group.actions.length > 0);
}

export function filterPaletteActions(query) {
  const q = String(query || '').trim().toLowerCase();
  const actions = getLocalizedDockActions();
  if (!q) return actions;
  return actions.filter((action) => {
    const hay = `${action.label} ${action.keywords} ${action.id}`.toLowerCase();
    return hay.includes(q);
  });
}

async function openGlobalAudit() {
  try {
    const result = await window.electron?.audit?.getAllRecordings?.();
    if (result && result.success && Array.isArray(result.recordings) && result.recordings.length > 0) {
      window.dispatchEvent(new CustomEvent('create-audit-tab', {
        detail: {
          tabId: `audit_global_${Date.now()}`,
          title: translate('palette.auditGlobal'),
          recordings: result.recordings
        }
      }));
      return;
    }
    if (window.showToast) {
      window.showToast('info', translate('palette.auditEmptyTitle'), translate('palette.auditEmptyDetail'));
    }
  } catch (err) {
    console.warn('[HomeDock] Error abriendo auditoria:', err?.message || err);
  }
}

function openSettingsTab(mainTab) {
  window.dispatchEvent(new CustomEvent('open-settings-tab', {
    detail: { mainTab }
  }));
}

export function runDockAction(actionId, { onOpenSettings } = {}) {
  const action = getDockAction(actionId);
  if (!action) return;

  if (action.event) {
    window.dispatchEvent(new CustomEvent(action.event));
    return;
  }

  if (action.settingsTab) {
    openSettingsTab(action.settingsTab);
    return;
  }

  if (action.run === 'settings') {
    if (onOpenSettings) onOpenSettings();
    else window.dispatchEvent(new CustomEvent('open-settings-dialog'));
    return;
  }

  if (action.run === 'local-terminal') {
    const terminalType = getPlatformDefaultTerminalType();
    window.dispatchEvent(new CustomEvent('home-tab-add-terminal', {
      detail: { terminalType }
    }));
    return;
  }

  if (action.run === 'audit') {
    openGlobalAudit();
    return;
  }

  if (action.run === 'stats') {
    window.dispatchEvent(new CustomEvent('open-app-stats'));
  }
}
