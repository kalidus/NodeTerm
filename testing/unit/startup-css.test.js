const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');

describe('Carga selectiva de CSS de arranque', () => {
  it('solo pide hoja extra para las distribuciones que no viven en layouts.css', async () => {
    const { canonicalLayoutId, layoutNeedsExtraCss, themeNeedsAnimationCss } =
      await import('../../src/utils/deferredAppStyles.js');

    assert.equal(canonicalLayoutId('brutal'), 'atelier');
    assert.equal(canonicalLayoutId('kiosk'), 'studio');
    assert.equal(canonicalLayoutId('modern-custom'), 'unified-rounded');
    assert.equal(fs.existsSync(path.join(ROOT, 'src/styles/layout/modern-custom.css')), false);
    assert.equal(layoutNeedsExtraCss('unified'), false);
    assert.equal(layoutNeedsExtraCss('cyberpunk'), true);
    assert.equal(layoutNeedsExtraCss('default'), true);
    assert.equal(layoutNeedsExtraCss('unified-compact'), true);
    assert.equal(layoutNeedsExtraCss('islas'), true);
    assert.equal(layoutNeedsExtraCss('atelier'), true);
    assert.equal(themeNeedsAnimationCss({ colors: { animationType: 'space-station' } }), true);
    assert.equal(themeNeedsAnimationCss({ colors: {} }), false);
    const { canonicalTreeThemeCssId } = await import('../../src/utils/deferredAppStyles.js');
    assert.equal(canonicalTreeThemeCssId('default'), 'cursorCompact');
    assert.equal(canonicalTreeThemeCssId('neon'), 'neon');
  });

  it('el arranque ya no precarga features.css ni todas las distribuciones', () => {
    const index = fs.readFileSync(path.join(ROOT, 'src/index.js'), 'utf8');
    const deferred = fs.readFileSync(path.join(ROOT, 'src/utils/deferredAppStyles.js'), 'utf8');
    const shell = fs.readFileSync(path.join(ROOT, 'src/styles/shell.css'), 'utf8');

    assert.doesNotMatch(index, /warmDeferredFeatureCss|features\.css/);
    assert.doesNotMatch(deferred, /features\.css|dialogs\.css/);
    assert.match(deferred, /layout:\$\{id\}/);
    assert.match(deferred, /tab-layout:\$\{layoutId\}/);
    assert.match(deferred, /terminal-frame-skins/);
    assert.match(deferred, /tree-themes\/cursorCompact\.css/);
    assert.match(deferred, /loadStoredTreeThemeCss/);
    assert.doesNotMatch(shell, /connection-terminal-form\.css/);
    assert.equal(fs.existsSync(path.join(ROOT, 'src/styles/features.css')), false);
    assert.equal(fs.existsSync(path.join(ROOT, 'src/styles/components/animated-themes.css')), false);
  });

  it('el arranque no inyecta el desbloqueo, el reloj ni todas las animaciones', () => {
    const app = fs.readFileSync(path.join(ROOT, 'src/components/App.js'), 'utf8');
    const history = fs.readFileSync(path.join(ROOT, 'src/components/ConnectionHistory.js'), 'utf8');
    const barrel = fs.readFileSync(path.join(ROOT, 'src/components/home/connection-history/index.js'), 'utf8');
    const themeManager = fs.readFileSync(path.join(ROOT, 'src/utils/themeManager.js'), 'utf8');
    const animLoader = fs.readFileSync(path.join(ROOT, 'src/utils/animatedThemeCss.js'), 'utf8');

    assert.doesNotMatch(app, /unlock-screen\.css|dashboard\.css/);
    assert.match(app, /loadStoredTreeThemeCss/);
    assert.match(app, /import\('\.\/UnlockDialog'\)/);
    assert.match(history, /React\.lazy\(\(\) => import\('\.\/home\/connection-history\/components\/HomeUnlockPanel'\)\)/);
    assert.match(history, /React\.lazy\(\(\) => import\('\.\/home\/connection-history\/components\/HomeClockPanel'\)\)/);
    assert.doesNotMatch(barrel, /HomeUnlockPanel|HomeClockPanel|HomeMasterKeySetupPanel/);
    assert.match(themeManager, /loadAnimatedThemesCss\(animationType\)/);
    assert.match(animLoader, /space-station-0\.css/);
    assert.match(animLoader, /particle-rain-2\.css/);
    assert.doesNotMatch(animLoader, /fire-storm-2\.css|arctic-aurora-2\.css/);
    assert.doesNotMatch(animLoader, /components\/animated-themes\.css/);
    assert.equal(fs.existsSync(path.join(ROOT, 'src/styles/components/animated-themes/particle-rain-2.css')), true);
    assert.equal(fs.existsSync(path.join(ROOT, 'src/styles/components/animated-themes/fire-storm-2.css')), false);
  });

  it('pausa las animaciones de tema y no fuerza la fuente cyberpunk nodo a nodo', () => {
    const base = fs.readFileSync(path.join(ROOT, 'src/styles/base/base.css'), 'utf8');
    const cyberpunk = fs.readFileSync(path.join(ROOT, 'src/styles/layout/cyberpunk.css'), 'utf8');
    const index = fs.readFileSync(path.join(ROOT, 'src/index.js'), 'utf8');
    const home = fs.readFileSync(path.join(ROOT, 'src/components/HomeTab.js'), 'utf8');
    const chrome = fs.readFileSync(path.join(ROOT, 'src/hooks/useTabBarChrome.js'), 'utf8');
    const history = fs.readFileSync(path.join(ROOT, 'src/components/home/connection-history/components/ConnectionHistoryStyles.jsx'), 'utf8');

    assert.match(index, /bindWindowHiddenAnimationPause/);
    assert.match(base, /data-ui-window-hidden="true"/);
    assert.match(base, /animation-play-state:\s*paused/);
    assert.match(base, /data-ui-lite-effects="true"[\s\S]*animation:\s*none/);
    assert.doesNotMatch(cyberpunk, /layout-cyberpunk \*:not/);
    assert.match(cyberpunk, /body\.layout-cyberpunk \{\s*font-family:/);
    assert.doesNotMatch(home, /transition:\s*['"]?all\b/);
    assert.doesNotMatch(chrome, /transition:\s*['"]?all\b/);
    assert.doesNotMatch(history, /transition:\s*['"]?all\b/);
  });

  it('la titlebar personalizada de los layouts extra vive en una sola regla', () => {
    const layouts = fs.readFileSync(path.join(ROOT, 'src/styles/layout/layouts.css'), 'utf8');
    const extraLayouts = ['atelier', 'mux', 'islas', 'dock', 'tablero', 'studio'];
    const extraSelector = 'html[data-custom-titlebar="true"] body:is(.layout-atelier, .layout-mux, .layout-islas, .layout-dock, .layout-tablero, .layout-studio)';

    assert.match(layouts, new RegExp(`${extraSelector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\.title-bar \\{\\s*background: var\\(--ui-titlebar-accent\\) !important;`));
    assert.match(layouts, /layout-studio\) \.title-bar svg:not\(\.nt-icon\):not\(\[fill="none"\]\)/);
    assert.doesNotMatch(layouts, /layout-studio\) \.title-bar svg path/);

    for (const layout of extraLayouts) {
      const css = fs.readFileSync(path.join(ROOT, `src/styles/layout/${layout}.css`), 'utf8');
      assert.doesNotMatch(css, /data-custom-titlebar/);
      assert.match(css, new RegExp(`body\\.layout-${layout} \\.title-bar`));
    }
  });
});
