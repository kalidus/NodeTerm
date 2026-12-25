const path = require('path');
const fs = require('fs');
const os = require('os');
const { app, safeStorage } = require('electron');
const { normalizeSplashStyle } = require('./splash-styles');
const {
  isSafeStorageEncryptionAvailable,
  encryptSafeStorageString,
  decryptSafeStorageString
} = require('./safe-storage');

/**
 * Utilidades para manejo de archivos y rutas
 * - Obtener rutas de preferencias
 * - Manejo seguro de archivos del sistema
 */

let cachedDataDir = null;
let appDataFallbackLogged = false;

/**
 * Carpeta de datos de aplicación equivalente a app.getPath('appData'),
 * sin crear ~/.nodeterm si Electron todavía no puede resolver la ruta.
 */
function resolvePlatformAppDataDir() {
  if (process.platform === 'win32') {
    return process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support');
  }
  const xdg = typeof process.env.XDG_CONFIG_HOME === 'string' ? process.env.XDG_CONFIG_HOME.trim() : '';
  return xdg || path.join(os.homedir(), '.config');
}

/**
 * Obtiene el directorio de datos centralizado de NodeTerm en la carpeta estándar de AppData
 * @returns {string} Ruta absoluta del directorio de datos
 */
function getNodeTermDataDir() {
  if (cachedDataDir) return cachedDataDir;

  let appDataDir = '';
  try {
    if (app && typeof app.getPath === 'function') {
      appDataDir = app.getPath('appData');
    }
  } catch (e) {
    if (!appDataFallbackLogged) {
      appDataFallbackLogged = true;
      console.warn(`⚠️ [DataDir] app.getPath('appData') no disponible, usando la ruta estándar del sistema: ${e.message}`);
    }
  }

  if (!appDataDir) {
    appDataDir = resolvePlatformAppDataDir();
  }

  const dir = path.join(appDataDir, 'nodeterm');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  cachedDataDir = dir;
  return dir;
}

/**
 * Migra los datos de la carpeta antigua (~/.nodeterm) a la nueva (%APPDATA%/nodeterm)
 * y borra la carpeta antigua una vez finalizado el proceso de migración.
 */
function migrateDataFromHomeDir() {
  migrateDataFromHomeDirAsync().catch((err) => {
    console.error(`❌ [Migration] Error crítico durante migración:`, err.message);
  });
}

const LEGACY_HOME_MIGRATION_MARKER = '.legacy-home-migrated';

async function removeLegacyHomeDir(oldDir, { announce }) {
  try {
    await fs.promises.rm(oldDir, { recursive: true, force: true });
    if (announce) {
      console.log(`🧹 [Migration] Carpeta antigua ${oldDir} eliminada con éxito.`);
    }
  } catch {
    if (announce) {
      console.warn(`⚠️ [Migration] No se pudo borrar la carpeta antigua, renombrando...`);
    }
    try {
      await fs.promises.rename(oldDir, `${oldDir}.bak`);
    } catch (_) { /* noop */ }
  }
}

/**
 * Migración en background (no bloquea app.ready).
 * Una carpeta ~/.nodeterm vacía se elimina sin aviso: no hay datos que copiar.
 */
