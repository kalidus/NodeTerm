/**
 * One-shot generator: download a small SVG subset and emit HQ icon packs.
 * Usage: node scripts/generate-hq-icon-packs.js
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

const ROOT = path.resolve(__dirname, '..');
const TREE_DIR = path.join(ROOT, 'src/themes/icon-themes');
const ACTION_DIR = path.join(ROOT, 'src/themes/session-action-icons');

const ATTR_MAP = {
  class: 'className',
  'stroke-width': 'strokeWidth',
  'stroke-linecap': 'strokeLinecap',
  'stroke-linejoin': 'strokeLinejoin',
  'stroke-miterlimit': 'strokeMiterlimit',
  'stroke-dasharray': 'strokeDasharray',
  'stroke-opacity': 'strokeOpacity',
  'fill-rule': 'fillRule',
  'clip-rule': 'clipRule',
  'fill-opacity': 'fillOpacity',
  'clip-path': 'clipPath',
  'stop-color': 'stopColor',
  'stop-opacity': 'stopOpacity',
  'font-size': 'fontSize',
  'font-family': 'fontFamily',
  'xlink:href': 'xlinkHref',
  'mask-type': 'maskType',
  'mask-units': 'maskUnits',
  'mask-content-units': 'maskContentUnits'
};

const fetchCache = new Map();

function fetchText(url) {
  if (fetchCache.has(url)) return fetchCache.get(url);
  const pending = fetchTextUncached(url);
  fetchCache.set(url, pending);
  return pending;
}

function fetchTextUncached(url) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https') ? https : http;
    const req = lib.get(url, { headers: { 'User-Agent': 'NodeTerm-hq-icons' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const next = new URL(res.headers.location, url).toString();
        res.resume();
        fetchText(next).then(resolve, reject);
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`${res.statusCode} ${url}`));
        return;
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    });
    req.on('error', reject);
  });
}

function camelAttrs(markup) {
  return markup.replace(/\s([:@A-Za-z_][\w:.-]*)=/g, (full, name) => {
    const mapped = ATTR_MAP[name] || name;
    return ` ${mapped}=`;
  });
}

function rootAttr(svgOpen, name) {
  const match = svgOpen.match(new RegExp(`\\s${name}="([^"]*)"`, 'i'));
  return match ? match[1] : null;
}

function cssStyleToJsx(markup) {
  return markup.replace(/\sstyle="([^"]*)"/g, (_, css) => {
    const entries = css.split(';').map((part) => part.trim()).filter(Boolean).map((part) => {
      const idx = part.indexOf(':');
      if (idx === -1) return null;
      const key = part.slice(0, idx).trim().replace(/-([a-z])/g, (_m, c) => c.toUpperCase());
      const value = part.slice(idx + 1).trim().replace(/'/g, "\\'");
      return `${key}: '${value}'`;
    }).filter(Boolean);
    return entries.length ? ` style={{${entries.join(', ')}}}` : '';
  });
}

function uniquifyIds(markup, prefix) {
  if (!prefix) return markup;
  const ids = [...markup.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
  let next = markup;
  ids.forEach((id) => {
    const unique = `${prefix}-${id}`.replace(/[^A-Za-z0-9_-]/g, '-');
    next = next.split(`id="${id}"`).join(`id="${unique}"`);
    next = next.split(`url(#${id})`).join(`url(#${unique})`);
    next = next.split(`href="#${id}"`).join(`href="#${unique}"`);
    next = next.split(`xlinkHref="#${id}"`).join(`xlinkHref="#${unique}"`);
  });
  return next;
}

function isWashedOutHex(hex) {
  if (!hex || hex[0] !== '#') return false;
  let h = hex.slice(1);
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (h.length < 6) return false;
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lum = 0.2126 * r * 255 + 0.7152 * g * 255 + 0.0722 * b * 255;
  const sat = max === 0 ? 0 : (max - min) / max;
  return (lum > 160 && sat < 0.20) || lum > 220;
}

function svgToJsx(svgText, { recolor, idPrefix } = {}) {
  let svg = svgText.replace(/<!--[\s\S]*?-->/g, '').trim();
  const openMatch = svg.match(/<svg\b[^>]*>/i);
  const innerMatch = svg.match(/<svg\b[^>]*>([\s\S]*)<\/svg>/i);
  if (!openMatch || !innerMatch) throw new Error('SVG root not found');
  const open = openMatch[0];
  const viewBox = rootAttr(open, 'viewBox') || '0 0 24 24';
  let fill = rootAttr(open, 'fill');
  let stroke = rootAttr(open, 'stroke');
  const strokeWidth = rootAttr(open, 'stroke-width');
  const strokeLinecap = rootAttr(open, 'stroke-linecap');
  const strokeLinejoin = rootAttr(open, 'stroke-linejoin');
  let inner = innerMatch[1].trim();
  inner = cssStyleToJsx(inner);
  inner = camelAttrs(inner);
  inner = inner.replace(/\sxmlns(:\w+)?="[^"]*"/g, '');
  inner = uniquifyIds(inner, idPrefix);
  if (recolor === 'currentColor') {
    inner = inner.replace(/#(?:[0-9a-fA-F]{3,8})\b/g, 'currentColor');
    if (fill && fill !== 'none') fill = 'currentColor';
    if (stroke && stroke !== 'none') stroke = 'currentColor';
  }
  if (recolor === 'mochaContrast') {
    inner = inner.replace(/#(?:[0-9a-fA-F]{3,8})\b/g, (hex) => (isWashedOutHex(hex) ? 'currentColor' : hex));
    if (fill && fill !== 'none' && isWashedOutHex(fill)) fill = 'currentColor';
    if (stroke && stroke !== 'none' && isWashedOutHex(stroke)) stroke = 'currentColor';
  }
  const attrs = [
    'width="20"',
    'height="20"',
    `viewBox="${viewBox}"`,
    `fill="${fill || 'none'}"`,
    stroke ? `stroke="${stroke}"` : null,
    strokeWidth ? `strokeWidth="${strokeWidth}"` : null,
    strokeLinecap ? `strokeLinecap="${strokeLinecap}"` : null,
    strokeLinejoin ? `strokeLinejoin="${strokeLinejoin}"` : null,
    'aria-hidden="true"'
  ].filter(Boolean).join(' ');
  return `<svg ${attrs}>${inner}</svg>`;
}

function fallbackSvg(kind, style) {
  const stroke = style.stroke;
  const fill = style.fill || 'none';
  const sw = style.strokeWidth || 1.75;
  const common = `fill="${fill}" stroke="${stroke}" strokeWidth="${sw}" strokeLinecap="round" strokeLinejoin="round"`;
  const paths = {
    upload: `<path d="M12 16V5.5M8.2 9.2L12 5.5l3.8 3.7" ${common} /><path d="M5.5 18.5h13" ${common} />`,
    download: `<path d="M12 5.5V16M8.2 12.3L12 16l3.8-3.7" ${common} /><path d="M5.5 18.5h13" ${common} />`,
    star: `<path d="M12 3.4l2.3 5 5.5.8-4 3.8.9 5.5L12 16.2 7.3 18.7l.9-5.5-4-3.8 5.5-.8L12 3.4z" ${common} />`,
    plus: `<path d="M12 6.5v11M6.5 12h11" ${common} />`,
    filePlus: `<path d="M14 3.5H7.5A1.5 1.5 0 0 0 6 5v14a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 18 19V8.5L14 3.5z" ${common} /><path d="M14 3.5V8h4.5M12 12.2v5M9.5 14.7h5" ${common} />`,
    folderPlus: `<path d="M3.5 8.2A1.7 1.7 0 0 1 5.2 6.5h4.1l1.7 1.7h7.8A1.7 1.7 0 0 1 20.5 9.9v8.4a1.7 1.7 0 0 1-1.7 1.7H5.2A1.7 1.7 0 0 1 3.5 18.3V8.2z" ${common} /><path d="M12 11.2v5M9.5 13.7h5" ${common} />`,
    grid: `<rect x="4" y="4" width="6.5" height="6.5" rx="1.4" ${common} /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.4" ${common} /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.4" ${common} /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.4" ${common} />`,
    chevronLeft: `<path d="M14.5 6.5L8.8 12l5.7 5.5" ${common} />`,
    chevronRight: `<path d="M9.5 6.5L15.2 12 9.5 17.5" ${common} />`,
    menu: `<path d="M5 8h14M5 12h14M5 16h14" ${common} />`,
    expandAll: `<path d="M7.5 10.2L12 14.6l4.5-4.4" ${common} /><path d="M7.5 6.4L12 10.8l4.5-4.4" ${common} opacity="0.45" />`,
    collapseAll: `<path d="M7.5 13.8L12 9.4l4.5 4.4" ${common} /><path d="M7.5 17.6L12 13.2l4.5 4.4" ${common} opacity="0.45" />`,
    settings: `<circle cx="12" cy="12" r="3.1" ${common} /><path d="M12 4.2v1.8M12 18v1.8M4.2 12h1.8M18 12h1.8M6.3 6.3l1.3 1.3M16.4 16.4l1.3 1.3M6.3 17.7l1.3-1.3M16.4 7.6l1.3-1.3" ${common} />`,
    folderOpen: `<path d="M3.4 8.1V5.8A1.6 1.6 0 0 1 5 4.2h4.1L11.4 6.5h7.6A1.6 1.6 0 0 1 20.6 8.1V9.4" ${common} /><path d="M3.5 10.1h17.2l-2.1 8.2a1.5 1.5 0 0 1-1.5 1.1H5.3A1.6 1.6 0 0 1 3.7 17.6L3.5 10.1z" ${common} />`,
    tree: `<circle cx="12" cy="5.6" r="1.7" ${common} /><circle cx="6.4" cy="18.2" r="1.7" ${common} /><circle cx="17.6" cy="18.2" r="1.7" ${common} /><path d="M12 7.4v4.2M12 11.6H6.4v4.6M12 11.6h5.6v4.6" ${common} />`,
    server: `<rect x="4" y="4" width="16" height="5" rx="1.3" ${common} /><rect x="4" y="10" width="16" height="5" rx="1.3" ${common} /><rect x="4" y="16" width="16" height="4.5" rx="1.3" ${common} />`,
    shield: `<path d="M12 3.2L5.2 5.8v5.6c0 4.7 3 8.4 6.8 9.6 3.8-1.2 6.8-4.9 6.8-9.6V5.8L12 3.2z" ${common} />`,
    wrench: `<path d="M14.6 6.4a1 1 0 0 0 0 1.4l1.5 1.5a1 1 0 0 0 1.4 0l3.3-3.3a5.4 5.4 0 0 1-7.2 7.2l-6.4 6.4a1.9 1.9 0 0 1-2.7-2.7l6.4-6.4a5.4 5.4 0 0 1 7.2-7.2L14.6 6.4z" ${common} />`
  };
  if (!paths[kind]) throw new Error(`missing fallback ${kind}`);
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">${paths[kind]}</svg>`;
}

const PACKS = [
  {
    id: 'lucideNative',
    name: 'Lucide',
    description: 'Iconos oficiales Lucide, el mismo trazo que Ajustes',
    recolor: null,
    urls: {
      folder: 'https://unpkg.com/lucide-static@1.96.0/icons/folder.svg',
      folderOpen: 'https://unpkg.com/lucide-static@1.96.0/icons/folder-open.svg',
      ssh: 'https://unpkg.com/lucide-static@1.96.0/icons/square-terminal.svg',
      rdp: 'https://unpkg.com/lucide-static@1.96.0/icons/monitor.svg',
      vnc: 'https://unpkg.com/lucide-static@1.96.0/icons/screen-share.svg',
      file: 'https://unpkg.com/lucide-static@1.96.0/icons/file.svg',
      sftp: 'https://unpkg.com/lucide-static@1.96.0/icons/file-lock.svg',
      ftp: 'https://unpkg.com/lucide-static@1.96.0/icons/file-up.svg',
      scp: 'https://unpkg.com/lucide-static@1.96.0/icons/file-symlink.svg',
      password: 'https://unpkg.com/lucide-static@1.96.0/icons/key-round.svg',
      'ssh-tunnel': 'https://unpkg.com/lucide-static@1.96.0/icons/cable.svg',
      connections: 'https://unpkg.com/lucide-static@1.96.0/icons/server.svg',
      passwords: 'https://unpkg.com/lucide-static@1.96.0/icons/shield.svg',
      documents: 'https://unpkg.com/lucide-static@1.96.0/icons/file-text.svg',
      favorites: 'https://unpkg.com/lucide-static@1.96.0/icons/star.svg',
      tools: 'https://unpkg.com/lucide-static@1.96.0/icons/wrench.svg',
      newConnection: 'https://unpkg.com/lucide-static@1.96.0/icons/circle-plus.svg',
      newDocument: 'https://unpkg.com/lucide-static@1.96.0/icons/file-plus.svg',
      newFolder: 'https://unpkg.com/lucide-static@1.96.0/icons/folder-plus.svg',
      newGroup: 'https://unpkg.com/lucide-static@1.96.0/icons/layout-grid.svg',
      passwordManager: 'https://unpkg.com/lucide-static@1.96.0/icons/key-round.svg',
      collapseLeft: 'https://unpkg.com/lucide-static@1.96.0/icons/chevron-left.svg',
      expandRight: 'https://unpkg.com/lucide-static@1.96.0/icons/chevron-right.svg',
      menu: 'https://unpkg.com/lucide-static@1.96.0/icons/menu.svg',
      expandAll: 'https://unpkg.com/lucide-static@1.96.0/icons/chevrons-up-down.svg',
      collapseAll: 'https://unpkg.com/lucide-static@1.96.0/icons/chevrons-down-up.svg',
      settings: 'https://unpkg.com/lucide-static@1.96.0/icons/settings.svg',
      treeTheme: 'https://unpkg.com/lucide-static@1.96.0/icons/list-tree.svg'
    }
  },
  {
    id: 'phosphorDuotone',
    name: 'Phosphor Duotone',
    description: 'Phosphor en duotono, dos capas y formas redondeadas',
    recolor: null,
    urls: {
      folder: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/folder-duotone.svg',
      folderOpen: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/folder-open-duotone.svg',
      ssh: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/terminal-duotone.svg',
      rdp: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/desktop-duotone.svg',
      vnc: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/monitor-duotone.svg',
      file: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/file-duotone.svg',
      sftp: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/file-lock-duotone.svg',
      ftp: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/file-arrow-up-duotone.svg',
      scp: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/file-arrow-down-duotone.svg',
      password: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/key-duotone.svg',
      'ssh-tunnel': 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/plugs-connected-duotone.svg',
      connections: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/hard-drives-duotone.svg',
      passwords: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/shield-duotone.svg',
      documents: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/file-text-duotone.svg',
      favorites: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/star-duotone.svg',
      tools: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/wrench-duotone.svg',
      newConnection: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/plus-circle-duotone.svg',
      newDocument: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/file-plus-duotone.svg',
      newFolder: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/folder-plus-duotone.svg',
      newGroup: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/squares-four-duotone.svg',
      passwordManager: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/key-duotone.svg',
      collapseLeft: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/caret-left-duotone.svg',
      expandRight: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/caret-right-duotone.svg',
      menu: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/list-duotone.svg',
      expandAll: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/caret-double-up-duotone.svg',
      collapseAll: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/caret-double-down-duotone.svg',
      settings: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/gear-duotone.svg',
      treeTheme: 'https://unpkg.com/@phosphor-icons/core@2.1.1/assets/duotone/tree-structure-duotone.svg'
    }
  },
  {
    id: 'fluentSystem',
    name: 'Fluent System',
    description: 'Fluent UI System Icons de Microsoft',
    recolor: 'currentColor',
    urls: {
      folder: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Folder/SVG/ic_fluent_folder_24_regular.svg',
      folderOpen: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Folder%20Open/SVG/ic_fluent_folder_open_24_regular.svg',
      ssh: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Window%20Console/SVG/ic_fluent_window_console_20_regular.svg',
      rdp: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Desktop/SVG/ic_fluent_desktop_24_regular.svg',
      vnc: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Desktop%20Pulse/SVG/ic_fluent_desktop_pulse_24_regular.svg',
      file: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Document/SVG/ic_fluent_document_24_regular.svg',
      sftp: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Document%20Lock/SVG/ic_fluent_document_lock_24_regular.svg',
      ftp: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Document%20Arrow%20Up/SVG/ic_fluent_document_arrow_up_24_regular.svg',
      scp: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Arrow%20Upload/SVG/ic_fluent_arrow_upload_24_regular.svg',
      password: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Key/SVG/ic_fluent_key_24_regular.svg',
      'ssh-tunnel': 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Plug%20Connected/SVG/ic_fluent_plug_connected_24_regular.svg',
      connections: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Server/SVG/ic_fluent_server_24_regular.svg',
      passwords: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Shield/SVG/ic_fluent_shield_24_regular.svg',
      documents: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Document%20Text/SVG/ic_fluent_document_text_24_regular.svg',
      favorites: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Star/SVG/ic_fluent_star_24_regular.svg',
      tools: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Wrench/SVG/ic_fluent_wrench_24_regular.svg',
      newConnection: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Add/SVG/ic_fluent_add_24_regular.svg',
      newDocument: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Document%20Add/SVG/ic_fluent_document_add_24_regular.svg',
      newFolder: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Folder%20Add/SVG/ic_fluent_folder_add_24_regular.svg',
      newGroup: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Apps/SVG/ic_fluent_apps_24_regular.svg',
      passwordManager: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Key/SVG/ic_fluent_key_24_regular.svg',
      collapseLeft: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Chevron%20Left/SVG/ic_fluent_chevron_left_24_regular.svg',
      expandRight: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Chevron%20Right/SVG/ic_fluent_chevron_right_24_regular.svg',
      menu: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Navigation/SVG/ic_fluent_navigation_24_regular.svg',
      expandAll: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Chevron%20Up/SVG/ic_fluent_chevron_up_24_regular.svg',
      collapseAll: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Chevron%20Down/SVG/ic_fluent_chevron_down_24_regular.svg',
      settings: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Settings/SVG/ic_fluent_settings_24_regular.svg',
      treeTheme: 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/Apps/SVG/ic_fluent_apps_24_regular.svg'
    }
  },
  {
    id: 'materialIcons',
    name: 'Material Icons',
    description: 'Material Icon Theme de VS Code, nítido a 16 px',
    recolor: null,
    fallbackStyle: { stroke: 'currentColor', fill: 'none', strokeWidth: 1.4 },
    urls: {
      folder: 'https://cdn.jsdelivr.net/npm/material-icon-theme@latest/icons/folder.svg',
      folderOpen: 'https://cdn.jsdelivr.net/npm/material-icon-theme@latest/icons/folder-open.svg',
      ssh: 'https://cdn.jsdelivr.net/npm/material-icon-theme@latest/icons/console.svg',
      rdp: 'https://cdn.jsdelivr.net/npm/material-icon-theme@latest/icons/powershell.svg',
      vnc: 'https://cdn.jsdelivr.net/npm/material-icon-theme@latest/icons/folder-windows.svg',
      file: 'https://cdn.jsdelivr.net/npm/material-icon-theme@latest/icons/document.svg',
      sftp: 'https://cdn.jsdelivr.net/npm/material-icon-theme@latest/icons/lock.svg',
      ftp: 'https://cdn.jsdelivr.net/npm/material-icon-theme@latest/icons/certificate.svg',
      scp: 'https://cdn.jsdelivr.net/npm/material-icon-theme@latest/icons/key.svg',
      password: 'https://cdn.jsdelivr.net/npm/material-icon-theme@latest/icons/key.svg',
      'ssh-tunnel': 'https://cdn.jsdelivr.net/npm/material-icon-theme@latest/icons/database.svg',
      connections: 'https://cdn.jsdelivr.net/npm/material-icon-theme@latest/icons/database.svg',
      passwords: 'https://cdn.jsdelivr.net/npm/material-icon-theme@latest/icons/lock.svg',
      documents: 'https://cdn.jsdelivr.net/npm/material-icon-theme@latest/icons/document.svg',
      favorites: { fallback: 'star' },
      tools: 'https://cdn.jsdelivr.net/npm/material-icon-theme@latest/icons/tune.svg',
      newConnection: { fallback: 'plus' },
      newDocument: { fallback: 'filePlus' },
      newFolder: 'https://cdn.jsdelivr.net/npm/material-icon-theme@latest/icons/folder.svg',
      newGroup: { fallback: 'grid' },
      passwordManager: 'https://cdn.jsdelivr.net/npm/material-icon-theme@latest/icons/key.svg',
      collapseLeft: { fallback: 'chevronLeft' },
      expandRight: { fallback: 'chevronRight' },
      menu: { fallback: 'menu' },
      expandAll: { fallback: 'expandAll' },
      collapseAll: { fallback: 'collapseAll' },
      settings: 'https://cdn.jsdelivr.net/npm/material-icon-theme@latest/icons/settings.svg',
      treeTheme: { fallback: 'tree' }
    }
  },
  {
    id: 'symbols',
    name: 'Symbols',
    description: 'Symbols monocromo, limpio para Studio y Mux',
    recolor: 'currentColor',
    fallbackStyle: { stroke: 'currentColor', fill: 'none', strokeWidth: 1.75 },
    urls: {
      folder: 'https://raw.githubusercontent.com/miguelsolorio/vscode-symbols/main/src/icons/folders/folder.svg',
      folderOpen: 'https://raw.githubusercontent.com/miguelsolorio/vscode-symbols/main/src/icons/folders/folder-open.svg',
      ssh: 'https://raw.githubusercontent.com/miguelsolorio/vscode-symbols/main/src/icons/files/shell.svg',
      rdp: 'https://raw.githubusercontent.com/miguelsolorio/vscode-symbols/main/src/icons/files/image.svg',
      vnc: 'https://raw.githubusercontent.com/miguelsolorio/vscode-symbols/main/src/icons/folders/folder-globe.svg',
      file: 'https://raw.githubusercontent.com/miguelsolorio/vscode-symbols/main/src/icons/files/document.svg',
      sftp: 'https://raw.githubusercontent.com/miguelsolorio/vscode-symbols/main/src/icons/files/lock.svg',
      ftp: { fallback: 'upload' },
      scp: { fallback: 'download' },
      password: 'https://raw.githubusercontent.com/miguelsolorio/vscode-symbols/main/src/icons/files/lock.svg',
      'ssh-tunnel': 'https://raw.githubusercontent.com/miguelsolorio/vscode-symbols/main/src/icons/files/database.svg',
      connections: 'https://raw.githubusercontent.com/miguelsolorio/vscode-symbols/main/src/icons/files/database.svg',
      passwords: 'https://raw.githubusercontent.com/miguelsolorio/vscode-symbols/main/src/icons/files/lock.svg',
      documents: 'https://raw.githubusercontent.com/miguelsolorio/vscode-symbols/main/src/icons/files/document.svg',
      favorites: { fallback: 'star' },
      tools: 'https://raw.githubusercontent.com/miguelsolorio/vscode-symbols/main/src/icons/files/gear.svg',
      newConnection: { fallback: 'plus' },
      newDocument: { fallback: 'filePlus' },
      newFolder: 'https://raw.githubusercontent.com/miguelsolorio/vscode-symbols/main/src/icons/folders/folder.svg',
      newGroup: { fallback: 'grid' },
      passwordManager: 'https://raw.githubusercontent.com/miguelsolorio/vscode-symbols/main/src/icons/files/lock.svg',
      collapseLeft: { fallback: 'chevronLeft' },
      expandRight: { fallback: 'chevronRight' },
      menu: { fallback: 'menu' },
      expandAll: { fallback: 'expandAll' },
      collapseAll: { fallback: 'collapseAll' },
      settings: 'https://raw.githubusercontent.com/miguelsolorio/vscode-symbols/main/src/icons/files/gear.svg',
      treeTheme: { fallback: 'tree' }
    }
  },
  {
    id: 'catppuccin',
    name: 'Catppuccin',
    description: 'Catppuccin Mocha, pastel para el preset Catppuccin',
    recolor: 'mochaContrast',
    fallbackStyle: { stroke: 'currentColor', fill: 'none', strokeWidth: 1.4 },
    urls: {
      folder: 'https://raw.githubusercontent.com/catppuccin/vscode-icons/v1.26.0/icons/mocha/_folder.svg',
      folderOpen: 'https://raw.githubusercontent.com/catppuccin/vscode-icons/v1.26.0/icons/mocha/_folder_open.svg',
      ssh: 'https://raw.githubusercontent.com/catppuccin/vscode-icons/v1.26.0/icons/mocha/bash.svg',
      rdp: 'https://raw.githubusercontent.com/catppuccin/vscode-icons/v1.26.0/icons/mocha/powershell.svg',
      vnc: 'https://raw.githubusercontent.com/catppuccin/vscode-icons/v1.26.0/icons/mocha/folder_connection.svg',
      file: 'https://raw.githubusercontent.com/catppuccin/vscode-icons/v1.26.0/icons/mocha/_file.svg',
      sftp: 'https://raw.githubusercontent.com/catppuccin/vscode-icons/v1.26.0/icons/mocha/lock.svg',
      ftp: { fallback: 'upload' },
      scp: { fallback: 'download' },
      password: 'https://raw.githubusercontent.com/catppuccin/vscode-icons/v1.26.0/icons/mocha/key.svg',
      'ssh-tunnel': 'https://raw.githubusercontent.com/catppuccin/vscode-icons/v1.26.0/icons/mocha/database.svg',
      connections: 'https://raw.githubusercontent.com/catppuccin/vscode-icons/v1.26.0/icons/mocha/database.svg',
      passwords: 'https://raw.githubusercontent.com/catppuccin/vscode-icons/v1.26.0/icons/mocha/lock.svg',
      documents: 'https://raw.githubusercontent.com/catppuccin/vscode-icons/v1.26.0/icons/mocha/_file.svg',
      favorites: { fallback: 'star' },
      tools: { fallback: 'wrench' },
      newConnection: { fallback: 'plus' },
      newDocument: { fallback: 'filePlus' },
      newFolder: 'https://raw.githubusercontent.com/catppuccin/vscode-icons/v1.26.0/icons/mocha/_folder.svg',
      newGroup: { fallback: 'grid' },
      passwordManager: 'https://raw.githubusercontent.com/catppuccin/vscode-icons/v1.26.0/icons/mocha/key.svg',
      collapseLeft: { fallback: 'chevronLeft' },
      expandRight: { fallback: 'chevronRight' },
      menu: { fallback: 'menu' },
      expandAll: { fallback: 'expandAll' },
      collapseAll: { fallback: 'collapseAll' },
      settings: { fallback: 'settings' },
      treeTheme: { fallback: 'tree' }
    }
  },
  {
    id: 'tabler',
    name: 'Tabler',
    description: 'Tabler Icons, trazo 2 px y mucha cobertura de sistema',
    recolor: null,
    urls: {
      folder: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/folder.svg',
      folderOpen: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/folder-open.svg',
      ssh: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/terminal-2.svg',
      rdp: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/device-desktop.svg',
      vnc: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/screen-share.svg',
      file: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/file.svg',
      sftp: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/file-lock.svg',
      ftp: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/file-upload.svg',
      scp: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/file-download.svg',
      password: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/key.svg',
      'ssh-tunnel': 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/plug-connected.svg',
      connections: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/server.svg',
      passwords: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/shield.svg',
      documents: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/file-text.svg',
      favorites: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/star.svg',
      tools: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/tool.svg',
      newConnection: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/plus.svg',
      newDocument: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/file-plus.svg',
      newFolder: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/folder-plus.svg',
      newGroup: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/layout-grid.svg',
      passwordManager: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/key.svg',
      collapseLeft: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/chevron-left.svg',
      expandRight: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/chevron-right.svg',
      menu: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/menu-2.svg',
      expandAll: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/chevrons-up.svg',
      collapseAll: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/chevrons-down.svg',
      settings: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/settings.svg',
      treeTheme: 'https://unpkg.com/@tabler/icons@3.62.0/icons/outline/binary-tree.svg'
    }
  },
  {
    id: 'iconoir',
    name: 'Iconoir',
    description: 'Iconoir, trazo 1.5 px, más calmado para Atelier',
    recolor: null,
    fallbackStyle: { stroke: 'currentColor', fill: 'none', strokeWidth: 1.5 },
    urls: {
      folder: 'https://unpkg.com/iconoir@7.12.2/icons/regular/folder.svg',
      folderOpen: { fallback: 'folderOpen' },
      ssh: 'https://unpkg.com/iconoir@7.12.2/icons/regular/terminal.svg',
      rdp: 'https://unpkg.com/iconoir@7.12.2/icons/regular/computer.svg',
      vnc: 'https://unpkg.com/iconoir@7.12.2/icons/regular/pc-check.svg',
      file: 'https://unpkg.com/iconoir@7.12.2/icons/regular/page.svg',
      sftp: 'https://unpkg.com/iconoir@7.12.2/icons/regular/lock.svg',
      ftp: 'https://unpkg.com/iconoir@7.12.2/icons/regular/upload.svg',
      scp: 'https://unpkg.com/iconoir@7.12.2/icons/regular/download.svg',
      password: 'https://unpkg.com/iconoir@7.12.2/icons/regular/key.svg',
      'ssh-tunnel': 'https://unpkg.com/iconoir@7.12.2/icons/regular/network.svg',
      connections: 'https://unpkg.com/iconoir@7.12.2/icons/regular/server.svg',
      passwords: 'https://unpkg.com/iconoir@7.12.2/icons/regular/shield.svg',
      documents: 'https://unpkg.com/iconoir@7.12.2/icons/regular/journal.svg',
      favorites: 'https://unpkg.com/iconoir@7.12.2/icons/regular/star.svg',
      tools: 'https://unpkg.com/iconoir@7.12.2/icons/regular/wrench.svg',
      newConnection: 'https://unpkg.com/iconoir@7.12.2/icons/regular/plus-circle.svg',
      newDocument: 'https://unpkg.com/iconoir@7.12.2/icons/regular/page-plus.svg',
      newFolder: 'https://unpkg.com/iconoir@7.12.2/icons/regular/folder-plus.svg',
      newGroup: 'https://unpkg.com/iconoir@7.12.2/icons/regular/view-grid.svg',
      passwordManager: 'https://unpkg.com/iconoir@7.12.2/icons/regular/key.svg',
      collapseLeft: 'https://unpkg.com/iconoir@7.12.2/icons/regular/nav-arrow-left.svg',
      expandRight: 'https://unpkg.com/iconoir@7.12.2/icons/regular/nav-arrow-right.svg',
      menu: 'https://unpkg.com/iconoir@7.12.2/icons/regular/menu.svg',
      expandAll: 'https://unpkg.com/iconoir@7.12.2/icons/regular/expand-lines.svg',
      collapseAll: 'https://unpkg.com/iconoir@7.12.2/icons/regular/collapse.svg',
      settings: 'https://unpkg.com/iconoir@7.12.2/icons/regular/settings.svg',
      treeTheme: 'https://unpkg.com/iconoir@7.12.2/icons/regular/tree.svg'
    }
  }
];

const TREE_KEYS = ['folder', 'folderOpen', 'ssh', 'rdp', 'vnc', 'file', 'sftp', 'ftp', 'scp', 'password', 'ssh-tunnel'];
const RAIL_KEYS = ['connections', 'passwords', 'documents', 'favorites', 'tools'];
const ACTION_KEYS = ['newConnection', 'newDocument', 'newFolder', 'newGroup', 'passwordManager', 'collapseLeft', 'expandRight', 'menu', 'expandAll', 'collapseAll', 'settings', 'treeTheme'];

async function resolveIcon(pack, key) {
  const spec = pack.urls[key];
  if (!spec) throw new Error(`${pack.id} missing ${key}`);
  if (typeof spec === 'object' && spec.fallback) {
    return fallbackSvg(spec.fallback, pack.fallbackStyle || { stroke: 'currentColor' });
  }
  const svg = await fetchText(spec);
  return svgToJsx(svg, { recolor: pack.recolor, idPrefix: `${pack.id}-${key}` });
}

function writeTreeTheme(pack, icons) {
  const body = TREE_KEYS.map((key) => `    ${JSON.stringify(key)}: ${icons[key]}`).join(',\n');
  const src = `import React from 'react';\n\nconst theme = {\n  name: ${JSON.stringify(pack.name)},\n  icons: {\n${body}\n  }\n};\n\nexport default theme;\n`;
  fs.writeFileSync(path.join(TREE_DIR, `${pack.id}.js`), src);
}

function writeRail(packs, railIcons) {
  const blocks = packs.map((pack) => {
    const lines = RAIL_KEYS.map((key) => `    ${key}: ${railIcons[pack.id][key]}`).join(',\n');
    return `  ${pack.id}: {\n${lines}\n  }`;
  }).join(',\n');
  const src = `import React from 'react';\n\nexport const hqRailIcons = {\n${blocks}\n};\n`;
  fs.writeFileSync(path.join(ROOT, 'src/themes/hq-rail-icons.js'), src);
}

function writeActions(packs, actionIcons) {
  const blocks = packs.map((pack) => {
    const lines = ACTION_KEYS.map((key) => `      ${key}: ${actionIcons[pack.id][key]}`).join(',\n');
    return `  ${pack.id}: {\n    name: ${JSON.stringify(pack.name)},\n    description: ${JSON.stringify(pack.description)},\n    icons: {\n${lines}\n    }\n  }`;
  }).join(',\n');
  const src = `import React from 'react';\n\nexport const hqSessionActionIconThemes = {\n${blocks}\n};\n`;
  fs.writeFileSync(path.join(ACTION_DIR, 'hq-pack.js'), src);
}

function writeCatalog() {
  const catalog = PACKS.map((pack) => ({
    id: pack.id,
    name: pack.name,
    group: 'Alta calidad',
    description: pack.description
  }));
  const src = `/** Packs de alta calidad. Sin SVG, para el catálogo ligero. */\nexport const hqIconCatalog = ${JSON.stringify(catalog, null, 2)};\n\nexport const hqIconMeta = hqIconCatalog.map(({ id, name, group, description }) => ({ id, name, group, description }));\n\nexport const HQ_ICON_IDS = hqIconCatalog.map((item) => item.id);\n`;
  fs.writeFileSync(path.join(TREE_DIR, 'hq-catalog.js'), src);
}

async function main() {
  const railIcons = {};
  const actionIcons = {};
  for (const pack of PACKS) {
    const icons = {};
    const keys = [...TREE_KEYS, ...RAIL_KEYS, ...ACTION_KEYS];
    for (const key of keys) {
      icons[key] = await resolveIcon(pack, key);
    }
    writeTreeTheme(pack, icons);
    railIcons[pack.id] = icons;
    actionIcons[pack.id] = icons;
    console.log('generated', pack.id);
  }
  writeRail(PACKS, railIcons);
  writeActions(PACKS, actionIcons);
  writeCatalog();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
