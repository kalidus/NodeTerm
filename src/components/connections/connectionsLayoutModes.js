import { translateOr } from '../../i18n/translate';

export const CONNECTIONS_LAYOUT_STORAGE_KEY = 'connections_sidebar_layout';

const CONNECTIONS_LAYOUT_DEFS = [
  {
    id: 'tree',
    name: 'Árbol',
    description: 'Jerarquía con carpetas anidadas',
    preview: 'tree'
  },
  {
    id: 'hosts',
    name: 'Hosts',
    description: 'Rejilla de iconos grandes, como un rack',
    preview: 'grid'
  },
  {
    id: 'list',
    name: 'Lista',
    description: 'Filas con nombre y host, sin sangría',
    preview: 'list'
  },
  {
    id: 'cards',
    name: 'Tarjetas',
    description: 'Protocolo, host y usuario',
    preview: 'cards'
  },
  {
    id: 'protocols',
    name: 'Por protocolo',
    description: 'SSH, RDP, VNC, archivos y túneles',
    preview: 'sections'
  },
  {
    id: 'status',
    name: 'Por estado',
    description: 'Conectadas, favoritas y el resto',
    preview: 'sections'
  }
];

function localizeConnectionsLayout(item) {
  return {
    ...item,
    get name() {
      return translateOr(`home.layouts.connections.${item.id}.name`, item.name);
    },
    get description() {
      return translateOr(`home.layouts.connections.${item.id}.description`, item.description);
    }
  };
}

export const CONNECTIONS_LAYOUTS = CONNECTIONS_LAYOUT_DEFS.map(localizeConnectionsLayout);

const CONNECTIONS_LAYOUT_IDS = CONNECTIONS_LAYOUT_DEFS.map((item) => item.id);

export function isConnectionsLayout(value) {
  return CONNECTIONS_LAYOUT_IDS.includes(value);
}

export function readSavedConnectionsLayout() {
  try {
    const saved = localStorage.getItem(CONNECTIONS_LAYOUT_STORAGE_KEY);
    return isConnectionsLayout(saved) ? saved : 'tree';
  } catch {
    return 'tree';
  }
}
