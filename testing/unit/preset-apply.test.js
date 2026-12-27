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

    assert.match(preset, /preloadPresetAppearance\(preset\.settings\)/);
    assert.match(preset, /loadLayoutCss\(settings\.ui_layout\)/);
    assert.match(preset, /loadTabLayoutCss\(settings\.nodeterm_tab_layout \|\| 'default'\)/);
    assert.match(preset, /skipTransition: true/);
    assert.match(theme, /options\.skipTransition/);
    assert.match(theme, /classList\.remove\('theme-transitioning'\)/);
    assert.match(hook, /skipTransition: themeSource === 'preset'/);
    assert.match(tabs, /document\.head\.lastElementChild !== tabStyleElement/);
  });
});
