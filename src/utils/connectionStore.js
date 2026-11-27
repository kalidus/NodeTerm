// Simple connection store backed by localStorage for favorites and recents
// Supports SSH, RDP (rdp-guacamole), Explorer (SSH-based file explorer) and Groups

import favoriteGroupsStore from './favoriteGroupsStore.js';

const SECRET_OR_DOC_TYPES = ['password', 'secret', 'crypto_wallet', 'api_key', 'secure_note', 'document', 'quick-note'];
export const SIDEBAR_FOLDER_FAVORITE_TYPE = 'sidebar-folder';
const SIDEBAR_FOLDER_SOURCES = ['connections', 'passwords', 'documents'];

/** Campos que no deben persistirse en historial/favoritos (el vault/árbol cifrado es la fuente de verdad). */
const SENSITIVE_HISTORY_FIELDS = [
  'password',
  'privateKey',
  'sshPassword',
  'passphrase',
  'notes',
  'content',
  'noteContent',
  'seedPhrase',
  'apiKey',
  'apiSecret',
  'privateKeyPath',
  'jumpPassword',
  'jumpPrivateKey'
];

const FAVORITES_KEY = 'nodeterm_favorite_connections';
const RECENTS_KEY = 'nodeterm_connection_history';
const RECENT_PASSWORDS_KEY = 'nodeterm_recent_passwords';

// Default max recents if caller does not specify
// Aumentado a 200 para permitir mostrar muchas más conexiones recientes
const DEFAULT_RECENTS_LIMIT = 80;

// Single event name for updates (favorites or recents)
const UPDATED_EVENT = 'connections-updated';

// Suscriptores directos para recents (respaldo al evento, por si falla en algún entorno)
const recentsListeners = new Set();
let historyScrubMigrated = false;

function safeParse(json, fallback) {
  try {
    if (!json) return fallback;
    return JSON.parse(json);
  } catch (_) {
    return fallback;
  }
}

// 🚀 OPTIMIZACIÓN: Caché en memoria para evitar llamadas síncronas repetidas a localStorage.getItem y JSON.parse
let cachedFavorites = null;
let cachedFavoriteIds = null;
let cachedRecents = null;
let cachedRecentPasswords = null;

export function invalidateConnectionStoreCache(key = null) {
  if (!key || key === FAVORITES_KEY) {
    cachedFavorites = null;
    cachedFavoriteIds = null;
  }
  if (!key || key === RECENTS_KEY) {
    cachedRecents = null;
  }
  if (!key || key === RECENT_PASSWORDS_KEY) {
    cachedRecentPasswords = null;
  }
  if (!key) {
    historyScrubMigrated = false;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (!e.key || e.key === FAVORITES_KEY || e.key === RECENTS_KEY || e.key === RECENT_PASSWORDS_KEY) {
      invalidateConnectionStoreCache(e.key);
    }
  });
}

function redactSensitiveFields(item) {
  if (!item || typeof item !== 'object') return item;
  const scrubbed = { ...item };
  for (const field of SENSITIVE_HISTORY_FIELDS) {
    if (field in scrubbed) {
      delete scrubbed[field];
    }
  }
  return scrubbed;
}

/** True si aún hay claves sensibles (aunque estén vacías) — fuerza migración a omitirlas. */
function itemHasSensitiveKeys(item) {
  if (!item || typeof item !== 'object') return false;
  return SENSITIVE_HISTORY_FIELDS.some((field) => field in item);
}

function scrubListInPlace(key, list) {
  if (!Array.isArray(list) || list.length === 0) return list;
  let changed = false;
  const scrubbed = list.map((item) => {
    if (!itemHasSensitiveKeys(item)) return item;
    changed = true;
    return redactSensitiveFields(item);
  });
  if (changed) {
    saveList(key, scrubbed);
    return scrubbed;
  }
  return list;
}

function migrateHistoryScrubOnce() {
  if (historyScrubMigrated || typeof localStorage === 'undefined') return;
  historyScrubMigrated = true;
  try {
    scrubListInPlace(FAVORITES_KEY, safeParse(localStorage.getItem(FAVORITES_KEY), []));
    scrubListInPlace(RECENTS_KEY, safeParse(localStorage.getItem(RECENTS_KEY), []));
    scrubListInPlace(RECENT_PASSWORDS_KEY, safeParse(localStorage.getItem(RECENT_PASSWORDS_KEY), []));
  } catch (_) {
    /* noop */
  }
}

