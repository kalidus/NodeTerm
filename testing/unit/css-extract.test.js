const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');

function fakeDocument(nodes) {
  const head = {
    appendChild(node) {
      const index = nodes.indexOf(node);
      if (index >= 0) nodes.splice(index, 1);
      nodes.push(node);
      return node;
    }
  };
  return {
    head,
    querySelectorAll(selector) {
      if (selector !== 'style, link[rel="stylesheet"]') return [];
      return nodes;
    }
  };
}

function styleNode(text) {
  return { tagName: 'STYLE', textContent: text };
}

function linkNode(href, cssText) {
  return {
    tagName: 'LINK',
    getAttribute(name) {
      return name === 'href' ? href : null;
    },
    sheet: {
      cssRules: [{ cssText }]
    }
  };
}

describe('CSS de producción y orden de hojas', () => {
  it('deja style-loader en desarrollo y extrae el CSS solo en producción', () => {
    const createConfig = require('../../webpack.config.js');
    const dev = createConfig({}, { mode: 'development' });
    const prod = createConfig({}, { mode: 'production' });
    const devCss = dev.module.rules.find((rule) => String(rule.test) === String(/\.css$/));
    const prodCss = prod.module.rules.find((rule) => String(rule.test) === String(/\.css$/));

    assert.deepEqual(devCss.use, ['style-loader', 'css-loader']);
    assert.equal(prodCss.use[1], 'css-loader');
    assert.notEqual(prodCss.use[0], 'style-loader');
    assert.equal(dev.plugins.some((plugin) => plugin && plugin.constructor && plugin.constructor.name === 'MiniCssExtractPlugin'), false);
    assert.equal(prod.plugins.some((plugin) => plugin && plugin.constructor && plugin.constructor.name === 'MiniCssExtractPlugin'), true);

    const extract = prod.plugins.find((plugin) => plugin && plugin.constructor && plugin.constructor.name === 'MiniCssExtractPlugin');
    assert.equal(extract.options.filename, '[name].css');
    assert.equal(extract.options.chunkFilename, '[name].css');
  });

  it('recoloca el árbol y las animaciones también cuando la hoja es un link', async () => {
    const { pinTreeThemeCssOrder, orderAnimationCssMarkers } = await import('../../src/utils/cssSheetOrder.js');

    const sharedStyle = styleNode('.sidebar-tree { --_row-h: 22px; } .sidebar-tree .p-tree-toggler { width: 16px; }');
    const protocolStyle = styleNode('/* tree-theme: protocol */ .sidebar-tree.tree-theme-protocol { color: red; }');
    const compactStyle = styleNode('/* tree-theme: cursorCompact */ .sidebar-tree.tree-theme-cursorCompact { color: blue; }');
    const styleDoc = fakeDocument([protocolStyle, compactStyle, sharedStyle]);
    pinTreeThemeCssOrder(styleDoc);
    assert.deepEqual(styleDoc.querySelectorAll('style, link[rel="stylesheet"]').map((node) => node.textContent), [
      sharedStyle.textContent,
      compactStyle.textContent,
      protocolStyle.textContent
    ]);

    const sharedLink = linkNode('src_styles_components_tree-themes_css.css', '.sidebar-tree { --_row-h: 22px; }\n.sidebar-tree .p-tree-toggler { width: 16px; }');
    const protocolLink = linkNode('src_styles_components_tree-themes_protocol_css.css', '.sidebar-tree.tree-theme-protocol { color: red; }');
    const compactLink = linkNode('src_styles_components_tree-themes_cursorCompact_css.css', '.sidebar-tree.tree-theme-cursorCompact { color: blue; }');
    const linkDoc = fakeDocument([protocolLink, compactLink, sharedLink]);
    pinTreeThemeCssOrder(linkDoc);
    assert.deepEqual(linkDoc.querySelectorAll('style, link[rel="stylesheet"]').map((node) => node.getAttribute('href')), [
      'src_styles_components_tree-themes_css.css',
      'src_styles_components_tree-themes_cursorCompact_css.css',
      'src_styles_components_tree-themes_protocol_css.css'
    ]);

    const mainLink = linkNode('main.css', '.status-bar { height: 28px; }\n.sidebar-tree { --_row-h: 22px; }\n.sidebar-tree .p-tree-toggler { width: 16px; }');
    const themeOnly = linkNode('2736.css', '.sidebar-tree.tree-theme-cursorCompact { color: blue; }');
    const combinedDoc = fakeDocument([themeOnly, mainLink]);
    pinTreeThemeCssOrder(combinedDoc);
    assert.deepEqual(combinedDoc.querySelectorAll('style, link[rel="stylesheet"]').map((node) => node.getAttribute('href')), [
      'main.css',
      '2736.css'
    ]);

    const sharedAnim = linkNode('shared-0.css', ':root { --nt-anim-shared-0: 1; }');
    const anim = linkNode('space-station-0.css', ':root { --nt-anim-space-station-0: 1; }');
    const animDoc = fakeDocument([anim, sharedAnim]);
    orderAnimationCssMarkers(['--nt-anim-shared-0', '--nt-anim-space-station-0'], animDoc);
    assert.deepEqual(animDoc.querySelectorAll('style, link[rel="stylesheet"]').map((node) => node.getAttribute('href')), [
      'shared-0.css',
      'space-station-0.css'
    ]);

    const settledMain = linkNode('main.css', '.status-bar { height: 28px; }');
    const settledCompact = linkNode('2736.css', '.sidebar-tree.tree-theme-cursorCompact { color: blue; }');
    const settledConnected = linkNode('6860.css', '.sidebar-tree.tree-theme-connected { color: green; }');
    const settledProtocol = linkNode('9477.css', '.sidebar-tree.tree-theme-protocol { color: red; }');
    const laterChrome = styleNode('.xterm .slider { background: transparent; }');
    const settledDoc = fakeDocument([settledMain, settledCompact, settledConnected, settledProtocol, laterChrome]);
    let moves = 0;
    const append = settledDoc.head.appendChild;
    settledDoc.head.appendChild = (node) => {
      moves += 1;
      return append(node);
    };
    pinTreeThemeCssOrder(settledDoc);
    assert.equal(moves, 0);
    assert.equal(settledDoc.querySelectorAll('style, link[rel="stylesheet"]').at(-1), laterChrome);
    assert.deepEqual(settledDoc.querySelectorAll('style, link[rel="stylesheet"]').filter((node) => node.tagName === 'LINK').map((node) => node.getAttribute('href')), [
      'main.css',
      '2736.css',
      '6860.css',
      '9477.css'
    ]);

    const settledSharedAnim = linkNode('shared-0.css', ':root { --nt-anim-shared-0: 1; }');
    const settledAnim = linkNode('space-station-0.css', ':root { --nt-anim-space-station-0: 1; }');
    const settledAnimDoc = fakeDocument([settledSharedAnim, settledAnim]);
    let animMoves = 0;
    const appendAnim = settledAnimDoc.head.appendChild;
    settledAnimDoc.head.appendChild = (node) => {
      animMoves += 1;
      return appendAnim(node);
    };
    orderAnimationCssMarkers(['--nt-anim-shared-0', '--nt-anim-space-station-0'], settledAnimDoc);
    assert.equal(animMoves, 0);
    assert.deepEqual(settledAnimDoc.querySelectorAll('style, link[rel="stylesheet"]').map((node) => node.getAttribute('href')), [
      'shared-0.css',
      'space-station-0.css'
    ]);
  });

  it('el arranque sigue usando esas recolocaciones', () => {
    const deferred = fs.readFileSync(path.join(ROOT, 'src/utils/deferredAppStyles.js'), 'utf8');
    const anim = fs.readFileSync(path.join(ROOT, 'src/utils/animatedThemeCss.js'), 'utf8');
    assert.match(deferred, /pinTreeThemeCssOrder/);
    assert.match(deferred, /cssSheetOrder/);
    assert.match(anim, /orderAnimationCssMarkers/);
    assert.doesNotMatch(deferred, /querySelectorAll\('style'\)/);
    assert.doesNotMatch(anim, /querySelectorAll\('style'\)/);
  });
});
