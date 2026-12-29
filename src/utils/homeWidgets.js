/**
 * Registro de widgets del canvas Home.
 * HomeTab/ConnectionHistory leen IDs desde aqui para layout, picker y presets.
 */

import { translateOr } from '../i18n/translate.js';

const HOME_WIDGET_DEFS = [
  {
    id: 'search',
    title: 'Buscador',
    path: 'home',
    icon: 'pi pi-search',
    required: true,
    defaultVisible: true,
    minWidth: 220,
    minHeight: 128,
    defaultWidth: 560,
    defaultHeight: 200
  },
  {
    id: 'terminal',
    title: 'Terminal',
    path: 'local',
    icon: 'pi pi-desktop',
    required: true,
    defaultVisible: true,
    minWidth: 380,
    minHeight: 200,
    defaultWidth: 640,
    defaultHeight: 360
  },
  {
    id: 'favorites',
    title: 'Favoritos',
    path: 'favorites',
    icon: 'pi pi-star',
    required: false,
    group: 'conexiones',
    defaultVisible: true,
    minWidth: 250,
    minHeight: 140,
    defaultWidth: 420,
    defaultHeight: 220
  },
  {
    id: 'recents',
    title: 'Recientes',
    path: 'recent',
    icon: 'pi pi-clock',
    required: false,
    group: 'conexiones',
    defaultVisible: false,
    minWidth: 250,
    minHeight: 140,
    defaultWidth: 360,
    defaultHeight: 260
  },
  {
    id: 'sessions',
    title: 'Sesiones vivas',
    path: 'sessions',
    icon: 'pi pi-circle-fill',
    required: false,
    group: 'conexiones',
    defaultVisible: false,
    minWidth: 220,
    minHeight: 140,
    defaultWidth: 320,
    defaultHeight: 240
  },
  {
    id: 'vault',
    title: 'Vault',
    path: 'vault',
    icon: 'pi pi-lock',
    required: false,
    group: 'conexiones',
    defaultVisible: false,
    minWidth: 220,
    minHeight: 140,
    defaultWidth: 320,
    defaultHeight: 240
  },
  {
    id: 'masterKey',
    title: 'Clave maestra',
    path: 'security',
    icon: 'pi pi-shield',
    required: false,
    group: 'conexiones',
    defaultVisible: false,
    minWidth: 420,
    minHeight: 520,
    defaultWidth: 520,
    defaultHeight: 720
  },
  {
    id: 'unlock',
    title: 'Desbloquear',
    path: 'unlock',
    icon: 'pi pi-lock-open',
    required: false,
    group: 'conexiones',
    defaultVisible: false,
    minWidth: 420,
    minHeight: 520,
    defaultWidth: 520,
    defaultHeight: 720
  },
  {
    id: 'notes',
    title: 'Notas rapidas',
    path: 'notes',
    icon: 'pi pi-file',
    required: false,
    group: 'workspace',
    defaultVisible: false,
    minWidth: 220,
    minHeight: 140,
    defaultWidth: 320,
    defaultHeight: 240
  },
  {
    id: 'groups',
    title: 'Grupos workspace',
    path: 'groups',
    icon: 'pi pi-th-large',
    required: false,
    group: 'workspace',
    defaultVisible: false,
    minWidth: 220,
    minHeight: 140,
    defaultWidth: 340,
    defaultHeight: 240
  },
  {
    id: 'sysmon',
    title: 'Hardware',
    path: 'sysmon',
    icon: 'pi pi-bolt',
    required: false,
    group: 'extra',
    defaultVisible: false,
    minWidth: 180,
    minHeight: 90,
    defaultWidth: 340,
    defaultHeight: 260
  },
  {
    id: 'clock',
    title: 'Reloj',
    path: 'clock',
    icon: 'pi pi-clock',
    required: false,
    group: 'extra',
    defaultVisible: false,
    minWidth: 220,
    minHeight: 120,
    defaultWidth: 380,
    defaultHeight: 240
  },
  {
    id: 'filters',
    title: 'Filtros',
    path: 'filters',
    icon: 'pi pi-filter',
    required: false,
    group: 'workspace',
    defaultVisible: false,
    minWidth: 320,
    minHeight: 280,
    defaultWidth: 420,
    defaultHeight: 380
  },
  {
    id: 'quickbar',
    title: 'Acciones',
    path: 'acciones',
    icon: 'pi pi-ellipsis-h',
    required: false,
    group: 'workspace',
    defaultVisible: false,
    minWidth: 180,
    minHeight: 200,
    defaultWidth: 360,
    defaultHeight: 280
  },
  {
    id: 'releaseNotes',
    title: 'Novedades',
    path: 'releases',
    icon: 'pi pi-book',
    required: false,
    group: 'extra',
    defaultVisible: false,
    minWidth: 480,
    minHeight: 280,
    defaultWidth: 720,
    defaultHeight: 480
  },
  {
    id: 'recordings',
    title: 'Grabaciones',
    path: 'recordings',
    icon: 'pi pi-video',
    required: false,
    group: 'extra',
    defaultVisible: false,
    minWidth: 280,
    minHeight: 180,
    defaultWidth: 380,
    defaultHeight: 340
  }
];

function localizeHomeWidget(widget) {
  return {
    ...widget,
    get title() {
      return translateOr(`home.widgets.${widget.id}.title`, widget.title);
    }
  };
}

export const HOME_WIDGETS = HOME_WIDGET_DEFS.map(localizeHomeWidget);

