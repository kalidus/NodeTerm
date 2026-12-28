/**
 * Catálogo de temas e iconos inspirados en VS Code (Top VSCode Themes and Icons — Filipe Pires / pirex360).
 * Sin SVG: meta e index pueden importarlo sin arrastrar los packs de iconos.
 * Queda un estilo por familia; el color se elige aparte.
 */
export const vscodeCatalog = [
  {
    id: 'monokaiPro',
    name: 'VS Code Duotone',
    group: 'VS Code Themes & Icons',
    style: 'duotone',
    bg: '#2d2a2e',
    stroke: '#ffd866',
    accent: '#ff6188',
    secondary: '#78dce8',
    tertiary: '#a9dc76',
    glow: '#ffd866',
    description: 'Paleta espectro Monokai Pro con acentos cálidos y precisos'
  },
  {
    id: 'andromeda',
    name: 'VS Code Neon',
    group: 'VS Code Themes & Icons',
    style: 'neon',
    bg: '#23262e',
    stroke: '#00e8c6',
    accent: '#ff00aa',
    secondary: '#c74ded',
    tertiary: '#ffe66d',
    glow: '#00e8c6',
    description: 'Contraste galáctico en turquesa neón, magenta y púrpura'
  },
  {
    id: 'ariakeDark',
    name: 'VS Code Horizon',
    group: 'VS Code Themes & Icons',
    style: 'horizon',
    bg: '#2a2d37',
    stroke: '#a571f4',
    accent: '#7e9cd8',
    secondary: '#93e2d5',
    tertiary: '#f5a191',
    glow: '#a571f4',
    description: 'Crepúsculo japonés en lavanda, índigo y cian suave'
  },
  {
    id: 'celestial',
    name: 'VS Code Studio',
    group: 'VS Code Themes & Icons',
    style: 'studio',
    bg: '#0b0e14',
    stroke: '#ff6b6b',
    accent: '#58a6ff',
    secondary: '#bc8cff',
    tertiary: '#3fb950',
    glow: '#ff6b6b',
    description: 'Oscuridad espacial con destellos carmesí y azul estelar'
  },
  {
    id: 'pinkCatBoo',
    name: 'VS Code Kawaii',
    group: 'VS Code Themes & Icons',
    style: 'kawaii',
    bg: '#202030',
    stroke: '#ff85a2',
    accent: '#98f5e1',
    secondary: '#cfbaf0',
    tertiary: '#ff5c8a',
    glow: '#ff85a2',
    description: 'Estilo pastel adorable en rosa sakura, menta y lavanda'
  }
];

/**
 * Temas del artículo que ya existían como archivos sueltos en icon-themes,
 * pero que se suman también a Iconos de Acción y Rail Lateral.
 */
export const vscodeActionExtras = [
  {
    id: 'material',
    name: 'Material Icon Theme',
    group: 'VS Code Themes & Icons',
    style: 'duotone',
    bg: '#1e293b',
    stroke: '#42a5f5',
    accent: '#ffb74d',
    secondary: '#26a69a',
    tertiary: '#ab47bc',
    glow: '#42a5f5',
    description: 'Geometría Material Design con capas de color semánticas'
  },
  {
    id: 'dracula',
    name: 'Dracula Official',
    group: 'VS Code Themes & Icons',
    style: 'duotone',
    bg: '#282a36',
    stroke: '#bd93f9',
    accent: '#ff79c6',
    secondary: '#50fa7b',
    tertiary: '#8be9fd',
    glow: '#bd93f9',
    description: 'Vampírico clásico en púrpura Dracula, rosa y verde neón'
  },
  {
    id: 'onedark',
    name: 'One Dark Pro',
    group: 'VS Code Themes & Icons',
    style: 'studio',
    bg: '#282c34',
    stroke: '#61afef',
    accent: '#c678dd',
    secondary: '#98c379',
    tertiary: '#e5c07b',
    glow: '#61afef',
    description: 'El clásico de VS Code en azul aciano, violeta y verde salvia'
  },
  {
    id: 'palenight',
    name: 'Palenight',
    group: 'VS Code Themes & Icons',
    style: 'horizon',
    bg: '#292d3e',
    stroke: '#c792ea',
    accent: '#82aaff',
    secondary: '#ffcb6b',
    tertiary: '#89ddff',
    glow: '#c792ea',
    description: 'Elegancia Material Palenight en amatista, azul suave y ámbar'
  },
  {
    id: 'tokyonight',
    name: 'Tokyo Night',
    group: 'VS Code Themes & Icons',
    style: 'neon',
    bg: '#1a1b26',
    stroke: '#bb9af7',
    accent: '#7dcfff',
    secondary: '#f7768e',
    tertiary: '#9ece6a',
    glow: '#bb9af7',
    description: 'Luces nocturnas de Tokio en violeta, cian y coral neón'
  }
];

export const vscodeActionCatalog = [
  ...vscodeActionExtras,
  ...vscodeCatalog
];

export const vscodeIconMeta = vscodeCatalog.map((spec) => ({
  id: spec.id,
  name: spec.name,
  group: spec.group,
  styleFamily: spec.style
}));
