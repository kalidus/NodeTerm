const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

describe('Aplicación de presets', () => {
  it('espera el CSS del preset y aplica el chrome sin transición escalonada', () => {
    const preset = read('src/utils/presetManager.js');
    const theme = read('src/utils/themeManager.js');
    const hook = read('src/hooks/useThemeManagement.js');
    const tabs = read('src/utils/tabThemeLoader.js');
    const layout = read('src/utils/appearanceLayout.js');
    const deferred = read('src/utils/deferredAppStyles.js');

    assert.match(preset, /preloadPresetAppearance\(preset\.settings\)/);
    assert.match(preset, /loadLayoutCss\(settings\.ui_layout\)/);
    assert.match(preset, /loadTabLayoutCss\(settings\.nodeterm_tab_layout \|\| 'default'\)/);
    assert.match(preset, /skipTransition: true/);
    assert.match(preset, /themeManager\.suppressThemeTransitions\(\)/);
    assert.match(preset, /themeManager\.markAnimationCssReady/);
    assert.match(theme, /options\.skipTransition/);
    assert.match(theme, /this\._suppressThemeTransition/);
    assert.match(theme, /classList\.remove\('theme-transitioning'\)/);
    assert.match(theme, /this\.removeAnimations\(\)/);
    assert.match(theme, /isAnimatedThemeCssReady\(animationType\)/);
    assert.match(hook, /skipTransition: themeSource === 'preset'/);
    assert.match(tabs, /document\.head\.lastElementChild !== tabStyleElement/);
    assert.match(deferred, /export function isLayoutCssReady/);
    assert.match(layout, /isLayoutCssReady\(layoutId\)/);
    assert.match(layout, /commitLayoutClass\(layoutId\)/);
  });

  it('confirma el layout en el mismo turno cuando la hoja ya está lista', async () => {
    const { isLayoutCssReady, layoutNeedsExtraCss } =
      await import('../../src/utils/deferredAppStyles.js');
    const layout = read('src/utils/appearanceLayout.js');

    assert.equal(layoutNeedsExtraCss('unified'), false);
    assert.equal(isLayoutCssReady('unified'), true);
    assert.equal(isLayoutCssReady('atelier'), false);
    assert.match(
      layout,
      /if \(!layoutNeedsExtraCss\(layoutId\) \|\| isLayoutCssReady\(layoutId\)\) \{\s*commitLayoutClass\(layoutId\);/
    );
  });

  it('quita data-animation de la titlebar antes de esperar el CSS nuevo', () => {
    const theme = read('src/utils/themeManager.js');
    const applyAnimations = theme.split('applyAnimations(theme) {')[1].split('addSpaceStationStars')[0];

    assert.match(applyAnimations, /this\.removeAnimations\(\)/);
    assert.ok(
      applyAnimations.indexOf('this.removeAnimations()') < applyAnimations.indexOf('loadAnimatedThemesCss'),
      'la animación anterior debe limpiarse antes de cargar el CSS nuevo'
    );
  });
});
