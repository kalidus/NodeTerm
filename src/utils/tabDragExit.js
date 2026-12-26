'use strict';

/** Píxeles más allá del borde para que la ventana nueva no quede encima del origen. */
const DETACH_NUDGE_PX = 48;

/** Margen interior para reconocer que el drag murió al cruzar el borde. */
const EDGE_EXIT_PX = 16;

function viewportSize(viewport) {
  const width = viewport && Number(viewport.width);
  const height = viewport && Number(viewport.height);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  return { width, height };
}

/**
 * Chromium/Linux a menudo entrega (0, 0) cuando el drag no trae posición real.
 * En un viewport grande ese par no es un punto usable.
 */
function usablePointer(event, viewport) {
  const size = viewportSize(viewport);
  if (!event || !size) return null;
  const clientX = Number(event.clientX);
  const clientY = Number(event.clientY);
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
  if (clientX === 0 && clientY === 0 && size.width > 1 && size.height > 1) return null;
  return { clientX, clientY, width: size.width, height: size.height };
}

/**
 * El puntero está claramente dentro del viewport, sin contar el píxel del borde.
 * @param {{ clientX?: number, clientY?: number }|null} event
 * @param {{ width?: number, height?: number }|null} viewport
 * @returns {boolean}
 */
function pointerInsideViewport(event, viewport) {
  const point = usablePointer(event, viewport);
  if (!point) return false;
  // El píxel del borde no cuenta como "sigue dentro": en Linux el drag
  // muere ahí y un dragover en y=0 no debe borrar una salida real.
  return point.clientX > 0 && point.clientY > 0
    && point.clientX < point.width && point.clientY < point.height;
}

/**
 * Salida real de la ventana durante un drag HTML5.
 * Moverse entre pestañas deja relatedTarget en otro nodo y no cuenta.
 * El borde interior (0 o width/height) sigue dentro de la ventana.
 * @param {{ relatedTarget?: EventTarget|null, clientX?: number, clientY?: number }|null} event
 * @param {{ width?: number, height?: number }|null} viewport
 * @returns {{ edge: 'top'|'left'|'right'|'bottom', clientX: number, clientY: number }|null}
 */
function pointerLeftWindow(event, viewport) {
  if (!event || event.relatedTarget != null) return null;
  const point = usablePointer(event, viewport);
  if (!point) return null;
  if (!(point.clientX < 0 || point.clientY < 0
    || point.clientX > point.width || point.clientY > point.height)) {
    return null;
  }
  return {
    edge: crossedEdge(point.clientX, point.clientY, point.width, point.height),
    clientX: point.clientX,
    clientY: point.clientY
  };
}

/**
 * En Linux el drag HTML5 muere al cruzar el borde y el último evento puede
 * quedar en el píxel interior (0 o width/height). El drop interior y el
 * dragover dentro de la ventana anulan esta marca si el gesto sigue en la app.
 */
function pointerLeftOrReachedEdge(event, viewport) {
  const left = pointerLeftWindow(event, viewport);
  if (left) return left;
  if (!event || event.relatedTarget != null) return null;
  const point = usablePointer(event, viewport);
  if (!point) return null;
  if (!(point.clientX <= 0 || point.clientY <= 0
    || point.clientX >= point.width || point.clientY >= point.height)) {
    return null;
  }
  return {
    edge: crossedEdge(point.clientX, point.clientY, point.width, point.height),
    clientX: point.clientX,
    clientY: point.clientY
  };
}

function crossedEdge(clientX, clientY, width, height) {
  const overflow = {
    left: clientX <= 0 ? (0 - clientX) : -1,
    right: clientX >= width ? (clientX - width) : -1,
    top: clientY <= 0 ? (0 - clientY) : -1,
    bottom: clientY >= height ? (clientY - height) : -1
  };
  let best = 'top';
  let bestScore = -1;
  for (const edge of ['top', 'bottom', 'left', 'right']) {
    if (overflow[edge] > bestScore) {
      best = edge;
      bestScore = overflow[edge];
    }
  }
  return best;
}

function pointOutsideBounds(point, bounds) {
  if (!point || !bounds) return false;
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
  return point.x < bounds.x || point.y < bounds.y
    || point.x > bounds.x + bounds.width
    || point.y > bounds.y + bounds.height;
}

