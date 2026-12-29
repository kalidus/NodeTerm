'use strict';

const esDialogs = require('../i18n/locales/es/dialogs.json');
const enDialogs = require('../i18n/locales/en/dialogs.json');

function graphicsLocale() {
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('app_locale') : null;
    if (saved === 'es' || saved === 'en') return saved;
  } catch (err) {
    /* ignore */
  }
  try {
    const lang = typeof navigator !== 'undefined' && (navigator.language || navigator.userLanguage);
    if (lang) return String(lang).toLowerCase().split('-')[0] === 'es' ? 'es' : 'en';
  } catch (err) {
    /* ignore */
  }
  return 'en';
}

function graphicsLabel(mode, fallback) {
  try {
    const catalog = graphicsLocale() === 'es' ? esDialogs : enDialogs;
    const value = catalog?.rdp?.graphics?.[mode];
    return typeof value === 'string' && value ? value : fallback;
  } catch (err) {
    return fallback;
  }
}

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
  if (mode === 'bitmap') return graphicsLabel('bitmap', 'Clásico');
  if (mode === 'progressive') return graphicsLabel('progressive', 'Progressive');
  return graphicsLabel('egfx', 'Moderno');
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