async function migrateDataFromHomeDirAsync() {
  const oldDir = path.join(os.homedir(), '.nodeterm');
  const newDir = getNodeTermDataDir();

  if (path.resolve(oldDir) === path.resolve(newDir)) return;
  try {
    await fs.promises.access(oldDir);
  } catch {
    return;
  }

  let files = [];
  try {
    files = await fs.promises.readdir(oldDir);
  } catch {
    return;
  }

  if (files.length === 0) {
    await removeLegacyHomeDir(oldDir, { announce: false });
    return;
  }

  const markerPath = path.join(newDir, LEGACY_HOME_MIGRATION_MARKER);
  let alreadyMigrated = false;
  try {
    await fs.promises.access(markerPath);
    alreadyMigrated = true;
  } catch {
    alreadyMigrated = false;
  }

  if (!alreadyMigrated) {
    console.log(`📦 [Migration] Migrando datos de NodeTerm desde: ${oldDir} hacia: ${newDir}`);
  }

  await fs.promises.mkdir(newDir, { recursive: true });

  const copyRecursive = async (src, dest) => {
    const stats = await fs.promises.stat(src);
    if (stats.isDirectory()) {
      await fs.promises.mkdir(dest, { recursive: true });
      const children = await fs.promises.readdir(src);
      for (const child of children) {
        await copyRecursive(path.join(src, child), path.join(dest, child));
      }
    } else if (stats.isFile()) {
      try {
        await fs.promises.access(dest);
      } catch {
        await fs.promises.copyFile(src, dest);
      }
    }
  };

  let migratedAny = false;
  for (const file of files) {
    const srcPath = path.join(oldDir, file);
    const destPath = path.join(newDir, file);
    try {
      await copyRecursive(srcPath, destPath);
      migratedAny = true;
      if (!alreadyMigrated) {
        console.log(`📦 [Migration] Migrado: ${file}`);
      }
    } catch (err) {
      console.error(`❌ [Migration] Error migrando ${file}:`, err.message);
    }
  }

  if (migratedAny && !alreadyMigrated) {
    try {
      await fs.promises.writeFile(markerPath, new Date().toISOString(), 'utf8');
    } catch (err) {
      console.warn(`⚠️ [Migration] No se pudo guardar el marcador de migración: ${err.message}`);
    }
  }

  await removeLegacyHomeDir(oldDir, { announce: !alreadyMigrated && migratedAny });
}

const APP_DATA_ENC_PREFIX = 'NTENC:';

function trimBom(str) {
  return str.replace(/^\uFEFF/, '').trim();
}

function isLikelyJsonText(str) {
  const t = trimBom(str);
  return t.startsWith('{') || t.startsWith('[');
}

/**
 * Cifrado con safeStorage (válido solo dentro del mismo userData / instancia primaria).
 * No usar para app-data.json compartido entre instancias.
 */
async function encryptStringSecurely(str) {
  if (!str) return '';
  if (await isSafeStorageEncryptionAvailable(safeStorage)) {
    try {
      const encryptedBuffer = await encryptSafeStorageString(str, safeStorage);
      return APP_DATA_ENC_PREFIX + encryptedBuffer.toString('base64');
    } catch (err) {
      console.error('❌ [Security] Falló la encriptación de safeStorage:', err.message);
      return str;
    }
  }
  return str;
}

async function decryptStringSecurelyDetailed(str) {
  if (!str) return { plaintext: '', shouldReEncrypt: false };
  const trimmed = trimBom(str);

  if (isLikelyJsonText(trimmed)) {
    return { plaintext: trimmed, shouldReEncrypt: false };
  }

  let payload = trimmed;
  if (payload.startsWith(APP_DATA_ENC_PREFIX)) {
    payload = payload.slice(APP_DATA_ENC_PREFIX.length);
  }

  if (await isSafeStorageEncryptionAvailable(safeStorage)) {
    const buffer = Buffer.from(payload, 'base64');
    const { result: decrypted, shouldReEncrypt } = await decryptSafeStorageString(buffer, safeStorage);
    if (!isLikelyJsonText(decrypted)) {
      throw new Error('Contenido desencriptado no es JSON válido');
    }
    return { plaintext: decrypted, shouldReEncrypt: !!shouldReEncrypt };
  }

  throw new Error('No se pudo desencriptar con safeStorage');
}

async function decryptStringSecurely(str) {
  const { plaintext } = await decryptStringSecurelyDetailed(str);
  return plaintext;
}

/**
 * Serializa app-data.json en JSON plano (legible por todas las instancias).
 * Los valores sensibles ya van cifrados dentro del payload (connections_encrypted, etc.).
 */
function serializeAppDataFile(data) {
  return JSON.stringify(data);
}

/**
 * Intenta descifrar formato legacy (safeStorage) — solo la instancia primaria puede hacerlo.
 */
async function decryptLegacySafeStoragePayload(trimmed) {
  let payload = trimmed;
  if (payload.startsWith(APP_DATA_ENC_PREFIX)) {
    payload = payload.slice(APP_DATA_ENC_PREFIX.length);
  }
  if (!(await isSafeStorageEncryptionAvailable(safeStorage))) {
    throw new Error('safeStorage no disponible para formato legacy');
  }
  const buffer = Buffer.from(payload, 'base64');
  const { result: decrypted } = await decryptSafeStorageString(buffer, safeStorage);
  if (!isLikelyJsonText(decrypted)) {
    throw new Error('Contenido legacy desencriptado no es JSON');
  }
  return decrypted;
}

