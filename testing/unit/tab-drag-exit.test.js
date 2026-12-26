const { describe, it } = require('node:test');
const assert = require('node:assert');

const {
  DETACH_NUDGE_PX,
  pointerLeftWindow,
  pointerLeftOrReachedEdge,
  pointerInsideViewport,
  resolveDetachPoint,
  shouldForceOutside,
  shouldDetachTab,
  lastPointerNearEdge,
  resolveTabDragExit
} = require('../../src/utils/tabDragExit');

const view = { width: 800, height: 600 };

describe('pointerLeftWindow', () => {
  it('ignora el movimiento entre pestañas', () => {
    const exit = pointerLeftWindow({
      relatedTarget: {},
      clientX: -20,
      clientY: 10
    }, view);
    assert.strictEqual(exit, null);
  });

  it('ignora un punto dentro del viewport aunque relatedTarget sea null', () => {
    const exit = pointerLeftWindow({ relatedTarget: null, clientX: 40, clientY: 20 }, view);
    assert.strictEqual(exit, null);
  });

  it('ignora el borde interior del viewport', () => {
    assert.strictEqual(pointerLeftWindow({ relatedTarget: null, clientX: 120, clientY: 0 }, view), null);
    assert.strictEqual(pointerLeftWindow({ relatedTarget: null, clientX: 0, clientY: 40 }, view), null);
    assert.strictEqual(pointerLeftWindow({ relatedTarget: null, clientX: 800, clientY: 200 }, view), null);
    assert.strictEqual(pointerLeftWindow({ relatedTarget: null, clientX: 120, clientY: 600 }, view), null);
  });

  it('ignora coordenadas (0, 0) sin posición real', () => {
    const exit = pointerLeftWindow({ relatedTarget: null, clientX: 0, clientY: 0 }, view);
    assert.strictEqual(exit, null);
  });

  it('marca el borde superior cuando el puntero lo rebasa', () => {
    const exit = pointerLeftWindow({ relatedTarget: null, clientX: 120, clientY: -1 }, view);
    assert.deepStrictEqual(exit, { edge: 'top', clientX: 120, clientY: -1 });
  });

  it('marca el borde derecho cuando el puntero lo rebasa', () => {
    const exit = pointerLeftWindow({ relatedTarget: null, clientX: 840, clientY: 200 }, view);
    assert.strictEqual(exit.edge, 'right');
  });

  it('en una esquina se queda con el desborde mayor', () => {
    const exit = pointerLeftWindow({ relatedTarget: null, clientX: -4, clientY: -30 }, view);
    assert.strictEqual(exit.edge, 'top');
  });

  it('rechaza un viewport inválido', () => {
    assert.strictEqual(pointerLeftWindow({ relatedTarget: null, clientX: 0, clientY: 0 }, null), null);
  });
});

describe('pointerLeftOrReachedEdge', () => {
  it('en Linux cuenta el píxel interior del borde', () => {
    const exit = pointerLeftOrReachedEdge({ relatedTarget: null, clientX: 120, clientY: 0 }, view);
    assert.deepStrictEqual(exit, { edge: 'top', clientX: 120, clientY: 0 });
  });

  it('sigue ignorando un punto interior y las coordenadas (0, 0)', () => {
    assert.strictEqual(pointerLeftOrReachedEdge({ relatedTarget: null, clientX: 40, clientY: 20 }, view), null);
    assert.strictEqual(pointerLeftOrReachedEdge({ relatedTarget: null, clientX: 0, clientY: 0 }, view), null);
  });
});

describe('pointerInsideViewport', () => {
  it('acepta un punto claramente interior', () => {
    assert.strictEqual(pointerInsideViewport({ clientX: 40, clientY: 20 }, view), true);
  });

  it('no trata el borde como interior', () => {
    assert.strictEqual(pointerInsideViewport({ clientX: 0, clientY: 10 }, view), false);
    assert.strictEqual(pointerInsideViewport({ clientX: 40, clientY: 0 }, view), false);
    assert.strictEqual(pointerInsideViewport({ clientX: 800, clientY: 600 }, view), false);
  });

  it('rechaza un punto fuera y las coordenadas (0, 0) sin posición real', () => {
    assert.strictEqual(pointerInsideViewport({ clientX: -1, clientY: 10 }, view), false);
    assert.strictEqual(pointerInsideViewport({ clientX: 0, clientY: 0 }, view), false);
  });
});

