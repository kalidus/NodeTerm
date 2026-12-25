/**
 * Acceso unificado a safeStorage.
 * Electron 45 depreca las APIs síncronas; los tests siguen pudiendo
 * inyectar mocks con isEncryptionAvailable / encryptString / decryptString.
 *
 * En KDE/KWallet, la API async y la síncrona usan claves distintas
 * (electron#55760). 1.8.3 solo puede leer ciphertext de encryptString.
 * Mientras Electron 45 conserve esa API, en KWallet se cifra y se
 * reescribe con el formato síncrono; el resto de plataformas sigue
 * usando la API async.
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

function isKWalletBackend(safeStorageImpl) {
  const ss = resolveSafeStorage(safeStorageImpl);
  if (!ss || typeof ss.getSelectedStorageBackend !== 'function') return false;
  try {
    const backend = String(ss.getSelectedStorageBackend() || '').toLowerCase();
    return backend === 'kwallet' || backend === 'kwallet5' || backend === 'kwallet6';
  } catch (_) {
    return false;
  }
}

function isSyncEncryptionAvailable(ss) {
  if (!ss || typeof ss.encryptString !== 'function') return false;
  if (typeof ss.isEncryptionAvailable === 'function') {
    try {
      return !!ss.isEncryptionAvailable();
    } catch (_) {
      return false;
    }
  }
  return true;
}

function trySyncDecrypt(ss, buffer) {
  if (!ss || typeof ss.decryptString !== 'function') return null;
  try {
    return ss.decryptString(buffer);
  } catch (_) {
    return null;
  }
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
  if (isKWalletBackend(ss) && isSyncEncryptionAvailable(ss)) {
    return ss.encryptString(value);
  }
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
  const kwallet = isKWalletBackend(ss);

  if (typeof ss.decryptStringAsync === 'function') {
    try {
      const decrypted = await ss.decryptStringAsync(buffer);
      let result;
      let shouldReEncrypt = false;
      if (decrypted && typeof decrypted === 'object' && typeof decrypted.result === 'string') {
        result = decrypted.result;
        shouldReEncrypt = !!decrypted.shouldReEncrypt;
      } else {
        result = String(decrypted || '');
      }
      // Ciphertext escrito con encryptStringAsync: 1.8.3 no puede leerlo.
      if (kwallet && typeof ss.decryptString === 'function' && trySyncDecrypt(ss, buffer) == null) {
        shouldReEncrypt = true;
      }
      return { result, shouldReEncrypt };
    } catch (err) {
      if (!isPermanentAsyncDecryptError(err) || typeof ss.decryptString !== 'function') {
        throw err;
      }
      const result = ss.decryptString(buffer);
      // En KWallet el blob síncrono ya es el formato compatible; no migrar a async.
      return { result, shouldReEncrypt: !kwallet };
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
  decryptSafeStorageString,
  isKWalletBackend
};
