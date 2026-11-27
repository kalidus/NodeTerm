'use strict';

/**
 * Preferencia de gráficos IronRDP por conexión.
 * - egfx: EGFX + H.264 (WebCodecs) cuando el servidor lo ofrece
 * - progressive: EGFX sin AVC (RFX Progressive) — mejor tecleo en KRDP
 * - bitmap: Fast-Path clásico sin canal Graphics
 */
function normalizeIronRdpGraphics(value) {
  if (value === 'bitmap' || value === 'progressive' || value === 'egfx') return value;
  return 'egfx';
}

function isIronRdpEgfxEnabled(value) {
  const mode = normalizeIronRdpGraphics(value);
  return mode === 'egfx' || mode === 'progressive';
}

function ironRdpGraphicsLabel(value) {
  const mode = normalizeIronRdpGraphics(value);
  if (mode === 'bitmap') return 'Clásico';
  if (mode === 'progressive') return 'Progressive';
  return 'Moderno';
}

/** Ciclo UI: Moderno → Progressive → Clásico → Moderno */
function nextIronRdpGraphics(value) {
  const mode = normalizeIronRdpGraphics(value);
  if (mode === 'egfx') return 'progressive';
  if (mode === 'progressive') return 'bitmap';
  return 'egfx';
}

module.exports = {
  normalizeIronRdpGraphics,
  isIronRdpEgfxEnabled,
  ironRdpGraphicsLabel,
  nextIronRdpGraphics
};
