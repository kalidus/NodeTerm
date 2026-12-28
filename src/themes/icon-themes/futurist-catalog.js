/**
 * Estilos futuristas del árbol. Un pack por familia; el color se aplica aparte.
 */
export const futuristCatalog = [
  {
    id: 'holoCyan',
    name: 'Holográfico',
    group: 'Holográficos',
    style: 'holo',
    c1: '#9ef6ff',
    c2: '#00e5ff',
    c3: '#3d7dff',
    veil: '#d8fbff',
    glow: '#00e5ff'
  },
  {
    id: 'synthSunset',
    name: 'Synthwave',
    group: 'Synthwave',
    style: 'synth',
    bg: '#140814',
    stroke: '#f97316',
    accent: '#fbbf24',
    secondary: '#ec4899',
    glow: '#fb923c'
  },
  {
    id: 'cyberpunkPro',
    name: 'Cyberpunk Pro',
    group: 'Futuristas',
    style: 'cyber',
    bg: '#0b0c10',
    stroke: '#fcee0a',
    accent: '#00f0ff',
    secondary: '#ff003c',
    glow: '#fcee0a'
  },
  {
    id: 'tronBlue',
    name: 'Tron',
    group: 'Futuristas',
    style: 'tron',
    bg: '#031018',
    stroke: '#00bfff',
    accent: '#9ee1ff',
    secondary: '#0070c8',
    glow: '#00bfff'
  },
  {
    id: 'terminalHud',
    name: 'Terminal',
    group: 'Terminal',
    style: 'terminal',
    bg: '#04140c',
    stroke: '#39ff9c',
    accent: '#d6ffe8',
    secondary: '#0d3b24',
    glow: '#39ff9c'
  }
];

export const futuristIconMeta = futuristCatalog.map((spec) => ({
  id: spec.id,
  name: spec.name,
  group: spec.group,
  styleFamily: spec.style
}));
