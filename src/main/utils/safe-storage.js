/**
 * Acceso unificado a safeStorage.
 * Electron 45 depreca las APIs síncronas; los tests siguen pudiendo
 * inyectar mocks con isEncryptionAvailable / encryptString / decryptString.
 *
 * En KDE/KWallet, decryptStringAsync no puede leer ciphertext escrito con
 * encryptString (claves distintas). Mientras Electron 45 conserve la API
 * síncrona, se usa como fallback y se marca shouldReEncrypt para migrar.
 */

function resolveSafeStorage(safeStorageImpl) {
  if (safeStorageImpl) return safeStorageImpl;
  try {
    return require('electron').safeStorage || null;
  } catch (_) {
    return null;
  }
}

function isPermanentAsyncDecryptError(err) {
  const message = String((err && err.message) || err || '');
  return /Error while decrypting the ciphertext provided to safeStorage\.decryptStringAsync/i.test(message);
}

async function isSafeStorageEncryptionAvailable(safeStorageImpl) {
  const ss = resolveSafeStorage(safeStorageImpl);
  if (!ss) return false;
  if (typeof ss.isAsyncEncryptionAvailable === 'function') {
    try {
      return !!(await ss.isAsyncEncryptionAvailable());
    } catch (_) {
      return false;
    }
  }
  if (typeof ss.isEncryptionAvailable === 'function') {
    return !!ss.isEncryptionAvailable();
  }
  return false;
}

async function encryptSafeStorageString(plainText, safeStorageImpl) {
  const ss = resolveSafeStorage(safeStorageImpl);
  if (!(await isSafeStorageEncryptionAvailable(ss))) {
    throw new Error('safeStorage no disponible');
  }
  const value = String(plainText);
  if (typeof ss.encryptStringAsync === 'function') {
    return ss.encryptStringAsync(value);
  }
  return ss.encryptString(value);
}

async function decryptSafeStorageString(encrypted, safeStorageImpl) {
  const ss = resolveSafeStorage(safeStorageImpl);
  if (!(await isSafeStorageEncryptionAvailable(ss))) {
    throw new Error('safeStorage no disponible');
  }
  const buffer = Buffer.isBuffer(encrypted) ? encrypted : Buffer.from(encrypted);

  if (typeof ss.decryptStringAsync === 'function') {
    try {
      const decrypted = await ss.decryptStringAsync(buffer);
      if (decrypted && typeof decrypted === 'object' && typeof decrypted.result === 'string') {
        return {
          result: decrypted.result,
          shouldReEncrypt: !!decrypted.shouldReEncrypt
        };
      }
      return { result: String(decrypted || ''), shouldReEncrypt: false };
    } catch (err) {
      if (!isPermanentAsyncDecryptError(err) || typeof ss.decryptString !== 'function') {
        throw err;
      }
      const result = ss.decryptString(buffer);
      return { result, shouldReEncrypt: true };
    }
  }

  return {
    result: ss.decryptString(buffer),
    shouldReEncrypt: false
  };
}

module.exports = {
  isSafeStorageEncryptionAvailable,
  encryptSafeStorageString,
  decryptSafeStorageString
};
