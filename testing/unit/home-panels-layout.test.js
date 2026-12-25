const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');

function createMockLocalStorage() {
  const store = new Map();
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    }
  };
}

function layoutWith(panels) {
  return {
    canvasWidth: 1200,
    canvasHeight: 800,
    terminal: {
      visible: true,
      x: 20,
      y: 200,
      width: 640,
      height: 360,
      isMaximized: false
    },
    ...panels
  };
}

describe('Restauracion del layout de paneles Home', () => {
  const prevLocalStorage = global.localStorage;
  const prevWindow = global.window;

  beforeEach(() => {
    global.localStorage = createMockLocalStorage();
    global.window = {
      screen: { width: 2259, height: 1271 },
      devicePixelRatio: 1.7
    };
  });

  afterEach(() => {
    global.localStorage = prevLocalStorage;
    global.window = prevWindow;
  });

  it('prioriza el layout global sobre un snapshot de monitor distinto', async () => {
    const { STORAGE_KEYS } = await import('../../src/utils/constants.js');
    const {
      MONITOR_LAYOUTS_KEY,
      resolveSavedHomePanelsLayout
    } = await import('../../src/utils/homeTabPresets.js');

    const globalLayout = layoutWith({
      search: { visible: true, x: 40, y: 16, width: 520, height: 180 },
      favorites: { visible: true, x: 40, y: 210, width: 520, height: 200 }
    });
    const monitorLayout = layoutWith({
      search: { visible: false, x: 0, y: 0, width: 100, height: 100 },
      terminal: { visible: true, x: 99, y: 88, width: 900, height: 500, isMaximized: false }
    });

    localStorage.setItem(STORAGE_KEYS.HOME_TAB_PANELS_LAYOUT, JSON.stringify(globalLayout));
    localStorage.setItem(MONITOR_LAYOUTS_KEY, JSON.stringify({
      '2259x1271@1.7': monitorLayout
    }));

    const resolved = resolveSavedHomePanelsLayout();
    assert.strictEqual(resolved.source, 'global');
    assert.strictEqual(resolved.layout.search.visible, true);
    assert.strictEqual(resolved.layout.favorites.visible, true);
    assert.strictEqual(resolved.layout.terminal.x, 20);
  });

  it('usa el snapshot del monitor actual si no hay layout global', async () => {
    const {
      MONITOR_LAYOUTS_KEY,
      resolveSavedHomePanelsLayout
    } = await import('../../src/utils/homeTabPresets.js');

    const monitorLayout = layoutWith({
      search: { visible: true, x: 12, y: 18, width: 480, height: 160 }
    });
    localStorage.setItem(MONITOR_LAYOUTS_KEY, JSON.stringify({
      '2259x1271@1.7': monitorLayout
    }));

    const resolved = resolveSavedHomePanelsLayout();
    assert.strictEqual(resolved.source, 'monitor');
    assert.strictEqual(resolved.layout.search.visible, true);
    assert.strictEqual(resolved.layout.search.x, 12);
  });

  it('usa la clave legado sin DPR si no hay layout global ni clave actual', async () => {
    const {
      MONITOR_LAYOUTS_KEY,
      resolveSavedHomePanelsLayout
    } = await import('../../src/utils/homeTabPresets.js');

    const legacyLayout = layoutWith({
      clock: { visible: true, x: 30, y: 40, width: 240, height: 160 }
    });
    localStorage.setItem(MONITOR_LAYOUTS_KEY, JSON.stringify({
      '2259x1271': legacyLayout
    }));

    const resolved = resolveSavedHomePanelsLayout();
    assert.strictEqual(resolved.source, 'monitor');
    assert.strictEqual(resolved.layout.clock.visible, true);
    assert.strictEqual(resolved.layout.clock.x, 30);
  });

  it('considera primer arranque cuando no hay layout global ni de monitor', async () => {
    const { resolveSavedHomePanelsLayout } = await import('../../src/utils/homeTabPresets.js');
    const resolved = resolveSavedHomePanelsLayout();
    assert.strictEqual(resolved.source, 'none');
    assert.strictEqual(resolved.layout, null);
  });

  it('un cambio de clave WxH@dpr no sustituye el layout global', async () => {
    const { STORAGE_KEYS } = await import('../../src/utils/constants.js');
    const {
      MONITOR_LAYOUTS_KEY,
      resolveSavedHomePanelsLayout
    } = await import('../../src/utils/homeTabPresets.js');

    const globalLayout = layoutWith({
      search: { visible: true, x: 50, y: 24, width: 500, height: 170 },
      clock: { visible: true, x: 70, y: 80, width: 220, height: 150 }
    });
    localStorage.setItem(STORAGE_KEYS.HOME_TAB_PANELS_LAYOUT, JSON.stringify(globalLayout));
    localStorage.setItem(MONITOR_LAYOUTS_KEY, JSON.stringify({
      '2259x1271@1.75': layoutWith({
        search: { visible: false, x: 1, y: 1, width: 100, height: 100 },
        clock: { visible: false, x: 2, y: 2, width: 100, height: 100 }
      }),
      '1463x914@1.7': layoutWith({
        search: { visible: true, x: 8, y: 8, width: 300, height: 120 }
      })
    }));

    global.window.devicePixelRatio = 1.75;
    const afterDpr = resolveSavedHomePanelsLayout();
    assert.strictEqual(afterDpr.source, 'global');
    assert.strictEqual(afterDpr.layout.search.visible, true);
    assert.strictEqual(afterDpr.layout.clock.visible, true);

    global.window.screen = { width: 1463, height: 914 };
    global.window.devicePixelRatio = 1.7;
    const afterMonitor = resolveSavedHomePanelsLayout();
    assert.strictEqual(afterMonitor.source, 'global');
    assert.strictEqual(afterMonitor.layout.search.x, 50);
    assert.strictEqual(afterMonitor.layout.clock.x, 70);
  });
});
