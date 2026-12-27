/**
 * Recoloca hojas de estilo ya aplicadas.
 * En desarrollo el CSS vive en <style>; en producción, en <link rel="stylesheet">.
 */

export function listStylesheetNodes(doc) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return [];
  return [...doc.querySelectorAll('style, link[rel="stylesheet"]')];
}

export function stylesheetText(node) {
  if (!node) return '';
  const tag = String(node.tagName || '').toUpperCase();
  if (tag === 'STYLE') return node.textContent || '';
  if (tag !== 'LINK') return '';

  const href = typeof node.getAttribute === 'function' ? (node.getAttribute('href') || '') : '';
  let rules = '';
  try {
    const sheet = node.sheet;
    if (sheet && sheet.cssRules) {
      rules = Array.from(sheet.cssRules, (rule) => rule.cssText || '').join('\n');
    }
  } catch (_) {
    // La hoja todavía no se puede leer; el href basta si el nombre del chunk es estable.
  }
  return `${href}\n${rules}`;
}

function isSharedTreeThemeSheet(text) {
  // Sidebar todavía importa la hoja común, y en producción puede ir dentro de main.css.
  // Esa hoja inicial también pinta la barra de estado; no hay que moverla entera.
  return text.includes('--_row-h')
    && text.includes('.sidebar-tree .p-tree-toggler')
    && !text.includes('.status-bar');
}

function isTreeThemeSheet(text) {
  return text.includes('/* tree-theme:')
    || text.includes('.sidebar-tree.tree-theme-')
    || text.includes('.tree-preview-container.tree-theme-')
    || /tree-themes_[A-Za-z][A-Za-z0-9]*_css/.test(text);
}

function isProtocolTreeThemeSheet(text) {
  return text.includes('tree-theme: protocol')
    || text.includes('.tree-theme-protocol')
    || text.includes('tree-themes_protocol_css');
}

function sheetTouchesTree(text) {
  return text.includes('sidebar-tree')
    || text.includes('tree-theme')
    || text.includes('p-treenode')
    || text.includes('tree-preview-container');
}

function alreadyPinned(nodes, desired, texts) {
  if (!desired.length) return true;
  let last = -1;
  for (const node of desired) {
    const index = nodes.indexOf(node);
    if (index <= last) return false;
    last = index;
  }
  // Un <style> posterior sin reglas del árbol no cambia el tema. Mover el <link>
  // para dejarlo el último sí provoca un parpadeo.
  const desiredSet = new Set(desired);
  for (let index = nodes.indexOf(desired[0]) + 1; index < nodes.length; index += 1) {
    const node = nodes[index];
    if (desiredSet.has(node)) continue;
    if (sheetTouchesTree(texts.get(node) || '')) return false;
  }
  return true;
}

function moveStylesheetsToEnd(doc, desired) {
  if (!desired.length) return;
  const nodes = listStylesheetNodes(doc);
  const texts = new Map(nodes.map((node) => [node, stylesheetText(node)]));
  if (alreadyPinned(nodes, desired, texts)) return;
  desired.forEach((node) => doc.head.appendChild(node));
}

export function pinTreeThemeCssOrder(doc) {
  if (!doc || !doc.head || typeof doc.head.appendChild !== 'function') return;
  const nodes = listStylesheetNodes(doc);
  const texts = new Map(nodes.map((node) => [node, stylesheetText(node)]));
  const shared = nodes.find((node) => isSharedTreeThemeSheet(texts.get(node)));
  const themes = nodes
    .filter((node) => node !== shared && isTreeThemeSheet(texts.get(node)))
    .sort((a, b) => Number(isProtocolTreeThemeSheet(texts.get(a))) - Number(isProtocolTreeThemeSheet(texts.get(b))));
  moveStylesheetsToEnd(doc, shared ? [shared, ...themes] : themes);
}

export function orderAnimationCssMarkers(markers, doc) {
  if (!doc || !doc.head || typeof doc.head.appendChild !== 'function') return;
  const nodes = listStylesheetNodes(doc);
  const desired = [];
  for (const marker of markers) {
    const tag = nodes.find((node) => stylesheetText(node).includes(marker));
    if (tag && !desired.includes(tag)) desired.push(tag);
  }
  moveStylesheetsToEnd(doc, desired);
}