/**
 * Punto de pantalla para la ventana desprendida.
 * Si el cursor global ya está fuera de la ventana, se usa.
 * Si no, se parte del borde cruzado en coordenadas de la ventana y se empuja hacia fuera.
 * @param {{ x: number, y: number, width: number, height: number }|null} bounds
 * @param {{ x: number, y: number }|null} cursor
 * @param {{ edge?: string, clientX?: number, clientY?: number }|null} hint
 * @returns {{ x: number, y: number }}
 */
function resolveDetachPoint(bounds, cursor, hint) {
  const safe = bounds && Number.isFinite(bounds.x) && Number.isFinite(bounds.y)
    ? bounds
    : { x: 0, y: 0, width: 0, height: 0 };
  if (pointOutsideBounds(cursor, safe)) {
    return { x: cursor.x, y: cursor.y };
  }

  const width = Number.isFinite(safe.width) ? safe.width : 0;
  const height = Number.isFinite(safe.height) ? safe.height : 0;
  const clientX = hint && Number(hint.clientX);
  const clientY = hint && Number(hint.clientY);
  let x = safe.x + (Number.isFinite(clientX) ? clientX : width / 2);
  let y = safe.y + (Number.isFinite(clientY) ? clientY : 0);
  const edge = hint && hint.edge;
  if (edge === 'top') y = Math.min(y, safe.y) - DETACH_NUDGE_PX;
  else if (edge === 'bottom') y = Math.max(y, safe.y + height) + DETACH_NUDGE_PX;
  else if (edge === 'left') x = Math.min(x, safe.x) - DETACH_NUDGE_PX;
  else if (edge === 'right') x = Math.max(x, safe.x + width) + DETACH_NUDGE_PX;

  return { x: Math.round(x), y: Math.round(y) };
}

/**
 * En Linux el dragend puede seguir trayendo coordenadas interiores aunque el
 * puntero ya haya salido. Solo se descarta forceOutside fuera de Linux.
 */
function shouldForceOutside(exit, dragEndEvent, viewport, linux) {
  if (!exit) return false;
  if (linux) return true;
  if (pointerInsideViewport(dragEndEvent, viewport)) return false;
  return true;
}

/**
 * El dragend solo desprende si el gesto vio el puntero dentro y luego lo vio salir.
 * Un drop interior, un drag que muere al mover o un leave inicial no cuentan.
 * @param {boolean} dropHandled
 * @param {{ edge?: string }|null} exit
 * @param {boolean} sawInside
 * @returns {boolean}
 */
function shouldDetachTab(dropHandled, exit, sawInside) {
  if (dropHandled) return false;
  if (!sawInside) return false;
  return !!exit;
}

function lastPointerNearEdge(point, viewport) {
  const size = viewportSize(viewport);
  if (!point || !size) return false;
  const clientX = Number(point.clientX);
  const clientY = Number(point.clientY);
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return false;
  return clientX <= EDGE_EXIT_PX
    || clientY <= EDGE_EXIT_PX
    || clientX >= size.width - EDGE_EXIT_PX
    || clientY >= size.height - EDGE_EXIT_PX;
}

function exitFromPoint(clientX, clientY, viewport) {
  const size = viewportSize(viewport);
  if (!size) return null;
  return {
    edge: crossedEdge(clientX, clientY, size.width, size.height),
    clientX,
    clientY
  };
}

/**
 * En Linux el drag muere al cruzar el borde y el leave/end llega sin coordenadas
 * útiles, a menudo (0, 0). Si el último punto interior ya estaba junto al borde,
 * esa muerte cuenta como salida. Un drag que se cancela en el centro no.
 */
function resolveTabDragExit({
  exit,
  lastInside,
  dragEndEvent,
  viewport,
  linux
} = {}) {
  if (exit) return exit;
  if (dragEndEvent) {
    const endExit = pointerLeftOrReachedEdge({
      relatedTarget: dragEndEvent.relatedTarget == null ? null : dragEndEvent.relatedTarget,
      clientX: dragEndEvent.clientX,
      clientY: dragEndEvent.clientY
    }, viewport);
    if (endExit) return endExit;
  }
  if (!linux || !lastPointerNearEdge(lastInside, viewport)) return null;
  return exitFromPoint(lastInside.clientX, lastInside.clientY, viewport);
}

module.exports = {
  DETACH_NUDGE_PX,
  EDGE_EXIT_PX,
  pointerLeftWindow,
  pointerLeftOrReachedEdge,
  pointerInsideViewport,
  lastPointerNearEdge,
  crossedEdge,
  pointOutsideBounds,
  resolveDetachPoint,
  resolveTabDragExit,
  shouldForceOutside,
  shouldDetachTab
};
