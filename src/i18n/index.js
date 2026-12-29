/**
 * I18nService - Sistema de internacionalización para NodeTerm
 * Singleton que maneja traducciones, cambio de idioma y persistencia
 */

import esCommon from './locales/es/common.json' with { type: 'json' };
import esDialogs from './locales/es/dialogs.json' with { type: 'json' };
import esSettings from './locales/es/settings.json' with { type: 'json' };
import esHome from './locales/es/home.json' with { type: 'json' };
import esTools from './locales/es/tools.json' with { type: 'json' };
import esVault from './locales/es/vault.json' with { type: 'json' };
import esNotes from './locales/es/notes.json' with { type: 'json' };
import esSession from './locales/es/session.json' with { type: 'json' };
import esPalette from './locales/es/palette.json' with { type: 'json' };

import enCommon from './locales/en/common.json' with { type: 'json' };
import enDialogs from './locales/en/dialogs.json' with { type: 'json' };
import enSettings from './locales/en/settings.json' with { type: 'json' };
import enHome from './locales/en/home.json' with { type: 'json' };
import enTools from './locales/en/tools.json' with { type: 'json' };
import enVault from './locales/en/vault.json' with { type: 'json' };
import enNotes from './locales/en/notes.json' with { type: 'json' };
import enSession from './locales/en/session.json' with { type: 'json' };
import enPalette from './locales/en/palette.json' with { type: 'json' };

const unwrap = (mod) => mod?.default || mod;

export const I18N_NAMESPACES = [
  'common',
  'dialogs',
  'settings',
  'home',
  'tools',
  'vault',
  'notes',
  'session',
  'palette'
];

export const I18N_LOCALES = ['es', 'en'];

const allTranslations = {
  es: {
    common: unwrap(esCommon),
    dialogs: unwrap(esDialogs),
    settings: unwrap(esSettings),
    home: unwrap(esHome),
    tools: unwrap(esTools),
    vault: unwrap(esVault),
    notes: unwrap(esNotes),
    session: unwrap(esSession),
    palette: unwrap(esPalette)
  },
  en: {
    common: unwrap(enCommon),
    dialogs: unwrap(enDialogs),
    settings: unwrap(enSettings),
    home: unwrap(enHome),
    tools: unwrap(enTools),
    vault: unwrap(enVault),
    notes: unwrap(enNotes),
    session: unwrap(enSession),
    palette: unwrap(enPalette)
  }
};

function detectDefaultLocale() {
  try {
    const savedLocale = typeof localStorage !== 'undefined' ? localStorage.getItem('app_locale') : null;
    if (savedLocale && I18N_LOCALES.includes(savedLocale)) {
      return savedLocale;
    }
  } catch {
    /* ignore */
  }

  const systemLocale = (typeof navigator !== 'undefined' && (navigator.language || navigator.userLanguage))
    ? navigator.language.toLowerCase().split('-')[0]
    : 'en';

  return systemLocale === 'es' ? 'es' : 'en';
}

function lookupPath(tree, path) {
  let value = tree;
  for (const part of path) {
    if (value === undefined || value === null) return undefined;
    value = value[part];
  }
  return value;
}

function interpolate(value, params) {
  if (typeof value !== 'string' || !params || Object.keys(params).length === 0) {
    return value;
  }
  return value
    .replace(/\{\{(\w+)\}\}/g, (match, paramKey) => (
      params[paramKey] !== undefined ? params[paramKey] : match
    ))
    .replace(/\{(\w+)\}/g, (match, paramKey) => (
      params[paramKey] !== undefined ? params[paramKey] : match
    ));
}

class I18nService {
  constructor() {
    const defaultLocale = detectDefaultLocale();
    this.currentLocale = defaultLocale;
    this.translations = allTranslations[defaultLocale] || allTranslations.en;
    this.listeners = new Set();
    this.isInitialized = false;
  }

  async init() {
    if (this.isInitialized) return;
    this.isInitialized = true;
    try {
      if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.lang = this.currentLocale;
      }
    } catch {
      /* ignore */
    }
    this.syncNativeLocale();
  }

  syncNativeLocale() {
    try {
      window.electron?.ipcRenderer?.send?.('app:locale-changed', this.currentLocale);
    } catch {
      /* ignore */
    }
  }

  isValidLocale(locale) {
    return I18N_LOCALES.includes(locale);
  }

  getAvailableLocales() {
    return [
      { code: 'es', name: 'Español', flag: '🇪🇸' },
      { code: 'en', name: 'English', flag: '🇬🇧' }
    ];
  }

  async setLocale(locale) {
    if (!this.isValidLocale(locale)) {
      console.warn(`[i18n] Locale no válido: ${locale}, usando 'en'`);
      locale = 'en';
    }

    this.currentLocale = locale;
    this.translations = allTranslations[locale] || allTranslations.en;

    try {
      localStorage.setItem('app_locale', locale);
    } catch {
      /* ignore */
    }

    try {
      if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.lang = locale;
      }
    } catch {
      /* ignore */
    }

    this.syncNativeLocale();

    this.notifyListeners();
  }

  t(key, params = {}) {
    try {
      if (!key) return '';

      if (!this.translations || Object.keys(this.translations).length === 0) {
        this.translations = allTranslations.en || {};
      }

      const parts = key.split('.');
      let namespace = 'common';
      let path = parts;

      if (this.translations && this.translations[parts[0]]) {
        namespace = parts[0];
        path = parts.slice(1);
      }

      let value = lookupPath(this.translations[namespace], path);

      if ((value === undefined || value === null) && this.currentLocale !== 'en') {
        value = lookupPath(allTranslations.en?.[namespace], path);
      }

      if (value === undefined || value === null) {
        return key;
      }

      return interpolate(value, params);
    } catch (error) {
      console.error(`[i18n] Error en traducción para clave '${key}':`, error);
      return key;
    }
  }

  subscribe(callback) {
    this.listeners.add(callback);
    return () => {
      this.listeners.delete(callback);
    };
  }

  notifyListeners() {
    this.listeners.forEach((callback) => {
      try {
        callback(this.currentLocale);
      } catch (error) {
        console.error('[i18n] Error en listener:', error);
      }
    });
  }

  getLocale() {
    return this.currentLocale;
  }
}

const i18n = new I18nService();

export default i18n;
export { i18n };
