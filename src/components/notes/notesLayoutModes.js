import { translateOr } from '../../i18n/translate';

export const NOTES_LAYOUT_STORAGE_KEY = 'documents_sidebar_layout';

const NOTES_LAYOUT_DEFS = [
  {
    id: 'tree',
    name: 'Árbol',
    description: 'Jerarquía con carpetas anidadas',
    preview: 'tree'
  },
  {
    id: 'notebook',
    name: 'Cuaderno',
    description: 'Secciones y páginas, estilo OneNote',
    preview: 'notebook'
  },
  {
    id: 'shelf',
    name: 'Estantería',
    description: 'Carpetas como lomos en una estantería',
    preview: 'shelf'
  },
  {
    id: 'index',
    name: 'Índice',
    description: 'Tabla de contenidos numerada, estilo manual',
    preview: 'index'
  },
  {
    id: 'cards',
    name: 'Fichas',
    description: 'Título, preview y fecha',
    preview: 'cards'
  },
  {
    id: 'timeline',
    name: 'Línea temporal',
    description: 'Hoy, esta semana y anteriores',
    preview: 'timeline'
  },
  {
    id: 'tags',
    name: 'Etiquetas',
    description: 'Agrupa las notas por tag',
    preview: 'tags'
  },
  {
    id: 'list',
    name: 'Lista',
    description: 'Filas compactas con título y fecha',
    preview: 'list'
  }
];

function localizeNotesLayout(item) {
  return {
    ...item,
    get name() {
      return translateOr(`home.layouts.notes.${item.id}.name`, item.name);
    },
    get description() {
      return translateOr(`home.layouts.notes.${item.id}.description`, item.description);
    }
  };
}

export const NOTES_LAYOUTS = NOTES_LAYOUT_DEFS.map(localizeNotesLayout);

const NOTES_LAYOUT_IDS = NOTES_LAYOUT_DEFS.map((item) => item.id);

export function isNotesLayout(value) {
  return NOTES_LAYOUT_IDS.includes(value);
}

export function readSavedNotesLayout() {
  try {
    const saved = localStorage.getItem(NOTES_LAYOUT_STORAGE_KEY);
    return isNotesLayout(saved) ? saved : 'tree';
  } catch {
    return 'tree';
  }
}
