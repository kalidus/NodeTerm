/** Packs de alta calidad. Sin SVG, para el catálogo ligero. */
export const hqIconCatalog = [
  {
    "id": "lucideNative",
    "name": "Lucide",
    "group": "Alta calidad",
    "description": "Iconos oficiales Lucide, el mismo trazo que Ajustes"
  },
  {
    "id": "phosphorDuotone",
    "name": "Phosphor Duotone",
    "group": "Alta calidad",
    "description": "Phosphor en duotono, dos capas y formas redondeadas"
  },
  {
    "id": "fluentSystem",
    "name": "Fluent System",
    "group": "Alta calidad",
    "description": "Fluent UI System Icons de Microsoft"
  },
  {
    "id": "materialIcons",
    "name": "Material Icons",
    "group": "Alta calidad",
    "description": "Material Icon Theme de VS Code, nítido a 16 px"
  },
  {
    "id": "symbols",
    "name": "Symbols",
    "group": "Alta calidad",
    "description": "Symbols monocromo, limpio para Studio y Mux"
  },
  {
    "id": "catppuccin",
    "name": "Catppuccin",
    "group": "Alta calidad",
    "description": "Catppuccin Mocha, pastel para el preset Catppuccin"
  },
  {
    "id": "tabler",
    "name": "Tabler",
    "group": "Alta calidad",
    "description": "Tabler Icons, trazo 2 px y mucha cobertura de sistema"
  },
  {
    "id": "iconoir",
    "name": "Iconoir",
    "group": "Alta calidad",
    "description": "Iconoir, trazo 1.5 px, más calmado para Atelier"
  }
];

export const hqIconMeta = hqIconCatalog.map(({ id, name, group, description }) => ({ id, name, group, description }));

export const HQ_ICON_IDS = hqIconCatalog.map((item) => item.id);