function isAppDataPlainJson(raw) {
  return isLikelyJsonText(trimBom(raw));
}

/**
 * Lee y parsea app-data.json (JSON plano compartido; legacy safeStorage solo en instancia primaria).
 */
async function parseAppDataFileContent(raw) {
  const trimmed = trimBom(raw);
  if (!trimmed) {
    throw new Error('app-data vacío');
  }

  if (isLikelyJsonText(trimmed)) {
    return JSON.parse(trimmed);
  }

  const isSecondary = process.env.NODETERM_IS_SECONDARY_INSTANCE === 'true';
  if (isSecondary) {
    throw new Error(
      'app-data en formato legacy (safeStorage). Abre primero la ventana principal para migrar el archivo.'
    );
  }

  const plaintext = await decryptLegacySafeStoragePayload(trimmed);
  return JSON.parse(plaintext);
}

/**
 * Obtiene la ruta del archivo de preferencias de Guacd
 * @returns {string|null} Ruta del archivo de preferencias o null si hay error
 */
function getGuacdPrefPath() {
  try {
    return path.join(getNodeTermDataDir(), 'guacd-preferences.json');
  } catch {
    return null;
  }
}

/**
 * Guarda la preferencia del método Guacd de forma persistente
 * @param {string} method - Método preferido (docker|wsl|native|mock)
 * @returns {Promise<boolean>} true si se guardó exitosamente
 */