export const HOME_WIDGET_IDS = HOME_WIDGET_DEFS.map((w) => w.id);

export function getHomeWidget(id) {
  return HOME_WIDGETS.find((w) => w.id === id) || null;
}

export function getOptionalHomeWidgets() {
  return HOME_WIDGETS.filter((w) => !w.required);
}

const HOME_WIDGET_GROUP_DEFS = [
  { id: 'conexiones', label: 'Conexiones' },
  { id: 'workspace', label: 'Workspace' },
  { id: 'extra', label: 'Extra' }
];

export const HOME_WIDGET_GROUP_ORDER = HOME_WIDGET_GROUP_DEFS.map((group) => ({
  ...group,
  get label() {
    return translateOr(`home.widgets.groupsLabels.${group.id}`, group.label);
  }
}));

export function getOptionalHomeWidgetsByGroup() {
  const widgets = getOptionalHomeWidgets();
  const grouped = HOME_WIDGET_GROUP_ORDER.map((group) => ({
    ...group,
    widgets: widgets.filter((widget) => widget.group === group.id)
  })).filter((group) => group.widgets.length > 0);

  const knownIds = new Set(HOME_WIDGET_GROUP_ORDER.map((group) => group.id));
  const leftover = widgets.filter((widget) => !knownIds.has(widget.group));
  if (leftover.length > 0) {
    grouped.push({
      id: 'otros',
      get label() {
        return translateOr('home.widgets.groupsLabels.otros', 'Otros');
      },
      widgets: leftover
    });
  }
  return grouped;
}

export function createHiddenPanelState(widget, index = 0) {
  return {
    visible: false,
    x: 20 + (index % 3) * 24,
    y: 40 + (index % 3) * 24,
    width: widget.defaultWidth || 320,
    height: widget.defaultHeight || 240,
    minWidth: widget.minWidth,
    minHeight: widget.minHeight,
    zIndex: 14 + index,
    isMaximized: false
  };
}

export function ensureHomeWidgetLayout(layout = {}, canvasWidth = 1200, canvasHeight = 800) {
  const next = { ...layout };
  HOME_WIDGETS.forEach((widget, index) => {
    if (!next[widget.id] || typeof next[widget.id] !== 'object') {
      next[widget.id] = createHiddenPanelState(widget, index);
    }
  });
  const existingW = Number(next.canvasWidth);
  const existingH = Number(next.canvasHeight);
  if (!(existingW > 100)) {
    next.canvasWidth = canvasWidth > 100 ? canvasWidth : 1200;
  }
  if (!(existingH > 100)) {
    next.canvasHeight = canvasHeight > 100 ? canvasHeight : 800;
  }
  return next;
}

export function flattenVaultNodes(nodes, types) {
  const out = [];
  const walk = (list) => {
    if (!Array.isArray(list)) return;
    for (const node of list) {
      const data = node.data || node;
      const type = data.type || node.type;
      if (types.includes(type)) {
        out.push({
          id: node.key || data.id || data.key,
          key: node.key || data.id || data.key,
          name: node.label || data.name || data.title || '',
          label: node.label || data.name || data.title || '',
          type,
          username: data.username,
          url: data.url,
          group: data.group,
          host: data.host,
          updatedAt: data.updatedAt || data.modifiedAt || node.updatedAt,
          ...data
        });
      }
      if (node.children) walk(node.children);
    }
  };
  walk(nodes);
  return out;
}

export const VAULT_SECRET_TYPES = ['password', 'secret', 'crypto_wallet', 'api_key', 'secure_note'];
export const NOTE_TYPES = ['document', 'quick-note'];

const VAULT_SECRET_FIELD = {
  password: 'password',
  secret: 'password',
  api_key: 'apiKey',
  crypto_wallet: 'seedPhrase',
  secure_note: 'noteContent'
};

function readVaultSecret(data, type) {
  const field = VAULT_SECRET_FIELD[type] || 'password';
  const value = data?.[field];
  return typeof value === 'string' ? value : '';
}

/** Filas de secreto para la terminal del vault. El secreto viaja en memoria, no en atributos del DOM. */
export function collectVaultEntries(nodes) {
  const out = [];
  const walk = (list, folderPath) => {
    if (!Array.isArray(list)) return;
    for (const node of list) {
      if (!node || typeof node !== 'object') continue;
      const data = node.data && typeof node.data === 'object' ? node.data : {};
      const type = data.type || node.type;
      const isSecret = VAULT_SECRET_TYPES.includes(type);
      if (isSecret) {
        const name = node.label || data.name || data.title || translateOr('home.widgets.secretFallback', 'Secreto');
        out.push({
          key: node.key || data.id || data.key || `vault-${folderPath}-${name}-${out.length}`,
          name,
          folder: folderPath,
          username: typeof data.username === 'string' ? data.username : '',
          url: typeof data.url === 'string' ? data.url : '',
          type,
          secret: readVaultSecret(data, type)
        });
      }
      if (Array.isArray(node.children) && node.children.length) {
        const folderLabel = node.label || data.name || '';
        const nextFolder = isSecret || !folderLabel
          ? folderPath
          : (folderPath ? `${folderPath}/${folderLabel}` : folderLabel);
        walk(node.children, nextFolder);
      }
    }
  };
  walk(nodes, '');
  out.sort((a, b) => {
    const byFolder = (a.folder || '').localeCompare(b.folder || '', 'es', { sensitivity: 'base' });
    if (byFolder) return byFolder;
    return (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' });
  });
  return out;
}
