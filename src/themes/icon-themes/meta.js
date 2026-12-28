/** Lightweight icon-theme catalog (no SVG). */
import { futuristIconMeta } from './futurist-catalog';
import { ghostIconMeta } from './ghost-catalog';
import { vscodeIconMeta } from './vscode-catalog';
import { hqIconMeta } from './hq-catalog';

const baseIconThemeMeta = [
  {
    "id": "cyberpunk",
    "name": "Cyberpunk"
  },
  {
    "id": "material",
    "name": "Material"
  },
  {
    "id": "fluent",
    "name": "Fluent"
  },
  {
    "id": "linea",
    "name": "Linea"
  },
  {
    "id": "nord",
    "name": "Nord"
  },
  {
    "id": "dracula",
    "name": "Dracula"
  },
  {
    "id": "solarized",
    "name": "Solarized"
  },
  {
    "id": "vscode",
    "name": "VS Code"
  },
  {
    "id": "atom",
    "name": "Atom"
  },
  {
    "id": "monokai",
    "name": "Monokai"
  },
  {
    "id": "onedark",
    "name": "One Dark"
  },
  {
    "id": "gruvbox",
    "name": "Gruvbox"
  },
  {
    "id": "tokyonight",
    "name": "Tokyo Night"
  },
  {
    "id": "palenight",
    "name": "Palenight"
  },
  {
    "id": "minimal",
    "name": "Minimal"
  },
  {
    "id": "synthwave",
    "name": "Synthwave"
  },
  {
    "id": "nodetermBasic",
    "name": "Nodeterm Basic"
  },
  {
    "id": "retroGaming",
    "name": "Retro Gaming"
  },
  {
    "id": "corporate",
    "name": "Corporate"
  },
  {
    "id": "nature",
    "name": "Nature"
  },
  {
    "id": "space",
    "name": "Space"
  },
  {
    "id": "ocean",
    "name": "Ocean"
  },
  {
    "id": "fire",
    "name": "Fire"
  },
  {
    "id": "ice",
    "name": "Ice"
  },
  {
    "id": "forest",
    "name": "Forest"
  },
  {
    "id": "sunset",
    "name": "Sunset"
  },
  {
    "id": "matrix",
    "name": "Matrix"
  },
  {
    "id": "neon",
    "name": "Neon"
  },
  {
    "id": "gradient",
    "name": "Gradient"
  },
  {
    "id": "rainbow",
    "name": "Rainbow"
  },
  {
    "id": "metallic",
    "name": "Metallic"
  },
  {
    "id": "holographic",
    "name": "Holographic"
  },
  {
    "id": "glitch",
    "name": "Glitch"
  },
  {
    "id": "vaporwave",
    "name": "Vaporwave"
  },
  {
    "id": "glass",
    "name": "Glass"
  },
  {
    "id": "acrylic",
    "name": "Acrylic"
  },
  {
    "id": "neumorphic",
    "name": "Neumórfico"
  },
  {
    "id": "glassmorphism",
    "name": "Glassmorphism"
  },
  {
    "id": "neon_glow",
    "name": "Neon Glow"
  },
  {
    "id": "cupertino",
    "name": "Cupertino"
  },
  {
    "id": "cyber_blue",
    "name": "Cyber Blue"
  },
  {
    "id": "aurora",
    "name": "Aurora Borealis"
  },
  {
    "id": "ghost_ui",
    "name": "Ghost UI"
  },
  {
    "id": "neon_matrix",
    "name": "Neon Matrix"
  },
  {
    "id": "obsidian_glass",
    "name": "Obsidian Glass"
  },
  {
    "id": "crimson_tech",
    "name": "Crimson Tech"
  }
];

const ghostAnchor = baseIconThemeMeta.findIndex((theme) => theme.id === 'ghost_ui');
const iconThemesBeforeGhostVariants = ghostAnchor === -1
  ? baseIconThemeMeta
  : baseIconThemeMeta.slice(0, ghostAnchor + 1);
const iconThemesAfterGhostVariants = ghostAnchor === -1
  ? []
  : baseIconThemeMeta.slice(ghostAnchor + 1);

export const iconThemeMeta = [
  ...hqIconMeta,
  ...iconThemesBeforeGhostVariants,
  ...ghostIconMeta,
  ...iconThemesAfterGhostVariants,
  ...vscodeIconMeta,
  ...futuristIconMeta
];

export const iconThemeIds = iconThemeMeta.map((t) => t.id);

export const visibleIconThemeMeta = iconThemeMeta.filter((t) => !t.hidden);

export const iconThemeOptions = visibleIconThemeMeta.map((t) => ({
  label: t.name,
  value: t.id,
  group: t.group || 'Catálogo actual'
}));

export function buildGroupedThemeOptions(meta, fallbackGroup = 'Catálogo actual') {
  const order = [];
  const buckets = new Map();
  meta.forEach((item) => {
    if (item.hidden) return;
    const group = item.group || fallbackGroup;
    if (!buckets.has(group)) {
      buckets.set(group, []);
      order.push(group);
    }
    buckets.get(group).push({
      label: item.name,
      value: item.id,
      description: item.description || '',
      group
    });
  });
  return order.map((group) => ({ label: group, items: buckets.get(group) }));
}

export const iconThemeGroupedOptions = buildGroupedThemeOptions(iconThemeMeta);
