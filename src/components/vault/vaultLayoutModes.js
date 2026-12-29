import { translateOr } from '../../i18n/translate';

export const VAULT_LAYOUT_STORAGE_KEY = 'passwords_sidebar_layout';

const VAULT_LAYOUT_DEFS = [
  {
    id: 'tree',
    name: 'Árbol',
    description: 'Jerarquía con carpetas anidadas',
    preview: 'tree'
  },
  {
    id: 'icons',
    name: 'Iconos grandes',
    description: 'Rejilla de dos columnas, como el Finder',
    preview: 'grid'
  },
  {
    id: 'list',
    name: 'Lista',
    description: 'Filas con icono y nombre, sin sangría',
    preview: 'list'
  },
  {
    id: 'detail',
    name: 'Detalle',
    description: 'Nombre y, debajo, usuario o tipo',
    preview: 'detail'
  },
  {
    id: 'cards',
    name: 'Tarjetas',
    description: 'Ficha con icono, nombre y tipo',
    preview: 'cards'
  },
  {
    id: 'sections',
    name: 'Secciones',
    description: 'Agrupa carpetas y secretos por tipo',
    preview: 'sections'
  }
];

function localizeVaultLayout(item) {
  return {
    ...item,
    get name() {
      return translateOr(`home.layouts.vault.${item.id}.name`, item.name);
    },
    get description() {
      return translateOr(`home.layouts.vault.${item.id}.description`, item.description);
    }
  };
}

export const VAULT_LAYOUTS = VAULT_LAYOUT_DEFS.map(localizeVaultLayout);

const VAULT_LAYOUT_IDS = VAULT_LAYOUT_DEFS.map((item) => item.id);

export function isVaultLayout(value) {
  return VAULT_LAYOUT_IDS.includes(value);
}

export function readSavedVaultLayout() {
  try {
    const saved = localStorage.getItem(VAULT_LAYOUT_STORAGE_KEY);
    return isVaultLayout(saved) ? saved : 'tree';
  } catch {
    return 'tree';
  }
}
