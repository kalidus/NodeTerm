const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  isSafeStorageEncryptionAvailable,
  encryptSafeStorageString,
  decryptSafeStorageString
} = require('../../src/main/utils/safe-storage');

describe('safe-storage helper', () => {
  it('usa las APIs asíncronas cuando existen', async () => {
    const ss = {
      isAsyncEncryptionAvailable: async () => true,
      encryptStringAsync: async (value) => Buffer.from(`async:${value}`),
      decryptStringAsync: async (buf) => ({
        result: buf.toString().replace(/^async:/, ''),
        shouldReEncrypt: false
      }),
      isEncryptionAvailable: () => {
        throw new Error('no debe usarse la API síncrona');
      },
      encryptString: () => {
        throw new Error('no debe usarse la API síncrona');
      },
      decryptString: () => {
        throw new Error('no debe usarse la API síncrona');
      }
    };

    assert.equal(await isSafeStorageEncryptionAvailable(ss), true);
    const encrypted = await encryptSafeStorageString('secreto', ss);
    const decrypted = await decryptSafeStorageString(encrypted, ss);
    assert.equal(decrypted.result, 'secreto');
    assert.equal(decrypted.shouldReEncrypt, false);
  });

  it('acepta mocks síncronos de tests antiguos', async () => {
    const ss = {
      isEncryptionAvailable: () => true,
      encryptString: (value) => Buffer.from(`enc:${value}`),
      decryptString: (buf) => buf.toString().replace(/^enc:/, '')
    };

    assert.equal(await isSafeStorageEncryptionAvailable(ss), true);
    const encrypted = await encryptSafeStorageString('clave', ss);
    const decrypted = await decryptSafeStorageString(encrypted, ss);
    assert.equal(decrypted.result, 'clave');
  });

  it('en KWallet lee ciphertext síncrono si la API async no puede descifrarlo', async () => {
    const ss = {
      isAsyncEncryptionAvailable: async () => true,
      encryptStringAsync: async (value) => Buffer.from(`async:${value}`),
      decryptStringAsync: async () => {
        throw new Error('Error while decrypting the ciphertext provided to safeStorage.decryptStringAsync.');
      },
      decryptString: (buf) => buf.toString().replace(/^sync:/, '')
    };

    const decrypted = await decryptSafeStorageString(Buffer.from('sync:legado'), ss);
    assert.equal(decrypted.result, 'legado');
    assert.equal(decrypted.shouldReEncrypt, true);
  });

  it('devuelve false si el cifrado no está disponible', async () => {
    const ss = {
      isAsyncEncryptionAvailable: async () => false
    };
    assert.equal(await isSafeStorageEncryptionAvailable(ss), false);
    await assert.rejects(() => encryptSafeStorageString('x', ss), /no disponible/);
  });
});