describe('shouldForceOutside', () => {
  const exit = { edge: 'top', clientX: 120, clientY: -1 };

  it('no fuerza si no hubo salida', () => {
    assert.strictEqual(shouldForceOutside(null, { clientX: 10, clientY: 10 }, view, true), false);
  });

  it('en Linux conserva la salida aunque dragend caiga dentro', () => {
    assert.strictEqual(
      shouldForceOutside(exit, { clientX: 40, clientY: 20 }, view, true),
      true
    );
  });

  it('fuera de Linux no fuerza si dragend sigue dentro', () => {
    assert.strictEqual(
      shouldForceOutside(exit, { clientX: 40, clientY: 20 }, view, false),
      false
    );
  });
});

describe('shouldDetachTab', () => {
  const exit = { edge: 'top', clientX: 120, clientY: -1 };

  it('no desprende si el dragend ocurre sin salida', () => {
    assert.strictEqual(shouldDetachTab(false, null, true), false);
  });

  it('no desprende si nunca se vio el puntero dentro', () => {
    assert.strictEqual(shouldDetachTab(false, exit, false), false);
  });

  it('no desprende si el drop fue dentro de la ventana', () => {
    assert.strictEqual(shouldDetachTab(true, exit, true), false);
  });

  it('desprende si hubo punto interior y luego una salida confirmada', () => {
    assert.strictEqual(shouldDetachTab(false, exit, true), true);
  });
});

describe('resolveTabDragExit', () => {
  it('en Linux trata como salida un dragend junto al borde', () => {
    const exit = resolveTabDragExit({
      lastInside: { clientX: 120, clientY: 8 },
      dragEndEvent: { clientX: 0, clientY: 0 },
      viewport: view,
      linux: true
    });
    assert.strictEqual(exit.edge, 'top');
  });

  it('en Linux no inventa salida si el último punto sigue en el centro', () => {
    const exit = resolveTabDragExit({
      lastInside: { clientX: 200, clientY: 80 },
      dragEndEvent: { clientX: 0, clientY: 0 },
      viewport: view,
      linux: true
    });
    assert.strictEqual(exit, null);
  });

  it('conserva una salida ya marcada', () => {
    const marked = { edge: 'left', clientX: -2, clientY: 40 };
    assert.deepStrictEqual(resolveTabDragExit({
      exit: marked,
      lastInside: { clientX: 200, clientY: 80 },
      viewport: view,
      linux: true
    }), marked);
  });
});

describe('lastPointerNearEdge', () => {
  it('detecta un punto junto al borde y rechaza el centro', () => {
    assert.strictEqual(lastPointerNearEdge({ clientX: 10, clientY: 80 }, view), true);
    assert.strictEqual(lastPointerNearEdge({ clientX: 200, clientY: 80 }, view), false);
  });
});

describe('resolveDetachPoint', () => {
  const bounds = { x: 100, y: 80, width: 900, height: 700 };

  it('usa el cursor global si ya está fuera de la ventana', () => {
    const point = resolveDetachPoint(bounds, { x: 40, y: 90 }, {
      edge: 'top',
      clientX: 10,
      clientY: 0
    });
    assert.deepStrictEqual(point, { x: 40, y: 90 });
  });

  it('empuja por encima del borde superior si el cursor sigue dentro', () => {
    const point = resolveDetachPoint(bounds, { x: 200, y: 100 }, {
      edge: 'top',
      clientX: 180,
      clientY: 0
    });
    assert.deepStrictEqual(point, { x: 280, y: 80 - DETACH_NUDGE_PX });
  });

  it('empuja a la derecha del borde derecho', () => {
    const point = resolveDetachPoint(bounds, { x: 150, y: 120 }, {
      edge: 'right',
      clientX: 900,
      clientY: 40
    });
    assert.deepStrictEqual(point, {
      x: 100 + 900 + DETACH_NUDGE_PX,
      y: 120
    });
  });
});
