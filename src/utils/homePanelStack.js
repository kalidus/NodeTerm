const SENTINEL_Z = 900000;

let seq = 0;
let gestureCount = 0;

export function noteHomePanelZ(z) {
  const n = Number(z);
  if (!Number.isFinite(n) || n >= SENTINEL_Z) return seq;
  if (n > seq) seq = n;
  return seq;
}

export function allocHomePanelZ() {
  seq += 1;
  return seq;
}

/** True while any Home panel is being dragged or resized. */
export function isHomePanelGesturing() {
  return gestureCount > 0;
}

export function beginHomePanelGesture() {
  gestureCount += 1;
  return gestureCount;
}

export function endHomePanelGesture() {
  gestureCount = Math.max(0, gestureCount - 1);
  return gestureCount;
}
