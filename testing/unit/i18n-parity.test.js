const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const LOCALES_DIR = path.join(__dirname, '../../src/i18n/locales');
const NAMESPACES = ['common', 'dialogs', 'settings', 'home', 'tools', 'vault', 'notes', 'session', 'palette'];

function collectKeys(value, prefix = '') {
  if (!value || typeof value !== 'object') {
    return prefix ? [prefix] : [];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => collectKeys(item, `${prefix}[${index}]`));
  }
  return Object.keys(value).flatMap((key) => {
    const next = prefix ? `${prefix}.${key}` : key;
    const child = value[key];
    if (child && typeof child === 'object') {
      return collectKeys(child, next);
    }
    return [next];
  });
}

function readPath(tree, key) {
  return key.split(/\.|\[|\]/).filter(Boolean).reduce((acc, part) => acc?.[part], tree);
}

function readLocale(locale, namespace) {
  const file = path.join(LOCALES_DIR, locale, `${namespace}.json`);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

describe('i18n parity', () => {
  for (const namespace of NAMESPACES) {
    it(`${namespace} tiene las mismas claves en es y en`, () => {
      const es = collectKeys(readLocale('es', namespace)).sort();
      const en = collectKeys(readLocale('en', namespace)).sort();
      assert.deepStrictEqual(en, es);
      for (const key of es) {
        const esVal = readPath(readLocale('es', namespace), key);
        const enVal = readPath(readLocale('en', namespace), key);
        assert.equal(typeof esVal, 'string', `${namespace}.${key} ES debe ser string`);
        assert.equal(typeof enVal, 'string', `${namespace}.${key} EN debe ser string`);
        assert.ok(String(esVal).trim(), `${namespace}.${key} ES vacío`);
        assert.ok(String(enVal).trim(), `${namespace}.${key} EN vacío`);
      }
    });
  }
});