function loadList(key) {
  migrateHistoryScrubOnce();

  if (key === FAVORITES_KEY && cachedFavorites !== null) {
    return cachedFavorites;
  }
  if (key === RECENTS_KEY && cachedRecents !== null) {
    return cachedRecents;
  }
  if (key === RECENT_PASSWORDS_KEY && cachedRecentPasswords !== null) {
    return cachedRecentPasswords;
  }

  const parsed = safeParse(localStorage.getItem(key), []);
  if (key === FAVORITES_KEY) {
    cachedFavorites = parsed;
    cachedFavoriteIds = new Set(parsed.map(f => f.id).filter(Boolean));
  } else if (key === RECENTS_KEY) {
    cachedRecents = parsed;
  } else if (key === RECENT_PASSWORDS_KEY) {
    cachedRecentPasswords = parsed;
  }
  return parsed;
}

function saveList(key, list) {
  if (key === FAVORITES_KEY) {
    cachedFavorites = list;
    cachedFavoriteIds = new Set(list.map(f => f.id).filter(Boolean));
  } else if (key === RECENTS_KEY) {
    cachedRecents = list;
  } else if (key === RECENT_PASSWORDS_KEY) {
    cachedRecentPasswords = list;
  }

  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch (err) {
    console.warn(`[connectionStore] Error persistiendo ${key} en localStorage:`, err);
  }

  // Notify listeners in UI
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(UPDATED_EVENT, { detail: { key } }));
  }
  // Notificación directa para recents (respaldo, misma ejecución síncrona)
  if (key === RECENTS_KEY) {
    recentsListeners.forEach((fn) => {
      try { fn(); } catch (e) { /* noop */ }
    });
  }
}

export function sidebarFolderFavoriteId(source, nodeKey) {
  const safeSource = SIDEBAR_FOLDER_SOURCES.includes(source) ? source : 'connections';
  return `${SIDEBAR_FOLDER_FAVORITE_TYPE}:${safeSource}:${encodeURIComponent(String(nodeKey ?? ''))}`;
}

export function canFavoriteSidebarFolder(node) {
  if (!node || node.key == null || node.key === '') return false;
  if (node.data?.virtual || node.data?.isShowMoreBtn) return false;
  if (node.isFavoritesRoot || node.isFavoriteGroupFolder || node.isFavoriteFolderShortcut || node.isFavoriteProjection || node.isFavoriteFolderProjection) return false;
  const key = String(node.key);
  if (key === '__favorites_root__' || key.startsWith('__fav_group__') || key.startsWith('__fav_proj__') || key.startsWith('__fav_shortcut__')) return false;
  const dataType = node.data?.type || node.type;
  if (dataType === 'vault-root') return false;
  return true;
}

export function sidebarFolderFavoriteFromNode(node, source, vaultId) {
  if (!canFavoriteSidebarFolder(node)) return null;
  const safeSource = SIDEBAR_FOLDER_SOURCES.includes(source) ? source : 'connections';
  const nodeKey = String(node.key);
  return {
    type: SIDEBAR_FOLDER_FAVORITE_TYPE,
    source: safeSource,
    nodeKey,
    id: sidebarFolderFavoriteId(safeSource, nodeKey),
    name: node.label || node.name || 'Carpeta',
    color: node.color || undefined,
    folderIcon: (node.folderIcon && node.folderIcon !== 'general') ? node.folderIcon : (node.data?.folderIcon || null),
    vaultId: vaultId || node.vaultId || node.data?.vaultId || undefined
  };
}

function normalizePort(type, port) {
  if (port) return parseInt(port, 10);
  if (type === 'ssh' || type === 'explorer' || type === 'sftp' || type === 'scp') return 22;
  if (type === 'ftp') return 21;
  if (type === 'rdp-guacamole' || type === 'rdp') return 3389;
  if (type === 'vnc-guacamole' || type === 'vnc') return 5900;
  return 0;
}

function buildId({ type, host, hostname, username, port }) {
  let t = type === 'rdp' ? 'rdp-guacamole' : type; // normalize
  t = t === 'vnc' ? 'vnc-guacamole' : t; // normalize VNC también
  const h = hostname || host || '';
  const p = normalizePort(t, port);
  const u = username || '';
  return `${t}:${h}:${u}:${p}`;
}

