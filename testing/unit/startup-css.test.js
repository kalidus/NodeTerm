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
    assert.equal(layoutNeedsExtraCss('unified'), false);
    assert.equal(layoutNeedsExtraCss('cyberpunk'), true);
    assert.equal(layoutNeedsExtraCss('default'), true);
    assert.equal(layoutNeedsExtraCss('unified-compact'), true);
    assert.equal(layoutNeedsExtraCss('islas'), true);
    assert.equal(layoutNeedsExtraCss('atelier'), true);
    assert.equal(themeNeedsAnimationCss({ colors: { animationType: 'space-station' } }), true);
    assert.equal(themeNeedsAnimationCss({ colors: {} }), false);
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
    assert.doesNotMatch(shell, /connection-terminal-form\.css/);
    assert.equal(fs.existsSync(path.join(ROOT, 'src/styles/features.css')), false);
  });
});