async function savePreferredGuacdMethod(method) {
  const prefPath = getGuacdPrefPath();
  if (!prefPath) return false;
  try {
    const dir = path.dirname(prefPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    
    let existingPrefs = {};
    try {
      if (fs.existsSync(prefPath)) {
        existingPrefs = JSON.parse(fs.readFileSync(prefPath, 'utf8') || '{}');
      }
    } catch {}

    existingPrefs.preferredMethod = method;
    fs.writeFileSync(prefPath, JSON.stringify(existingPrefs, null, 2), 'utf8');
    return true;
  } catch { 
    return false; 
  }
}

/**
 * Carga la preferencia del método Guacd desde el archivo persistente
 * @returns {Promise<string|null>} Método preferido o null si no existe
 */
async function loadPreferredGuacdMethod() {
  const prefPath = getGuacdPrefPath();
  if (!prefPath) return null;
  try {
    if (!fs.existsSync(prefPath)) return null;
    const raw = fs.readFileSync(prefPath, 'utf8');
    const json = JSON.parse(raw || '{}');
    const m = String(json.preferredMethod || '').toLowerCase();
    return (m === 'docker' || m === 'wsl' || m === 'native' || m === 'mock') ? m : null;
  } catch { 
    return null; 
  }
}

/**
 * Guarda si el servicio Guacamole está habilitado
 * @param {boolean} enabled - Estado habilitado o no
 * @returns {Promise<boolean>} true si se guardó exitosamente
 */
async function saveGuacamoleEnabled(enabled) {
  const prefPath = getGuacdPrefPath();
  if (!prefPath) return false;
  try {
    const dir = path.dirname(prefPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    
    let existingPrefs = {};
    try {
      if (fs.existsSync(prefPath)) {
        existingPrefs = JSON.parse(fs.readFileSync(prefPath, 'utf8') || '{}');
      }
    } catch {}
    
    existingPrefs.enabled = !!enabled;
    fs.writeFileSync(prefPath, JSON.stringify(existingPrefs, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

/**
 * Carga si el servicio Guacamole está habilitado
 * @returns {Promise<boolean>} false por defecto
 */
async function loadGuacamoleEnabled() {
  return loadGuacamoleEnabledSync();
}

/**
 * Carga de forma síncrona si Guacamole está habilitado
 * @returns {boolean} false por defecto
 */
function loadGuacamoleEnabledSync() {
  const prefPath = getGuacdPrefPath();
  if (!prefPath) return false;
  try {
    if (!fs.existsSync(prefPath)) return false;
    const raw = fs.readFileSync(prefPath, 'utf8');
    const json = JSON.parse(raw || '{}');
    return json.enabled === true;
  } catch {
    return false;
  }
}

/**
 * Guarda el timeout de inactividad de guacd de forma persistente
 * @param {number} timeoutMs - Timeout en milisegundos (0 = desactivado)
 * @returns {Promise<boolean>} true si se guardó exitosamente
 */
async function saveGuacdInactivityTimeout(timeoutMs) {
  const prefPath = getGuacdPrefPath();
  if (!prefPath) return false;
  try {
    const dir = path.dirname(prefPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    
    // Leer preferencias existentes para no sobrescribirlas
    let existingPrefs = {};
    try {
      if (fs.existsSync(prefPath)) {
        existingPrefs = JSON.parse(fs.readFileSync(prefPath, 'utf8') || '{}');
      }
    } catch {}
    
    // Actualizar solo el timeout
    existingPrefs.inactivityTimeoutMs = timeoutMs;
    fs.writeFileSync(prefPath, JSON.stringify(existingPrefs, null, 2), 'utf8');
    return true;
  } catch { 
    return false; 
  }
}

/**
 * Carga el timeout de inactividad de guacd desde el archivo persistente
 * @returns {Promise<number|null>} Timeout en ms o null si no existe
 */
async function loadGuacdInactivityTimeout() {
  const prefPath = getGuacdPrefPath();
  if (!prefPath) return null;
  try {
    if (!fs.existsSync(prefPath)) return null;
    const raw = fs.readFileSync(prefPath, 'utf8');
    const json = JSON.parse(raw || '{}');
    const timeout = json.inactivityTimeoutMs;
    if (typeof timeout === 'number' && timeout >= 0) {
      return timeout;
    }
    return null;
  } catch { 
    return null; 
  }
}

/**
 * Obtiene la ruta del archivo de preferencias de Splash Screen
 * @returns {string|null} Ruta del archivo de preferencias o null si hay error
 */
function getSplashPrefPath() {
  try {
    return path.join(getNodeTermDataDir(), 'splash-preferences.json');
  } catch {
    return null;
  }
}

/**
 * Guarda la preferencia de estilo de Splash Screen (IDs unificados con unlock).
 * @param {string} style
 * @returns {Promise<boolean>}
 */
async function savePreferredSplashStyle(style) {
  const prefPath = getSplashPrefPath();
  if (!prefPath) return false;
  try {
    const dir = path.dirname(prefPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const preferredStyle = normalizeSplashStyle(style);
    fs.writeFileSync(prefPath, JSON.stringify({ preferredStyle }, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

/**
 * Carga la preferencia de estilo de Splash Screen
 * @returns {Promise<string>} Estilo preferido o 'classic' por defecto
 */
async function loadPreferredSplashStyle() {
  return loadPreferredSplashStyleSync();
}

/**
 * Carga de forma síncrona el estilo de Splash Screen.
 * Migra IDs legacy y reescribe el JSON si hace falta.
 * @returns {string}
 */
function loadPreferredSplashStyleSync() {
  const prefPath = getSplashPrefPath();
  if (!prefPath) return normalizeSplashStyle('classic');
  try {
    if (!fs.existsSync(prefPath)) return normalizeSplashStyle('classic');
    const raw = fs.readFileSync(prefPath, 'utf8');
    const json = JSON.parse(raw || '{}');
    const rawStyle = String(json.preferredStyle || '').toLowerCase().trim();
    const preferredStyle = normalizeSplashStyle(rawStyle);
    if (rawStyle && rawStyle !== preferredStyle) {
      try {
        fs.writeFileSync(prefPath, JSON.stringify({ preferredStyle }, null, 2), 'utf8');
      } catch {
        /* noop */
      }
    }
    return preferredStyle;
  } catch {
    return normalizeSplashStyle('classic');
  }
}

module.exports = {
  getGuacdPrefPath,
  savePreferredGuacdMethod,
  loadPreferredGuacdMethod,
  saveGuacamoleEnabled,
  loadGuacamoleEnabled,
  loadGuacamoleEnabledSync,
  saveGuacdInactivityTimeout,
  loadGuacdInactivityTimeout,
  getNodeTermDataDir,
  migrateDataFromHomeDir,
  migrateDataFromHomeDirAsync,
  encryptStringSecurely,
  decryptStringSecurely,
  decryptStringSecurelyDetailed,
  serializeAppDataFile,
  parseAppDataFileContent,
  isAppDataPlainJson,
  savePreferredSplashStyle,
  loadPreferredSplashStyle,
  loadPreferredSplashStyleSync,
  APP_DATA_ENC_PREFIX
};

