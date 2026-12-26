const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const postcss = require('postcss');

const ROOT = path.resolve(__dirname, '../..');

function walkFiles(dir, extFilter, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(fullPath, extFilter, out);
    } else if (!extFilter || extFilter.some((ext) => entry.name.endsWith(ext))) {
      out.push(fullPath);
    }
  }
  return out;
}

function parseHexColor(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const hex6 = trimmed.match(/^#([0-9a-fA-F]{6})$/);
  if (hex6) {
    const raw = hex6[1];
    return [
      parseInt(raw.slice(0, 2), 16),
      parseInt(raw.slice(2, 4), 16),
      parseInt(raw.slice(4, 6), 16)
    ];
  }
  const hex3 = trimmed.match(/^#([0-9a-fA-F]{3})$/);
  if (hex3) {
    const raw = hex3[1];
    return [
      parseInt(raw[0] + raw[0], 16),
      parseInt(raw[1] + raw[1], 16),
      parseInt(raw[2] + raw[2], 16)
    ];
  }
  return null;
}

function relativeLuminance([r, g, b]) {
  const toLinear = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(fgHex, bgHex) {
  const fg = parseHexColor(fgHex);
  const bg = parseHexColor(bgHex);
  if (!fg || !bg) return null;
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('Salvaguardas del sistema de diseño UI (--nt-*)', () => {
  it('tokens.css define las familias semánticas, escalas y prefers-reduced-motion', () => {
    const tokensCss = fs.readFileSync(path.join(ROOT, 'src/styles/tokens/tokens.css'), 'utf8');
    const requiredTokens = [
      '--nt-font-ui:',
      '--nt-font-mono:',
      '--nt-text-xs:',
      '--nt-text-base:',
      '--nt-text-xl:',
      '--nt-space-1:',
      '--nt-space-4:',
      '--nt-space-8:',
      '--nt-radius-sm:',
      '--nt-radius-md:',
      '--nt-radius-lg:',
      '--nt-shadow-1:',
      '--nt-shadow-3:',
      '--nt-duration-fast:',
      '--nt-duration-base:',
      '--nt-z-modal:',
      '--nt-color-accent:',
      '--nt-color-text:',
      '--nt-color-text-muted:',
      '--nt-color-border:',
      '--nt-color-focus-ring:',
      '--nt-color-success:',
      '--nt-color-warning:',
      '--nt-color-danger:'
    ];
    for (const token of requiredTokens) {
      assert.ok(tokensCss.includes(token), `Falta token ${token} en tokens.css`);
    }
    assert.match(tokensCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  });

  it('los temas UI definen la paleta y cumplen AA en barras y diálogos con colores sólidos', async () => {
    const { uiThemes } = await import('../../src/themes/ui-themes.js');
    const requiredKeys = [
      'sidebarBackground',
      'sidebarText',
      'contentBackground',
      'dialogBackground',
      'dialogText'
    ];

    const themeNames = Object.keys(uiThemes);
    assert.ok(themeNames.length >= 20, 'Catálogo de temas UI inesperadamente vacío');

    for (const name of themeNames) {
      const colors = uiThemes[name]?.colors;
      assert.ok(colors, `El tema "${name}" no tiene bloque colors`);
      for (const key of requiredKeys) {
        assert.ok(colors[key], `El tema "${name}" no define colors.${key}`);
      }
    }

    for (const name of themeNames) {
      const theme = uiThemes[name];
      const sbRatio = contrastRatio(theme.colors.sidebarText, theme.colors.sidebarBackground);
      const dlgRatio = contrastRatio(theme.colors.dialogText, theme.colors.dialogBackground);
      if (sbRatio !== null) {
        assert.ok(sbRatio >= 4.5, `Contraste insuficiente en sidebar de "${name}": ${sbRatio.toFixed(2)}`);
      }
      if (dlgRatio !== null) {
        assert.ok(dlgRatio >= 4.5, `Contraste insuficiente en diálogo de "${name}": ${dlgRatio.toFixed(2)}`);
      }
    }
  });

  it('la tipografía por defecto de interfaz es sans-serif (Inter) y precede a las monoespaciadas', async () => {
    const { DEFAULT_UI_FONT, getExplorerFonts, MONOSPACE_FONT_NAMES } = await import('../../src/utils/fontsList.js');
    assert.strictEqual(DEFAULT_UI_FONT, 'Inter');
    const explorerFonts = getExplorerFonts();
    assert.strictEqual(explorerFonts[0], 'Inter');
    assert.strictEqual(MONOSPACE_FONT_NAMES.includes(explorerFonts[0]), false);
  });

  it('las hojas CSS heredadas eliminadas no se reintroducen ni se importan', () => {
    const removedStylesheets = [
      'settings-sidebar.css',
      'general-settings.css',
      'security-settings.css',
      'terminal-settings.css',
      'status-bar-settings.css',
      'users-settings.css',
      'layout-theme-selector.css',
      'theme-selector.css',
      'tab-theme-selector.css',
      'ai-clients-tab.css',
      'file-explorer.css',
      'open-webui.css',
      'anything-llm.css',
      'agent-zero.css',
      'export-import-dialogs.css',
      'update-notification.css',
      'connections-layouts.css',
      'password-vault-layouts.css',
      'libre-chat.css',
      'main.css'
    ];

    const styleFiles = walkFiles(path.join(ROOT, 'src/styles'), ['.css']).map((f) => path.basename(f));
    for (const removed of removedStylesheets) {
      assert.strictEqual(styleFiles.includes(removed), false, `Hoja CSS heredada reintroducida: ${removed}`);
    }

    const sourceFiles = walkFiles(path.join(ROOT, 'src'), ['.js', '.jsx', '.css']);
    for (const file of sourceFiles) {
      const raw = fs.readFileSync(file, 'utf8');
      const stripped = raw
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      for (const removed of removedStylesheets) {
        if (removed === 'main.css') {
          assert.doesNotMatch(stripped, /styles\/main\.css/, `Importación obsoleta de styles/main.css en ${file}`);
        } else {
          assert.strictEqual(
            stripped.includes(removed),
            false,
            `Importación de hoja CSS eliminada (${removed}) en ${path.relative(ROOT, file)}`
          );
        }
      }
    }
  });

  it('ningún componente de UI usa window.alert() o window.confirm() nativos fuera de AppConfirm.js / AppDialogConfirm.js', () => {
    const componentFiles = walkFiles(path.join(ROOT, 'src/components'), ['.js', '.jsx']);
    const allowedFallbacks = new Set([
      path.join(ROOT, 'src/components/ui/AppConfirm.js'),
      path.join(ROOT, 'src/components/ui/AppDialogConfirm.js')
    ]);
    const nativeCallRegex = /(?:^|[^a-zA-Z0-9_.$])(?:window\.)?(?:alert|confirm)\s*\(/gm;

    for (const file of componentFiles) {
      if (allowedFallbacks.has(file)) continue;
      const raw = fs.readFileSync(file, 'utf8');
      // Ignorar comentarios de bloque y de línea simples
      const stripped = raw
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      const match = nativeCallRegex.exec(stripped);
      nativeCallRegex.lastIndex = 0;
      assert.strictEqual(
        match,
        null,
        `Uso nativo de alert/confirm detectado en ${path.relative(ROOT, file)}: "${match?.[0]?.trim()}"`
      );
    }
  });

  it('las fuentes diferidas no vuelven a registrar las caras de arranque', () => {
    const faces = new Set();
    for (const file of ['fonts-core.css', 'fonts.css']) {
      const css = fs.readFileSync(path.join(ROOT, 'src/styles', file), 'utf8');
      const previous = faces.size;
      postcss.parse(css).walkAtRules('font-face', (rule) => {
        const key = rule.nodes.filter(n => n.type === 'decl').map(n => `${n.prop}:${n.value}`).sort().join(';');
        assert.ok(!faces.has(key), `Cara repetida en ${file}: ${key}`);
        faces.add(key);
      });
      assert.ok(faces.size > previous, `Faltan fuentes en ${file}`);
    }
  });

  it('el selector rápido y el CSS aplicado usan el catálogo completo de pestañas', async (t) => {
    const { tabThemes, getTabThemeList, getTabThemePreview, applyTabTheme } =
      await import('../../src/utils/tabThemeLoader.js');
    const list = getTabThemeList();
    assert.deepEqual(list.map(item => item.id).sort(), Object.keys(tabThemes).sort());
    for (const id of ['nord', 'diamond', 'crystal', 'inkDrop', 'morphing', 'flatPills', 'hueShift']) {
      assert.ok(Object.hasOwn(tabThemes, id), `Se perdió el tema ${id}`);
    }

    const previous = global.document;
    t.after(() => {
      if (previous === undefined) delete global.document;
      else global.document = previous;
    });
    const element = {};
    global.document = { getElementById: () => element, head: { appendChild() {} } };
    for (const { id, name, preview } of list) {
      assert.ok(name && tabThemes[id].description && preview.background, id);
      assert.deepEqual(preview, getTabThemePreview(id));
      applyTabTheme(id);
      const css = postcss.parse(element.textContent);
      const vars = {};
      css.walkRules(':root', rule => rule.walkDecls(d => { vars[d.prop] = d.value; }));
      assert.deepEqual(vars, tabThemes[id].styles, `Variables del tema ${id}`);
    }
    applyTabTheme('default');
    assert.doesNotMatch(element.textContent, /--ui-tab-bg\s*:/);
  });

  it('el CSS propio respeta los límites de declaraciones y prioridad sin depender del formateo', () => {
    const cssFiles = walkFiles(path.join(ROOT, 'src/styles'), ['.css']);
    let declarations = 0;
    let totalImportant = 0;

    for (const file of cssFiles) {
      if (['fonts.css', 'fonts-core.css'].includes(path.basename(file))) continue;
      const raw = fs.readFileSync(file, 'utf8');
      postcss.parse(raw, { from: file }).walkDecls(decl => {
        declarations++;
        if (decl.important) totalImportant++;
        if (decl.prop === 'transition') {
          assert.doesNotMatch(decl.value, /\ball\b/, `transition: all en ${path.relative(ROOT, file)}`);
        }
      });
    }

    assert.ok(declarations <= 24800, `Exceso de declaraciones CSS: ${declarations}`);
    assert.ok(totalImportant <= 2800, `Exceso de !important: ${totalImportant}`);
  });
});
