import i18n from './index.js';

export function translate(key, params = {}) {
  if (!key) return '';
  try {
    return i18n.t(key, params);
  } catch {
    return key;
  }
}

export function translateOr(key, fallback, params = {}) {
  const value = translate(key, params);
  if (!value || value === key) return fallback;
  return value;
}