function toSerializable(connection) {
  let type = connection.type === 'rdp' ? 'rdp-guacamole' : connection.type;
  type = type === 'vnc' ? 'vnc-guacamole' : type; // normalize VNC también
  // Mantener tipos de archivos como están (sftp, ftp, scp)
  if (type === 'sftp' || type === 'ftp' || type === 'scp') {
    type = connection.type;
  }

  // Carpeta de un árbol (conexiones, contraseñas o notas). El id no puede
  // salir de host/usuario/puerto: todas quedarían colisionando.
  if (type === SIDEBAR_FOLDER_FAVORITE_TYPE) {
    const source = SIDEBAR_FOLDER_SOURCES.includes(connection.source) ? connection.source : 'connections';
    const nodeKey = String(connection.nodeKey || connection.key || '');
    const excludedKeys = Array.isArray(connection.excludedKeys)
      ? [...new Set(connection.excludedKeys.map((k) => String(k)).filter(Boolean))]
      : [];
    return {
      id: connection.id || sidebarFolderFavoriteId(source, nodeKey),
      type: SIDEBAR_FOLDER_FAVORITE_TYPE,
      source,
      nodeKey,
      name: connection.name || connection.label || 'Carpeta',
      color: connection.color || undefined,
      folderIcon: connection.folderIcon || null,
      vaultId: connection.vaultId || undefined,
      excludedKeys,
      lastConnected: connection.lastConnected ? new Date(connection.lastConnected).toISOString() : new Date().toISOString()
    };
  }

  // Si es un grupo, usar estructura especial
  if (type === 'group') {
    return {
      id: connection.id || `group_${Date.now()}`,
      type: 'group',
      name: connection.name || connection.label || 'Grupo sin nombre',
      color: connection.color || '#1976d2',
      sessions: connection.sessions || [],
      createdAt: connection.createdAt || new Date().toISOString(),
      lastConnected: connection.lastConnected ? new Date(connection.lastConnected).toISOString() : new Date().toISOString()
    };
  }

  // Si es un secreto o documento: solo metadatos (el vault es la fuente de verdad)
  if (SECRET_OR_DOC_TYPES.includes(type)) {
    return {
      id: connection.id || `secret_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      type: type,
      name: connection.name || connection.label || 'Secreto',
      username: connection.username || '',
      password: '',
      url: connection.url || '',
      group: connection.group || '',
      notes: '',
      content: '',
      icon: connection.icon || (['document', 'quick-note'].includes(type) ? 'pi-file' : 'pi-key'),
      lastConnected: new Date().toISOString(),
      lastAccessed: connection.lastAccessed || new Date().toISOString(),
      vaultId: connection.vaultId || undefined
    };
  }

  // Campos base para ID y nombre
  const host = (type === 'ssh-tunnel' ? (connection.sshHost || connection.host) : (connection.hostname || connection.host)) || '';
  const username = (type === 'ssh-tunnel' ? (connection.sshUser || connection.username || connection.user) : (connection.username || connection.user)) || '';
  const port = normalizePort(type, type === 'ssh-tunnel' ? (connection.sshPort || connection.port) : connection.port);

  // ID para túneles considera puertos locales/remotos para unicidad
  const id = connection.id || (type === 'ssh-tunnel'
    ? `ssh-tunnel:${host}:${username}:${port}:${connection.localPort || 0}:${connection.remotePort || 0}`
    : buildId({ type, host, username, port }));

  return {
    id,
    // Clave del nodo en el árbol/vault para reconectar sin secretos en historial
    originalKey: connection.originalKey || connection.key || connection.connectionId || undefined,
    connectionId: connection.connectionId || connection.originalKey || connection.key || undefined,
    type,
    name: connection.name || connection.label || (type === 'ssh-tunnel'
      ? `Tunnel ${connection.localPort || '?'}\u2192${host}:${connection.remotePort || '?'}`
      : `${username}@${host}`),
    host,
    username,
    port,
    // Timestamp de última conexión (se actualiza cada vez que se registra como reciente)
    lastConnected: new Date().toISOString(),
    // No persistir secretos aquí: se resuelven desde el árbol/vault al reconectar
    password: '',
    privateKey: '',
    authMethod: connection.authMethod || undefined,
    clientType: connection.clientType || (type === 'rdp-guacamole' ? 'web-rdp' : (type === 'vnc-guacamole' ? 'web-vnc' : 'native')),
    // Campos adicionales para RDP
    domain: connection.domain || '',
    resolution: connection.resolution || '1024x768',
    colors: connection.colors || '32',
    // Opciones avanzadas de RDP (usar nombres consistentes con el formulario)
    guacEnableWallpaper: connection.guacEnableWallpaper !== false && connection.enableWallpaper !== false,
    guacEnableDrive: connection.guacEnableDrive !== false && (connection.guacEnableDrive === true || connection.redirectFolders !== false),
    guacDriveHostDir: connection.guacDriveHostDir || '',
    guacEnableDesktopComposition: connection.guacEnableDesktopComposition || connection.enableDesktopComposition || false,
    guacEnableFontSmoothing: connection.guacEnableFontSmoothing || connection.enableFontSmoothing || false,
    guacEnableTheming: connection.guacEnableTheming || connection.enableTheming || false,
    guacEnableFullWindowDrag: connection.guacEnableFullWindowDrag || connection.enableFullWindowDrag || false,
    guacEnableMenuAnimations: connection.guacEnableMenuAnimations || connection.enableMenuAnimations || false,
    guacEnableGfx: connection.guacEnableGfx || connection.enableGfx || false,
    ironRdpGraphics: (connection.ironRdpGraphics === 'bitmap' || connection.ironRdpGraphics === 'progressive')
      ? connection.ironRdpGraphics
      : 'egfx',
    useH264: connection.useH264 === true,
    bastionLogicalDesktop: connection.bastionLogicalDesktop !== false,
    guacDisableGlyphCaching: connection.guacDisableGlyphCaching || connection.disableGlyphCaching || false,
    guacDisableOffscreenCaching: connection.guacDisableOffscreenCaching || connection.disableOffscreenCaching || false,
    guacDisableBitmapCaching: connection.guacDisableBitmapCaching || connection.disableBitmapCaching || false,
    guacDisableCopyRect: connection.guacDisableCopyRect || connection.disableCopyRect || false,
    autoResize: connection.autoResize !== false, // Por defecto true, solo false si explícitamente se establece
    guacDpi: connection.guacDpi || 96,
    guacSecurity: connection.guacSecurity || 'any',
    redirectFolders: connection.redirectFolders !== false,
    redirectClipboard: connection.redirectClipboard !== false,
    redirectPrinters: connection.redirectPrinters || false,
    redirectAudio: connection.redirectAudio !== false,
    fullscreen: connection.fullscreen || false,
    smartSizing: connection.smartSizing !== false,
    span: connection.span || false,
    admin: connection.admin || false,
    // Campos adicionales para SSH
    useBastionWallix: connection.useBastionWallix || false,
    bastionHost: connection.bastionHost || '',
    bastionUser: connection.bastionUser || '',
    targetServer: connection.targetServer || '',
    remoteFolder: connection.remoteFolder || '',
    // Campos adicionales para conexiones de archivos (SFTP/FTP/SCP)
    protocol: connection.protocol || (type === 'sftp' || type === 'ftp' || type === 'scp' ? type : undefined),
    targetFolder: connection.targetFolder || '',
    // Campos adicionales para SSH Tunnel
    tunnelType: connection.tunnelType || undefined,
    sshHost: connection.sshHost || undefined,
    sshPort: connection.sshPort || undefined,
    sshUser: connection.sshUser || undefined,
    sshPassword: undefined,
    authType: connection.authType || undefined,
    privateKeyPath: undefined,
    passphrase: undefined,
    localHost: connection.localHost || undefined,
    localPort: connection.localPort || undefined,
    remoteHost: connection.remoteHost || undefined,
    remotePort: connection.remotePort || undefined,
    bindHost: connection.bindHost || undefined,
    // Guardar icono personalizado si existe
    customIcon: connection.customIcon || null,
    lastConnected: connection.lastConnected ? new Date(connection.lastConnected).toISOString() : new Date().toISOString(),
    vaultId: connection.vaultId || undefined
  };
}

// Helpers to build connections from common app structures
function fromSidebarNode(node, typeOverride = null) {
  if (!node) return null;
  const isSSH = node.data && node.data.type === 'ssh';
  const isSSHTunnel = node.data && node.data.type === 'ssh-tunnel';
  const isRDP = node.data && (node.data.type === 'rdp' || node.data.type === 'rdp-guacamole');
  const isVNC = node.data && (node.data.type === 'vnc' || node.data.type === 'vnc-guacamole');
  const isFileConnection = node.data && (node.data.type === 'sftp' || node.data.type === 'ftp' || node.data.type === 'scp');
  const type = typeOverride || (isSSH ? 'ssh' : (isSSHTunnel ? 'ssh-tunnel' : (isRDP ? 'rdp-guacamole' : (isVNC ? 'vnc-guacamole' : (isFileConnection ? node.data.type : (node.data?.type || 'ssh'))))));
  const isSecretOrDoc = SECRET_OR_DOC_TYPES.includes(type);
  const base = {
    ...(isSecretOrDoc ? { id: node.key || node.id || node.data?.id } : {}),
    originalKey: node.key || node.id || undefined,
    connectionId: node.key || node.id || undefined,
    type,
    name: node.label,
    url: node.data?.url || '',
    group: node.data?.group || '',
    notes: node.data?.notes || '',
    content: node.data?.content || node.data?.noteContent || '',
    icon: node.data?.icon,
    host: node.data?.host || node.data?.server || node.data?.targetServer || node.data?.hostname,
    hostname: node.data?.hostname || node.data?.server || node.data?.host,
    username: node.data?.user || node.data?.username,
    port: node.data?.port,
    // Las credenciales viven en el árbol/vault; no se copian al historial/favoritos
    password: '',
    privateKey: '',
    authMethod: node.data?.authMethod || undefined,
    clientType: node.data?.clientType || (isRDP ? 'web-rdp' : (isVNC ? 'web-vnc' : 'native')),
    // Campos adicionales para RDP
    domain: node.data?.domain || '',
    resolution: node.data?.resolution || '1024x768',
    colors: node.data?.colors || '32',
    // Opciones avanzadas de RDP (usar nombres consistentes con el formulario)
    guacEnableWallpaper: node.data?.guacEnableWallpaper !== false && node.data?.enableWallpaper !== false,
    guacEnableDrive: node.data?.guacEnableDrive !== false && (node.data?.guacEnableDrive === true || node.data?.redirectFolders !== false),
    guacDriveHostDir: node.data?.guacDriveHostDir || '',
    guacEnableDesktopComposition: node.data?.guacEnableDesktopComposition || node.data?.enableDesktopComposition || false,
    guacEnableFontSmoothing: node.data?.guacEnableFontSmoothing || node.data?.enableFontSmoothing || false,
    guacEnableTheming: node.data?.guacEnableTheming || node.data?.enableTheming || false,
    guacEnableFullWindowDrag: node.data?.guacEnableFullWindowDrag || node.data?.enableFullWindowDrag || false,
    guacEnableMenuAnimations: node.data?.guacEnableMenuAnimations || node.data?.enableMenuAnimations || false,
    guacEnableGfx: node.data?.guacEnableGfx || node.data?.enableGfx || false,
    ironRdpGraphics: (node.data?.ironRdpGraphics === 'bitmap' || node.data?.ironRdpGraphics === 'progressive')
      ? node.data.ironRdpGraphics
      : 'egfx',
    useH264: node.data?.useH264 === true,
    bastionLogicalDesktop: node.data?.bastionLogicalDesktop !== false,
    guacDisableGlyphCaching: node.data?.guacDisableGlyphCaching || node.data?.disableGlyphCaching || false,
    guacDisableOffscreenCaching: node.data?.guacDisableOffscreenCaching || node.data?.disableOffscreenCaching || false,
    guacDisableBitmapCaching: node.data?.guacDisableBitmapCaching || node.data?.disableBitmapCaching || false,
    guacDisableCopyRect: node.data?.guacDisableCopyRect || node.data?.disableCopyRect || false,
    autoResize: node.data?.autoResize !== false, // Por defecto true, solo false si explícitamente se establece
    guacDpi: node.data?.guacDpi || 96,
    guacSecurity: node.data?.guacSecurity || 'any',
    redirectFolders: node.data?.redirectFolders !== false,
    redirectClipboard: node.data?.redirectClipboard !== false,
    redirectPrinters: node.data?.redirectPrinters || false,
    redirectAudio: node.data?.redirectAudio !== false,
    fullscreen: node.data?.fullscreen || false,
    smartSizing: node.data?.smartSizing !== false,
    span: node.data?.span || false,
    admin: node.data?.admin || false,
    // Campos adicionales para SSH
    useBastionWallix: node.data?.useBastionWallix || false,
    bastionHost: node.data?.bastionHost || '',
    bastionUser: node.data?.bastionUser || '',
    targetServer: node.data?.targetServer || '',
    remoteFolder: node.data?.remoteFolder || '',
    // Campos adicionales para conexiones de archivos (SFTP/FTP/SCP)
    protocol: node.data?.protocol || (isFileConnection ? node.data.type : undefined),
    targetFolder: node.data?.targetFolder || '',
    // Incluir icono personalizado si existe
    customIcon: node.data?.customIcon || null,
    // Campos específicos para SSH Tunnel
    tunnelType: node.data?.tunnelType || undefined,
    sshHost: node.data?.sshHost || undefined,
    sshPort: node.data?.sshPort || undefined,
    sshUser: node.data?.sshUser || undefined,
    sshPassword: undefined,
    authType: node.data?.authType || undefined,
    privateKeyPath: undefined,
    passphrase: undefined,
    localHost: node.data?.localHost || undefined,
    localPort: node.data?.localPort || undefined,
    remoteHost: node.data?.remoteHost || undefined,
    remotePort: node.data?.remotePort || undefined,
    bindHost: node.data?.bindHost || undefined
  };
  return toSerializable(base);
}

// For Explorer favorites/recents from an SSH node
function explorerFromSSHNode(node) {
  if (!node || !node.data) return null;
  return toSerializable({
    type: 'explorer',
    name: node.label,
    host: node.data.host,
    username: node.data.user,
    port: node.data.port
  });
}

function fromExplorerConfig(sshConfig, label) {
  return toSerializable({
    type: 'explorer',
    name: label,
    host: sshConfig.host,
    username: sshConfig.username,
    port: sshConfig.port
  });
}

// FAVORITES
export function getFavorites() {
  return loadList(FAVORITES_KEY);
}

export function isFavorite(idOrConn) {
  if (!idOrConn) return false;
  if (cachedFavoriteIds === null) {
    getFavorites();
  }

  // 1. Si es ID directo en string (caso más común): búsqueda O(1) inmediata en memoria
  if (typeof idOrConn === 'string') {
    return cachedFavoriteIds ? cachedFavoriteIds.has(idOrConn) : false;
  }

  // 2. Si es objeto y ya contiene 'id': búsqueda O(1) inmediata
  if (idOrConn.id && cachedFavoriteIds && cachedFavoriteIds.has(idOrConn.id)) {
    return true;
  }

  // 3. Caso especial para grupos
  if (idOrConn.type === 'group') {
    const gId = idOrConn.id;
    const gName = idOrConn.name || idOrConn.label;
    if (gId && cachedFavoriteIds && cachedFavoriteIds.has(gId)) return true;
    return getFavorites().some(f => f.type === 'group' && (f.id === gId || (gName && f.name === gName)));
  }

  // 4. Si es objeto de conexión sin ID normalizado aún, construir el ID serializado y consultar en O(1)
  const serial = toSerializable(idOrConn);
  return cachedFavoriteIds ? cachedFavoriteIds.has(serial.id) : false;
}

export function toggleFavorite(connOrId) {
  const serial = typeof connOrId === 'string' ? null : toSerializable(connOrId);
  const id = serial ? serial.id : connOrId;
  const list = [...getFavorites()];
  const idx = list.findIndex(f => f.id === id);
  if (idx >= 0) {
    list.splice(idx, 1);
    favoriteGroupsStore.clearFavoriteAssignments(id);
    saveList(FAVORITES_KEY, list);
    return list;
  }

  list.unshift(serial);
  saveList(FAVORITES_KEY, list);

  // Al volver a marcar un ítem, reaparece dentro de carpetas favoritas que lo habían ocultado.
  if (serial && serial.type !== SIDEBAR_FOLDER_FAVORITE_TYPE) {
    clearExcludedKeyFromFolderFavorites([
      serial.originalKey,
      serial.connectionId,
      serial.id,
      (typeof connOrId === 'object' && connOrId?.key != null) ? connOrId.key : null,
      (typeof connOrId === 'object' && connOrId?.sourceKey != null) ? connOrId.sourceKey : null,
      (typeof connOrId === 'object' && connOrId?.nodeKey != null) ? connOrId.nodeKey : null
    ]);
  }

  return getFavorites();
}

/**
 * Quitar un hijo proyectado de Favoritos: ocultarlo en la carpeta favorita
 * y eliminar su favorito individual si existía.
 */
export function removeProjectedChildFromFavorites(parentFavoriteId, sourceKey, individualConnOrId) {
  if (parentFavoriteId && sourceKey != null && sourceKey !== '') {
    excludeFromFolderFavorite(parentFavoriteId, sourceKey);
  }
  if (individualConnOrId != null && individualConnOrId !== '') {
    const individualId = typeof individualConnOrId === 'string'
      ? individualConnOrId
      : toSerializable(individualConnOrId).id;
    if (individualId && isFavorite(individualId)) {
      removeFavorite(individualId);
    }
  }
  return getFavorites();
}

// Función específica para grupos
export function addGroupToFavorites(group) {
  const groupSerial = toSerializable({
    ...group,
    type: 'group'
  });
  const list = [...getFavorites()];

  // Buscar por ID del grupo original o por nombre si no hay ID
  const idx = list.findIndex(f =>
    (f.type === 'group' && f.id === groupSerial.id) ||
    (f.type === 'group' && f.name === groupSerial.name)
  );

  if (idx >= 0) {
    // Actualizar el grupo existente
    list[idx] = groupSerial;
  } else {
    // Añadir nuevo grupo
    list.unshift(groupSerial);
  }
  saveList(FAVORITES_KEY, list);
  return list;
}

export function removeGroupFromFavorites(groupId, groupName = null) {
  const list = getFavorites().filter(f =>
    !(f.type === 'group' && (f.id === groupId || (groupName && f.name === groupName)))
  );
  saveList(FAVORITES_KEY, list);
  return list;
}

export function isGroupFavorite(groupId, groupName = null) {
  if (groupId && cachedFavoriteIds && cachedFavoriteIds.has(groupId)) {
    return true;
  }
  return getFavorites().some(f =>
    f.type === 'group' &&
    (f.id === groupId || (groupName && f.name === groupName))
  );
}

/**
 * Actualiza un favorito cuando se edita una conexión
 * Si el tipo cambió, remueve el favorito viejo y agrega uno nuevo
 * @param {Object} oldConnection - La conexión antigua (nodo original)
 * @param {Object} newConnection - La conexión nueva (nodo actualizado)
 */
export function updateFavoriteOnEdit(oldConnection, newConnection) {
  if (!oldConnection || !newConnection) return;

  const oldSerial = toSerializable(oldConnection);
  const newSerial = toSerializable(newConnection);
  const oldId = oldSerial.id;
  const newId = newSerial.id;

  const list = [...getFavorites()];
  const oldIdx = list.findIndex(f => f.id === oldId);

  // Si el ID cambió (por ejemplo, cambió el tipo), remover el viejo
  if (oldId !== newId && oldIdx >= 0) {
    list.splice(oldIdx, 1);
  }

  // Si el favorito existía (con ID viejo o nuevo), actualizarlo
  const newIdx = list.findIndex(f => f.id === newId);
  if (newIdx >= 0) {
    // Actualizar el favorito existente con los nuevos datos
    list[newIdx] = newSerial;
  } else if (oldIdx >= 0) {
    // Si tenía ID viejo pero no nuevo, agregar con nuevo ID
    list.unshift(newSerial);
  }
  // Si no estaba en favoritos, no hacer nada

  saveList(FAVORITES_KEY, list);
  return list;
}

export function updateFavoriteFields(id, fields) {
  if (!id || !fields || typeof fields !== 'object') return getFavorites();
  const list = [...getFavorites()];
  const idx = list.findIndex(f => f.id === id);
  if (idx < 0) return list;
  list[idx] = redactSensitiveFields({ ...list[idx], ...fields, id: list[idx].id });
  saveList(FAVORITES_KEY, list);
  return list;
}

function normalizeExcludedKeys(keys) {
  if (!Array.isArray(keys)) return [];
  return [...new Set(keys.map((k) => String(k)).filter(Boolean))];
}

/** Oculta un hijo en la proyección de una carpeta favorita. */
export function excludeFromFolderFavorite(folderFavId, sourceKey) {
  if (!folderFavId || sourceKey == null || sourceKey === '') return getFavorites();
  const key = String(sourceKey);
  const list = [...getFavorites()];
  const idx = list.findIndex((f) => f.id === folderFavId && f.type === SIDEBAR_FOLDER_FAVORITE_TYPE);
  if (idx < 0) return list;
  const prev = normalizeExcludedKeys(list[idx].excludedKeys);
  if (prev.includes(key)) return list;
  list[idx] = { ...list[idx], excludedKeys: [...prev, key] };
  saveList(FAVORITES_KEY, list);
  return list;
}

/** Vuelve a mostrar un hijo en la proyección de una carpeta favorita. */
export function includeInFolderFavorite(folderFavId, sourceKey) {
  if (!folderFavId || sourceKey == null || sourceKey === '') return getFavorites();
  const key = String(sourceKey);
  const list = [...getFavorites()];
  const idx = list.findIndex((f) => f.id === folderFavId && f.type === SIDEBAR_FOLDER_FAVORITE_TYPE);
  if (idx < 0) return list;
  const prev = normalizeExcludedKeys(list[idx].excludedKeys);
  if (!prev.includes(key)) return list;
  list[idx] = { ...list[idx], excludedKeys: prev.filter((k) => k !== key) };
  saveList(FAVORITES_KEY, list);
  return list;
}

/** Al marcar un ítem otra vez, limpia su key de exclusiones de cualquier carpeta favorita. */
export function clearExcludedKeyFromFolderFavorites(sourceKeyOrKeys) {
  const keys = new Set(
    (Array.isArray(sourceKeyOrKeys) ? sourceKeyOrKeys : [sourceKeyOrKeys])
      .map((k) => (k == null || k === '' ? null : String(k)))
      .filter(Boolean)
  );
  if (keys.size === 0) return getFavorites();
  const list = [...getFavorites()];
  let changed = false;
  for (let i = 0; i < list.length; i += 1) {
    const fav = list[i];
    if (fav.type !== SIDEBAR_FOLDER_FAVORITE_TYPE) continue;
    const prev = normalizeExcludedKeys(fav.excludedKeys);
    const next = prev.filter((k) => !keys.has(k));
    if (next.length === prev.length) continue;
    list[i] = { ...fav, excludedKeys: next };
    changed = true;
  }
  if (changed) saveList(FAVORITES_KEY, list);
  return changed ? list : getFavorites();
}

function collectTreeNodeKeys(node, keys = []) {
  if (!node) return keys;
  if (node.key) keys.push(node.key);
  if (Array.isArray(node.children)) {
    node.children.forEach((child) => collectTreeNodeKeys(child, keys));
  }
  return keys;
}

export function removeFavoritesForTreeNode(node) {
  const ids = collectTreeNodeKeys(node);
  if (ids.length === 0) return getFavorites();
  const idSet = new Set(ids.map((id) => String(id)));
  const removedIds = [];
  const list = getFavorites().filter((f) => {
    if (idSet.has(String(f.id))) {
      removedIds.push(f.id);
      return false;
    }
    // Carpetas favoritas (sidebar-folder) se guardan con id compuesto; limpiar por nodeKey.
    if (f.type === SIDEBAR_FOLDER_FAVORITE_TYPE && f.nodeKey != null && idSet.has(String(f.nodeKey))) {
      removedIds.push(f.id);
      return false;
    }
    return true;
  });
  removedIds.forEach((id) => favoriteGroupsStore.clearFavoriteAssignments(id));
  saveList(FAVORITES_KEY, list);
  return list;
}

// RECENTS
export function getRecents(limit = DEFAULT_RECENTS_LIMIT) {
  const list = loadList(RECENTS_KEY);
  if (typeof limit === 'number' && limit > 0) {
    return list.slice(0, limit);
  }
  return list;
}

export function recordRecent(conn, limit = DEFAULT_RECENTS_LIMIT) {
  const serial = toSerializable(conn);
  const list = loadList(RECENTS_KEY);
  const filtered = list.filter(item => item.id !== serial.id);
  const updated = [serial, ...filtered];
  const trimmed = updated.slice(0, Math.max(1, limit));
  saveList(RECENTS_KEY, trimmed);
  return trimmed;
}

export function clearRecents() {
  saveList(RECENTS_KEY, []);
}

// RECENT PASSWORDS
export function getRecentPasswords(limit = 5) {
  const list = loadList(RECENT_PASSWORDS_KEY);
  if (typeof limit === 'number' && limit > 0) {
    return list.slice(0, limit);
  }
  return list;
}

export function recordRecentPassword(passwordData, limit = 5) {
  const passwordRecord = {
    id: passwordData.id || `pwd_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    name: passwordData.name || passwordData.label || 'Password',
    username: passwordData.username || '',
    password: '',
    url: passwordData.url || '',
    group: passwordData.group || '',
    notes: '',
    type: passwordData.type || 'password', // password, crypto_wallet, api_key, secure_note, etc.
    lastAccessed: new Date().toISOString(),
    lastConnected: new Date().toISOString(), // Para sincronizar con recientes generales
    icon: passwordData.icon || 'pi-key'
  };

  // Guardar en RECENT_PASSWORDS_KEY (para compatibilidad con código existente)
  const list = loadList(RECENT_PASSWORDS_KEY);
  const filtered = list.filter(item => item.id !== passwordRecord.id);
  const updated = [passwordRecord, ...filtered];
  const trimmed = updated.slice(0, Math.max(1, limit));
  saveList(RECENT_PASSWORDS_KEY, trimmed);

  // TAMBIÉN guardar en RECENTS_KEY para que aparezca en la lista unificada de recientes
  recordRecent(passwordRecord, DEFAULT_RECENTS_LIMIT);

  return trimmed;
}

export function clearRecentPasswords() {
  saveList(RECENT_PASSWORDS_KEY, []);
}





export function addFavorite(conn) {
  return toggleFavorite(conn);
}

export function removeFavorite(idOrConn) {
  const id = typeof idOrConn === 'string' ? idOrConn : toSerializable(idOrConn).id;
  const list = getFavorites().filter(f => f.id !== id);
  favoriteGroupsStore.clearFavoriteAssignments(id);
  saveList(FAVORITES_KEY, list);
  return list;
}

export function reorderFavorites(newOrderList) {
  const scrubbed = Array.isArray(newOrderList)
    ? newOrderList.map((item) => redactSensitiveFields(item))
    : [];
  saveList(FAVORITES_KEY, scrubbed);
  return scrubbed;
}

export function onUpdate(handler) {
  const listener = (e) => handler(e?.detail);
  window.addEventListener(UPDATED_EVENT, listener);
  return () => window.removeEventListener(UPDATED_EVENT, listener);
}

/** Suscripción directa a cambios en recents (se invoca en el mismo tick que saveList). Respaldo al evento por si falla. */
export function subscribeRecents(fn) {
  recentsListeners.add(fn);
  return () => recentsListeners.delete(fn);
}

export const helpers = {
  toSerializable,
  fromSidebarNode,
  explorerFromSSHNode,
  fromExplorerConfig,
  buildId,
  redactSensitiveFields,
  SENSITIVE_HISTORY_FIELDS,
  sidebarFolderFavoriteId,
  sidebarFolderFavoriteFromNode,
  canFavoriteSidebarFolder,
  SIDEBAR_FOLDER_FAVORITE_TYPE
};

export const constants = {
  FAVORITES_KEY,
  RECENTS_KEY,
  RECENT_PASSWORDS_KEY,
  DEFAULT_RECENTS_LIMIT,
  UPDATED_EVENT
};

export default {
  getFavorites,
  isFavorite,
  toggleFavorite,
  addFavorite,
  removeFavorite,
  addGroupToFavorites,
  removeGroupFromFavorites,
  isGroupFavorite,
  updateFavoriteOnEdit,
  updateFavoriteFields,
  excludeFromFolderFavorite,
  includeInFolderFavorite,
  clearExcludedKeyFromFolderFavorites,
  removeProjectedChildFromFavorites,
  removeFavoritesForTreeNode,
  getRecents,
  recordRecent,
  clearRecents,
  getRecentPasswords,
  recordRecentPassword,
  clearRecentPasswords,
  invalidateConnectionStoreCache,
  onUpdate,
  helpers,
  constants,
  sidebarFolderFavoriteFromNode,
  canFavoriteSidebarFolder,
  sidebarFolderFavoriteId,
  SIDEBAR_FOLDER_FAVORITE_TYPE
};


