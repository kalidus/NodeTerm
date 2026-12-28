import NextcloudService from '../services/NextcloudService';
import SecureStorage from '../services/SecureStorage';
// Importar SessionManager directamente
import SessionManager from '../services/SessionManager';
// Importar theme managers para recargar temas tras sincronización
import { themeManager } from './themeManager';
import { normalizeTreeSettings, TREE_THEME_STORAGE_KEY } from '../themes/tree-themes';
import { statusBarThemeManager } from './statusBarThemeManager';
import { setVaultEncryptedItem, isVaultWipePendingSetup } from '../shared/vault-write';
import { VAULT_LOCAL_STORAGE_KEYS } from '../shared/vault-local-storage-keys';
import { requestLibrarySync } from './LibrarySyncService';
import { isMultiVaultEnabled } from './multiVaultFlag';
import {
  uploadExtraVaultsToCloud,
  downloadExtraVaultsFromCloud
} from './nextcloudExtraVaultSync';
import { TOOL_BACKUP_KEYS } from '../shared/sync-keys';

/** Claves empaquetadas en JSON en Nextcloud (mismos nombres en localStorage) */
const NC_BUNDLE_DOCUMENTS = ['documents_encrypted', 'documentManagerNodes', 'documents_expanded_keys'];
const NC_BUNDLE_FAVORITES = [
  'nodeterm_favorite_connections',
  'nodeterm_favorite_groups',
  'nodeterm_favorite_group_assignments',
  'nodeterm_favorite_member_order',
  'nodeterm_filter_config',
  'nodeterm_group_assignments'
];
const NC_BUNDLE_PASSWORDS_META = [
  'passwords_encrypted',
  // passwordManagerNodes (claro) no se sincroniza — solo vault cifrado
  'passwords_expanded_keys',
  'passwords_all_expanded',
  'passwords_count'
];

const NC_FILE_CONNECTIONS_VAULT = 'nodeterm-connections.enc';
const NC_FILE_SYNC_MANIFEST = 'nodeterm-sync-manifest.json';
const NC_FILE_TOOLS = 'nodeterm-tools.json';
const NC_FILE_FORENSICS = 'nodeterm-forensics.json';
const NC_BUNDLE_TOOLS = TOOL_BACKUP_KEYS;

function isBlankToolPayload(value) {
  if (value == null) return true;
  const text = typeof value === 'string' ? value.trim() : JSON.stringify(value);
  return text === '' || text === '[]' || text === '{}' || text === 'null';
}

/** No deja que un backup vacío borre equipos, escaneos o auditorías locales. */
function applyToolStorageValue(key, incoming) {
  const val = typeof incoming === 'string' ? incoming : JSON.stringify(incoming);
  const local = localStorage.getItem(key);
  if (isBlankToolPayload(val) && !isBlankToolPayload(local)) return false;
  localStorage.setItem(key, val);
  return true;
}

function dispatchToolsStorageUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('tools-storage-updated'));
  }
}

function dispatchForensicsCasesUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('forensics-cases-updated'));
  }
}

async function readForensicsBundle() {
  try {
    const ipc = typeof window !== 'undefined' ? window.electron?.ipcRenderer : null;
    if (!ipc?.invoke) return null;
    const res = await ipc.invoke('forensics:export-bundle');
    if (!res?.success || !Array.isArray(res.bundle?.cases) || res.bundle.cases.length === 0) {
      return null;
    }
    return res.bundle;
  } catch (error) {
    console.warn('[SYNC] No se pudo exportar casos forenses:', error.message);
    return null;
  }
}

async function writeForensicsBundle(bundle) {
  try {
    const ipc = typeof window !== 'undefined' ? window.electron?.ipcRenderer : null;
    if (!ipc?.invoke || !bundle) return null;
    const res = await ipc.invoke('forensics:import-bundle', { bundle });
    if (res?.success) dispatchForensicsCasesUpdated();
    return res;
  } catch (error) {
    console.warn('[SYNC] No se pudo importar casos forenses:', error.message);
    return { success: false, error: error.message };
  }
}

/** Campos de node.data que nunca deben subirse en nodeterm-tree.json si hay vault cifrado */
const SENSITIVE_NODE_DATA_KEYS = [
  'password',
  'privateKey',
  'passphrase',
  'sshPassword',
  'privateKeyPath',
  'secret',
  'token',
  'apiKey',
  'apiSecret',
  'seedPhrase',
  'accessToken',
  'refreshToken'
];

function dispatchPasswordsSyncedFromCloud(detail = {}) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('passwords-synced-from-cloud', { detail }));
  }
}

function dispatchConnectionsSyncedFromCloud(detail = {}) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('connections-synced-from-cloud', { detail }));
  }
}

function dispatchCloudRestoreRequiresMasterKey(detail = {}) {
  if (isVaultWipePendingSetup()) return;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('cloud-restore-requires-master-key', { detail }));
  }
}

function parseTreeJsonToNodes(treeJson) {
  const treeData = JSON.parse(treeJson);
  if (Array.isArray(treeData)) return treeData;
  if (treeData?.nodes && Array.isArray(treeData.nodes)) return treeData.nodes;
  throw new Error('Estructura del árbol inválida');
}

function sanitizeConnectionNodes(nodes) {
  if (!Array.isArray(nodes)) return nodes;
  return nodes.map((node) => {
    const copy = { ...node };
    if (copy.data && typeof copy.data === 'object') {
      copy.data = { ...copy.data };
      SENSITIVE_NODE_DATA_KEYS.forEach((key) => {
        if (copy.data[key] != null && copy.data[key] !== '') {
          copy.data[key] = '';
        }
      });
    }
    if (Array.isArray(copy.children) && copy.children.length > 0) {
      copy.children = sanitizeConnectionNodes(copy.children);
    }
    return copy;
  });
}

/**
 * Prepara el JSON del árbol para Nextcloud: si hay vault local cifrado, quita secretos del JSON.
 */
export function prepareTreeJsonForCloudUpload(treeJson) {
  if (!treeJson || typeof treeJson !== 'string') {
    return { treeJson: treeJson || '[]', sanitized: false };
  }
  const hasEncryptedVault = !!localStorage.getItem('connections_encrypted');
  if (!hasEncryptedVault) {
    return { treeJson, sanitized: false };
  }
  try {
    const nodes = parseTreeJsonToNodes(treeJson);
    const payload = {
      nodes: sanitizeConnectionNodes(nodes),
      timestamp: new Date().toISOString(),
      version: '2.0',
      sanitized: true
    };
    return { treeJson: JSON.stringify(payload, null, 2), sanitized: true };
  } catch (e) {
    console.warn('[SYNC] No se pudo sanitizar árbol; se sube tal cual:', e.message);
    return { treeJson, sanitized: false };
  }
}

function buildSyncManifest({
  connectionsVault,
  passwordsVault,
  treeSanitized,
  extraVaultIds = []
}) {
  const extras = Array.isArray(extraVaultIds) ? extraVaultIds.filter(Boolean) : [];
  return {
    schemaVersion: extras.length > 0 ? 3 : 2,
    updatedAt: new Date().toISOString(),
    masterKeyExported: false,
    requiresMasterKeyForSecrets: !!(connectionsVault || passwordsVault || extras.length),
    vaults: {
      connections: !!connectionsVault,
      passwords: !!passwordsVault,
      sessions: false
    },
    extraVaultIds: extras,
    treeSanitized: !!treeSanitized
  };
}

function ncBuildPayload(keys) {
  const payload = {};
  keys.forEach((k) => {
    const v = localStorage.getItem(k);
    if (v != null) payload[k] = v;
  });
  return payload;
}

/** skipKey: mapa nombreClave -> () => true para no escribir esa clave */
function ncApplyPayload(data, keys, skipKey = {}) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const wipePending = isVaultWipePendingSetup();
  let applied = false;
  keys.forEach((k) => {
    if (!Object.prototype.hasOwnProperty.call(data, k) || data[k] == null) return;
    if (skipKey[k]?.()) return;
    const val = typeof data[k] === 'string' ? data[k] : JSON.stringify(data[k]);
    if (VAULT_LOCAL_STORAGE_KEYS.includes(k) || /^[a-z]+_encrypted(__|$)/.test(k)) {
      if (wipePending) return;
      const wrote = setVaultEncryptedItem(k, val);
      if (!wrote.ok) {
        console.error(`[SYNC] Apply vault ${k} rechazado:`, wrote.reason);
        return;
      }
    } else {
      localStorage.setItem(k, val);
    }
    applied = true;
  });
  return applied;
}

async function ncUploadJsonBundle(nextcloudService, filename, keys) {
  const payload = ncBuildPayload(keys);
  if (Object.keys(payload).length === 0) return { skipped: true };
  await nextcloudService.uploadFile(filename, JSON.stringify(payload, null, 2));
  return { success: true, keys: Object.keys(payload).length };
}

async function ncDownloadJsonBundle(nextcloudService, filename, keys, skipKey = {}) {
  const raw = await nextcloudService.downloadFile(filename);
  if (!raw) return false;
  try {
    const data = JSON.parse(raw);
    return ncApplyPayload(data, keys, skipKey);
  } catch (e) {
    console.warn(`[SYNC] JSON inválido en ${filename}:`, e.message);
    return false;
  }
}

class SyncManager {
  constructor(sessionManager) {
    this.nextcloudService = new NextcloudService();
    this.secureStorage = new SecureStorage();
    this.sessionManager = sessionManager || null; // Usar la instancia pasada
    this.syncEnabled = false;
    this.lastSyncTime = null;
    this.autoSyncInterval = null;
    this.syncInProgress = false;
    this.autoSyncIntervalMinutes = 5; // Intervalo por defecto: 5 minutos
    
    // Cargar configuración de sincronización
    this.loadSyncConfig();
  }

  /**
   * Obtiene la instancia de SessionManager pasada por el constructor
   */
  async getSessionManager() {
    if (this.sessionManager) {
      return this.sessionManager;
    }
    // Si no se pasó, crear una nueva (solo para compatibilidad, pero debe pasarse siempre)
    this.sessionManager = new SessionManager();
    await this.sessionManager.initialize();
    return this.sessionManager;
  }

  /**
   * Carga la configuración de sincronización
   */
  loadSyncConfig() {
    try {
      const config = localStorage.getItem('nodeterm_sync_config');
      if (config) {
        const parsed = JSON.parse(config);
        this.syncEnabled = parsed.syncEnabled || false;
        this.lastSyncTime = parsed.lastSyncTime ? new Date(parsed.lastSyncTime) : null;
        this.autoSyncIntervalMinutes = parsed.autoSyncIntervalMinutes || 5; // Cargar intervalo configurado
      }
      
      // Cargar configuración de Nextcloud (async)
      // Nota: loadConfig ahora es async, pero no esperamos aquí para no bloquear la inicialización
      this.nextcloudService.loadConfig().catch(err => {
        console.error('Error cargando configuración Nextcloud:', err);
      });
    } catch (error) {
      console.error('Error cargando configuración de sincronización:', error);
    }
  }

  /**
   * Guarda la configuración de sincronización
   */
  saveSyncConfig() {
    const config = {
      syncEnabled: this.syncEnabled,
      lastSyncTime: this.lastSyncTime?.toISOString(),
      autoSyncIntervalMinutes: this.autoSyncIntervalMinutes
    };
    localStorage.setItem('nodeterm_sync_config', JSON.stringify(config));
  }

  /**
   * Habilita o deshabilita la sincronización
   */
  setSyncEnabled(enabled) {
    this.syncEnabled = enabled;
    this.saveSyncConfig();

    if (enabled) {
      this.startAutoSync();
    } else {
      this.stopAutoSync();
    }
  }

  /**
   * Inicia la sincronización automática
   */
  startAutoSync() {
    this.stopAutoSync(); // Detener cualquier intervalo existente

    // Sincronizar según el intervalo configurado
    const intervalMs = this.autoSyncIntervalMinutes * 60 * 1000;
    this.autoSyncInterval = setInterval(() => {
      if (this.syncEnabled && !this.syncInProgress) {
        this.syncToCloud().catch(error => {
          console.error('Error en sincronización automática:', error);
        });
      }
      this.lastSyncTime = new Date();
      this.saveSyncConfig();
    }, intervalMs);
  }

  /**
   * Detiene la sincronización automática
   */
  stopAutoSync() {
    if (this.autoSyncInterval) {
      clearInterval(this.autoSyncInterval);
      this.autoSyncInterval = null;
    }
  }

  /**
   * Configura el intervalo de sincronización automática
   */
  setAutoSyncInterval(minutes) {
    if (minutes < 1 || minutes > 1440) { // Entre 1 minuto y 24 horas
      throw new Error('El intervalo debe estar entre 1 minuto y 24 horas');
    }
    
    this.autoSyncIntervalMinutes = minutes;
    this.saveSyncConfig();
    
    // Si la sincronización automática está habilitada, reiniciar con el nuevo intervalo
    if (this.syncEnabled) {
      this.startAutoSync();
    }
  }

  /**
   * Obtiene el intervalo de sincronización actual
   */
  getAutoSyncInterval() {
    return this.autoSyncIntervalMinutes;
  }

  /**
   * Obtiene todos los datos locales que deben sincronizarse
   */
  getAllLocalData() {
    const data = {
      // Configuraciones de terminal
      statusBarHeight: localStorage.getItem('basicapp_statusbar_height'),
      localFontFamily: localStorage.getItem('basicapp_local_terminal_font_family'),
      localFontSize: localStorage.getItem('basicapp_local_terminal_font_size'),
      localPowerShellTheme: localStorage.getItem('basicapp_local_powershell_theme'),
      localLinuxTerminalTheme: localStorage.getItem('basicapp_local_linux_terminal_theme'),
      
      // Configuraciones de UI
      uiTheme: localStorage.getItem('ui_theme'),
      statusBarTheme: localStorage.getItem('basicapp_statusbar_theme'),
      terminalTheme: localStorage.getItem('basicapp_terminal_theme'),
      iconTheme: localStorage.getItem('iconTheme'),
      uiFont: localStorage.getItem('uiFont'),
      uiFontSize: localStorage.getItem('uiFontSize'),
      explorerFont: localStorage.getItem('explorerFont'),
      explorerFontSize: localStorage.getItem('explorerFontSize'),
      explorerColorTheme: localStorage.getItem('explorerColorTheme'),
      sidebarFont: localStorage.getItem('sidebarFont'),
      sidebarFontSize: localStorage.getItem('sidebarFontSize'),
      statusBarIconTheme: localStorage.getItem('basicapp_statusbar_icon_theme'),
      statusBarPollingInterval: localStorage.getItem('statusBarPollingInterval'),
      
      // Historial de conexiones
      connectionHistory: localStorage.getItem('nodeterm_connection_history'),
      favoriteConnections: localStorage.getItem('nodeterm_favorite_connections'),

      // Notas / documentos (mismos nombres que localStorage para applyRemoteData)
      documents_encrypted: localStorage.getItem('documents_encrypted'),
      documentManagerNodes: localStorage.getItem('documentManagerNodes'),
      documents_expanded_keys: localStorage.getItem('documents_expanded_keys'),
      
      // Metadatos de sincronización
      syncTimestamp: new Date().toISOString(),
      version: '1.0'
    };

    // Agregar todas las configuraciones con sus nombres exactos de LocalStorage para sincronización completa
    const configKeys = [
      'ui_theme', 'iconTheme', 'iconThemeSidebar', 'actionBarIconTheme', 'sessionActionIconTheme',
      'iconThemeColorMode', 'iconThemeColor', 'iconThemeSidebarColorMode', 'iconThemeSidebarColor',
      'sessionActionIconColorMode', 'sessionActionIconColor',
      TREE_THEME_STORAGE_KEY, 'treeTheme', 'sidebarSectionAppearance',
      'localLinuxTerminalTheme', 'localPowerShellTheme', 'localDockerTerminalTheme',
      'basicapp_statusbar_theme', 'basicapp_terminal_theme', 'basicapp_statusbar_icon_theme',
      'basicapp_statusbar_layout', 'basicapp_statusbar_height', 'basicapp_local_powershell_theme',
      'basicapp_local_linux_terminal_theme', 'uiFont', 'uiFontSize', 'sidebarFont', 'sidebarFontSize', 'uiFontColor',
      'sidebarFontColor', 'sidebarFontColorSource', 'homeTabFont', 'homeTabFontSize', 'explorerFont', 'explorerFontSize',
      'explorerColorTheme', 'basicapp_local_terminal_font_family', 'basicapp_local_terminal_font_size',
      'nodeterm_linux_font_size', 'nodeterm_docker_font_family', 'nodeterm_docker_font_size',
      'custom_titlebar_color', 'titlebar_color_mode', 'use_primary_colors_titlebar',
      'nodeterm_ui_anim_speed', 'nodeterm_ui_reduced_motion', 'nodeterm_ui_lite_effects', 'nodeterm_themes_per_row',
      'connectionDetailsPanelHeight', 'lock_home_button', 'localTelemetryEnabled', 'nodeterm_fav_type',
      'audit_auto_recording', 'audit_recording_quality', 'audit_encrypt_recordings',
      'nodeterm_language', 'home_tab_icon', 'statusBarIconTheme', 'statusBarPollingInterval',
      'nodeterm_interactive_icon', 'nodeterm_tab_theme', 'nodeterm_tab_layout', 'nodeterm_groups_inline',
      'nodeterm_sync_config', 'nodeterm_connection_history', 'ai_clients_enabled', 'selectedMcpServers',
      'nodeterm_default_local_terminal', 'nodeterm_scrollback_lines',
      ...NC_BUNDLE_TOOLS
    ];

    configKeys.forEach(key => {
      const val = localStorage.getItem(key);
      if (val === null) return;
      // Una lista vacía no debe viajar: un cliente anterior la escribiría encima de datos reales.
      if (NC_BUNDLE_TOOLS.includes(key) && isBlankToolPayload(val)) return;
      data[key] = val;
    });

    // Agregar temas de pestañas dinámicos (tab_theme_*)
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && (key.startsWith('tab_theme_') || key === 'tab_theme_default' || key === 'tab_theme_active' || key === 'tab_theme_hover')) {
        data[key] = localStorage.getItem(key);
      }
    }

    // Filtrar valores null/undefined y strings "undefined"
    Object.keys(data).forEach(key => {
      if (data[key] === null || data[key] === undefined || data[key] === 'undefined') {
        delete data[key];
      }
    });

    return normalizeTreeSettings(data);
  }

  /**
   * Aplica datos sincronizados a localStorage
   */
  applyRemoteData(data) {
    if (!data || typeof data !== 'object') {
      throw new Error('Datos remotos inválidos');
    }

    data = normalizeTreeSettings(data);
    const applied = [];
    
    // 1. Restaurar ui_theme primero
    if (data.ui_theme) {
      localStorage.setItem('ui_theme', data.ui_theme);
    } else if (data.uiTheme) {
      localStorage.setItem('ui_theme', data.uiTheme);
    } else {
      localStorage.setItem('ui_theme', 'Light');
    }

    // 2. Mapear retrocompatibilidad de claves antiguas si es necesario
    const CLOUD_TO_LOCAL_KEY_MAP = {
      statusBarHeight: 'basicapp_statusbar_height',
      localFontFamily: 'basicapp_local_terminal_font_family',
      localFontSize: 'basicapp_local_terminal_font_size',
      localPowerShellTheme: 'basicapp_local_powershell_theme',
      localLinuxTerminalTheme: 'basicapp_local_linux_terminal_theme',
      statusBarTheme: 'basicapp_statusbar_theme',
      terminalTheme: 'basicapp_terminal_theme',
      statusBarIconTheme: 'basicapp_statusbar_icon_theme',
      connectionHistory: 'nodeterm_connection_history',
    };

    Object.keys(data).forEach(key => {
      if (key === 'syncTimestamp' || key === 'version' || key === 'uiTheme' || key === 'ui_theme') return;
      if (data[key] !== null && data[key] !== undefined) {
        const localKey = CLOUD_TO_LOCAL_KEY_MAP[key] || key;
        if (NC_BUNDLE_TOOLS.includes(localKey)) {
          if (!applyToolStorageValue(localKey, data[key])) return;
        } else {
          localStorage.setItem(localKey, data[key]);
        }
        applied.push(localKey);
      }
    });

    if (applied.some((key) => NC_BUNDLE_TOOLS.includes(key))) {
      dispatchToolsStorageUpdated();
    }

    // Recargar temas después de aplicar los datos
    this.reloadThemesFromStorage();

    return applied;
  }

  /**
   * Recarga todos los temas desde localStorage
   */
  reloadThemesFromStorage() {
    try {
      // Aplicando temas desde configuración descargada
      
      // Debug completo del estado de localStorage
          // Logs de debug removidos para limpiar la consola
      
      // Recargar tema UI
      const uiTheme = localStorage.getItem('ui_theme');
      if (uiTheme && themeManager) {
        themeManager.applyTheme(uiTheme);
      }

      // Recargar tema de status bar
      const statusBarTheme = localStorage.getItem('basicapp_statusbar_theme');
      if (statusBarTheme && statusBarThemeManager) {
        statusBarThemeManager.applyTheme(statusBarTheme);
      }

      // Disparar evento global para notificar cambios de configuración
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('settings-updated', {
          detail: { source: 'sync', timestamp: new Date().toISOString() }
        }));
      }

    } catch (error) {
      console.error('[SYNC] Error recargando temas:', error);
    }
  }

  /**
   * Cuenta recursivamente todos los secretos en el árbol de passwords
   * @param {Array} nodes - Array de nodos del árbol
   * @returns {Object} - Objeto con conteos por tipo de secreto
   */
  countAllSecretsRecursively(nodes) {
    if (!Array.isArray(nodes)) return { total: 0, byType: {} };
    
    let total = 0;
    const byType = {
      password: 0,
      crypto_wallet: 0,
      api_key: 0,
      secure_note: 0
    };
    
    const countRecursive = (nodeList) => {
      if (!Array.isArray(nodeList)) return;
      
      nodeList.forEach(node => {
        // Verificar si es un secreto (no una carpeta)
        const secretType = node.data?.type;
        const isSecret = secretType && ['password', 'crypto_wallet', 'api_key', 'secure_note'].includes(secretType);
        
        if (isSecret) {
          total++;
          if (byType[secretType] !== undefined) {
            byType[secretType]++;
          }
        }
        
        // Recursivamente contar en hijos
        if (node.children && Array.isArray(node.children) && node.children.length > 0) {
          countRecursive(node.children);
        }
      });
    };
    
    countRecursive(nodes);
    return { total, byType };
  }

  /**
   * Sincroniza datos locales a la nube
   */
  async syncToCloud(treeJson) {
    if (!this.nextcloudService.isConfigured) {
      throw new Error('Nextcloud no está configurado');
    }

    if (this.syncInProgress) {
      throw new Error('Sincronización ya en progreso');
    }

    this.syncInProgress = true;

    try {
      // Si no se pasa treeJson, obtenerlo de localStorage
      if (!treeJson) {
        const localTree = localStorage.getItem('basicapp2_tree_data');
        if (localTree) {
          treeJson = localTree;
          // treeJson obtenido de localStorage
        } else {
          console.warn('[SYNC][AUTO] No se encontró treeJson en localStorage, se subirá árbol vacío.');
          treeJson = '[]';
        }
      }
      // Árbol visual: sin credenciales en JSON si existe vault cifrado local
      const { treeJson: cloudTreeJson, sanitized: treeSanitized } = prepareTreeJsonForCloudUpload(treeJson);
      await this.nextcloudService.uploadFile('nodeterm-tree.json', cloudTreeJson);

      // Vault de conexiones (blob ya cifrado; no exporta la clave maestra)
      let connectionsVaultUploaded = false;
      const connectionsEncrypted = localStorage.getItem('connections_encrypted');
      if (connectionsEncrypted) {
        await this.nextcloudService.uploadFile(NC_FILE_CONNECTIONS_VAULT, connectionsEncrypted);
        connectionsVaultUploaded = true;
      }
      // Obtener datos locales
      const localData = this.getAllLocalData();
      // Exportando datos locales
      // Convertir a JSON
      const jsonData = JSON.stringify(localData, null, 2);
      
      // Verificando tema UI
      // Subir configuración general a Nextcloud
      const uploadResult = await this.nextcloudService.uploadFile('nodeterm-settings.json', jsonData);
      // Configuración subida a la nube
      
      // Sincronizar sesiones cifradas si hay clave maestra
      let sessionsResult = null;
      if (await this.secureStorage.checkHasSavedMasterKey()) {
        try {
          const sessionManager = await this.getSessionManager();
          if (sessionManager) {
            const masterKey = await this.secureStorage.getMasterKey();
            if (masterKey) {
              const encryptedSessions = await sessionManager.exportAllDataForSync(masterKey);
              // Exportando sesiones cifradas
              const sessionsJson = JSON.stringify(encryptedSessions, null, 2);
              const uploadSessionsResult = await this.nextcloudService.uploadFile('nodeterm-sessions.enc', sessionsJson);
              // Sesiones cifradas subidas a la nube
              sessionsResult = {
                success: true,
                count: sessionManager.getAllSessions().length
              };
            }
          } else {
            sessionsResult = {
              success: false,
              error: 'No se pudo cargar SessionManager'
            };
          }
        } catch (error) {
          console.warn('Error sincronizando sesiones cifradas:', error);
          sessionsResult = {
            success: false,
            error: error.message
          };
        }
      }
      
      // Sincronizar passwords (el blob cifrado no requiere clave en memoria; la clave solo para migrar/contar)
      let passwordsResult = null;
      try {
        const encryptedPasswordsData = localStorage.getItem('passwords_encrypted');
        if (encryptedPasswordsData) {
          await this.nextcloudService.uploadFile('nodeterm-passwords.enc', encryptedPasswordsData);
          passwordsResult = {
            success: true,
            count: 'unknown',
            message: 'Vault de contraseñas subido a Nextcloud'
          };
          const masterKey = await this.secureStorage.getMasterKey();
          if (masterKey) {
            try {
              const encryptedObj = JSON.parse(encryptedPasswordsData);
              const decryptedPasswords = await this.secureStorage.decryptData(encryptedObj, masterKey);
              if (Array.isArray(decryptedPasswords)) {
                const counts = this.countAllSecretsRecursively(decryptedPasswords);
                console.log('[SYNC] Secretos subidos a Nextcloud:', {
                  total: counts.total,
                  porTipo: counts.byType,
                  estructura: 'Árbol completo con carpetas y secretos'
                });
                passwordsResult = {
                  success: true,
                  count: counts.total,
                  byType: counts.byType,
                  message: `Subidos ${counts.total} secreto(s) a Nextcloud`
                };
              }
            } catch (countError) {
              console.warn('Error contando passwords al subir:', countError);
            }
          }
        } else {
          const plainPasswords = localStorage.getItem('passwordManagerNodes');
          if (plainPasswords) {
            const masterKey = await this.secureStorage.getMasterKey();
            if (masterKey) {
              const passwordNodes = JSON.parse(plainPasswords);
              const counts = this.countAllSecretsRecursively(passwordNodes);
              const encrypted = await this.secureStorage.encryptData(passwordNodes, masterKey);
              const encryptedJson = JSON.stringify(encrypted, null, 2);
              await this.nextcloudService.uploadFile('nodeterm-passwords.enc', encryptedJson);
              passwordsResult = {
                success: true,
                count: counts.total,
                byType: counts.byType,
                message: `Subidos ${counts.total} secreto(s) a Nextcloud`
              };
            } else {
              // ✅ SEGURIDAD: no sincronizar vault en claro sin master key
              passwordsResult = {
                success: false,
                count: 0,
                message: 'Master key requerida para sincronizar contraseñas de forma cifrada'
              };
            }
          } else {
            passwordsResult = {
              success: true,
              count: 0,
              message: 'No hay passwords para sincronizar'
            };
          }
        }
      } catch (error) {
        console.warn('Error sincronizando passwords:', error);
        passwordsResult = {
          success: false,
          error: error.message
        };
      }
      
      // Notas, favoritos y metadatos de passwords: JSON dedicados (no depender solo de nodeterm-settings.json)
      let documentsResult = null;
      let favoritesResult = null;
      let passwordsMetaResult = null;
      try {
        documentsResult = await ncUploadJsonBundle(this.nextcloudService, 'nodeterm-documents.json', NC_BUNDLE_DOCUMENTS);
      } catch (err) {
        console.warn('[SYNC] Error subiendo nodeterm-documents.json:', err);
        documentsResult = { success: false, error: err.message };
      }
      try {
        favoritesResult = await ncUploadJsonBundle(this.nextcloudService, 'nodeterm-favorites.json', NC_BUNDLE_FAVORITES);
      } catch (err) {
        console.warn('[SYNC] Error subiendo nodeterm-favorites.json:', err);
        favoritesResult = { success: false, error: err.message };
      }
      try {
        passwordsMetaResult = await ncUploadJsonBundle(
          this.nextcloudService,
          'nodeterm-passwords-meta.json',
          NC_BUNDLE_PASSWORDS_META
        );
      } catch (err) {
        console.warn('[SYNC] Error subiendo nodeterm-passwords-meta.json:', err);
        passwordsMetaResult = { success: false, error: err.message };
      }

      let toolsResult = null;
      try {
        const toolsPayload = {};
        NC_BUNDLE_TOOLS.forEach((key) => {
          const value = localStorage.getItem(key);
          if (value != null && !isBlankToolPayload(value)) toolsPayload[key] = value;
        });
        if (Object.keys(toolsPayload).length === 0) {
          toolsResult = { skipped: true };
        } else {
          await this.nextcloudService.uploadFile(NC_FILE_TOOLS, JSON.stringify(toolsPayload, null, 2));
          toolsResult = { success: true, keys: Object.keys(toolsPayload).length };
        }
      } catch (err) {
        console.warn('[SYNC] Error subiendo nodeterm-tools.json:', err);
        toolsResult = { success: false, error: err.message };
      }

      let forensicsResult = null;
      try {
        const forensicsBundle = await readForensicsBundle();
        if (forensicsBundle) {
          await this.nextcloudService.uploadFile(NC_FILE_FORENSICS, JSON.stringify(forensicsBundle));
          forensicsResult = { success: true, cases: forensicsBundle.cases.length };
        } else {
          forensicsResult = { success: true, skipped: true, cases: 0 };
        }
      } catch (err) {
        console.warn('[SYNC] Error subiendo nodeterm-forensics.json:', err);
        forensicsResult = { success: false, error: err.message };
      }

      // Binarios de la biblioteca: van aparte porque no caben en el bundle JSON
      let libraryResult = null;
      try {
        libraryResult = await requestLibrarySync();
        if (libraryResult?.success && !libraryResult.skipped) {
          console.log('[SYNC] Biblioteca:', {
            subidos: libraryResult.uploaded,
            descargados: libraryResult.downloaded,
            conflictos: libraryResult.conflicts?.length || 0
          });
        }
      } catch (err) {
        console.warn('[SYNC] Error sincronizando la biblioteca:', err);
        libraryResult = { success: false, error: err.message };
      }

      let extraVaultsResult = null;
      if (isMultiVaultEnabled()) {
        try {
          extraVaultsResult = await uploadExtraVaultsToCloud(this.nextcloudService);
        } catch (err) {
          console.warn('[SYNC] Error subiendo vaults extras:', err);
          extraVaultsResult = { success: false, error: err.message };
        }
      }

      try {
        const manifest = buildSyncManifest({
          connectionsVault: connectionsVaultUploaded,
          passwordsVault: !!localStorage.getItem('passwords_encrypted'),
          treeSanitized,
          extraVaultIds: extraVaultsResult?.extraVaultIds || []
        });
        await this.nextcloudService.uploadFile(
          NC_FILE_SYNC_MANIFEST,
          JSON.stringify(manifest, null, 2)
        );
      } catch (err) {
        console.warn('[SYNC] Error subiendo manifiesto de sincronización:', err);
      }

      // Actualizar tiempo de sincronización
      this.lastSyncTime = new Date();
      this.saveSyncConfig();
      
      return {
        success: true,
        message: 'Datos sincronizados a la nube',
        timestamp: this.lastSyncTime,
        itemsCount: Object.keys(localData).length - 2, // Excluir metadatos
        sessions: sessionsResult,
        connections: { vaultUploaded: connectionsVaultUploaded, treeSanitized },
        passwords: passwordsResult,
        documents: documentsResult,
        favorites: favoritesResult,
        passwordsMeta: passwordsMetaResult,
        tools: toolsResult,
        forensics: forensicsResult,
        library: libraryResult,
        extraVaults: extraVaultsResult
      };
    } finally {
      this.syncInProgress = false;
    }
  }

  /**
   * Sincroniza datos desde la nube
   */
  async syncFromCloud() {
    if (!this.nextcloudService.isConfigured) {
      throw new Error('Nextcloud no está configurado');
    }

    if (this.syncInProgress) {
      throw new Error('Sincronización ya en progreso');
    }

    this.syncInProgress = true;

    try {
      // Descargar configuración general
      const jsonData = await this.nextcloudService.downloadFile('nodeterm-settings.json');
      
      if (!jsonData) {
        throw new Error('No se encontró archivo de configuración en la nube');
      }
      
      // Parse JSON
      const remoteData = JSON.parse(jsonData);
      
      // Aplicar datos localmente (esto ya incluye la recarga de temas)
      const appliedItems = this.applyRemoteData(remoteData);

      let toolsApplied = false;
      try {
        const rawTools = await this.nextcloudService.downloadFile(NC_FILE_TOOLS);
        if (rawTools) {
          const toolsData = JSON.parse(rawTools);
          NC_BUNDLE_TOOLS.forEach((key) => {
            if (!Object.prototype.hasOwnProperty.call(toolsData, key) || toolsData[key] == null) return;
            if (applyToolStorageValue(key, toolsData[key])) {
              toolsApplied = true;
              appliedItems.push(key);
            }
          });
          if (toolsApplied) dispatchToolsStorageUpdated();
        }
      } catch (e) {
        console.warn('[SYNC] nodeterm-tools.json (descarga):', e.message);
      }

      let forensicsResult = null;
      try {
        const rawForensics = await this.nextcloudService.downloadFile(NC_FILE_FORENSICS);
        if (rawForensics) {
          forensicsResult = await writeForensicsBundle(JSON.parse(rawForensics));
        }
      } catch (e) {
        console.warn('[SYNC] nodeterm-forensics.json (descarga):', e.message);
        forensicsResult = { success: false, error: e.message };
      }

      // Bundles JSON dedicados (documentos, favoritos, metadatos passwords)
      try {
        if (!isVaultWipePendingSetup()) {
          await ncDownloadJsonBundle(this.nextcloudService, 'nodeterm-documents.json', NC_BUNDLE_DOCUMENTS);
        }
      } catch (e) {
        console.warn('[SYNC] nodeterm-documents.json (descarga):', e.message);
      }
      try {
        const favApplied = await ncDownloadJsonBundle(
          this.nextcloudService,
          'nodeterm-favorites.json',
          NC_BUNDLE_FAVORITES
        );
        if (favApplied && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('favorite-groups-updated', { detail: { source: 'nextcloud-sync' } }));
        }
      } catch (e) {
        console.warn('[SYNC] nodeterm-favorites.json (descarga):', e.message);
      }

      // Vault de conexiones (cifrado con clave maestra del usuario; la clave no viaja a la nube)
      let connectionsResult = null;
      let connectionsVaultApplied = false;
      const skipVaultHydrate = isVaultWipePendingSetup();
      try {
        if (skipVaultHydrate) {
          connectionsResult = {
            success: true,
            message: 'Vault de conexiones omitido: pendiente crear clave maestra tras wipe'
          };
        } else {
          const connectionsData = await this.nextcloudService.downloadFile(NC_FILE_CONNECTIONS_VAULT);
          if (connectionsData) {
            const wrote = setVaultEncryptedItem('connections_encrypted', connectionsData);
            if (!wrote.ok) {
              console.error('[SYNC] Vault conexiones nube rechazado:', wrote.reason);
              connectionsResult = { success: false, error: wrote.reason };
            } else {
              connectionsVaultApplied = true;
              localStorage.removeItem('basicapp2_tree_data');

              const masterKey = await this.secureStorage.getMasterKey();
              connectionsResult = {
                success: true,
                message: masterKey
                  ? 'Conexiones descargadas desde vault cifrado'
                  : 'Vault de conexiones descargado; configura la misma clave maestra para ver credenciales'
              };
              dispatchConnectionsSyncedFromCloud({ unlocked: !!masterKey });
            }
          }
        }
      } catch (error) {
        console.warn('Error descargando vault de conexiones:', error);
        connectionsResult = { success: false, error: error.message };
      }

      // Sincronizar sesiones cifradas si hay clave maestra
      let sessionsResult = null;
      if (await this.secureStorage.checkHasSavedMasterKey()) {
        try {
          const sessionManager = await this.getSessionManager();
          if (sessionManager) {
            const masterKey = await this.secureStorage.getMasterKey();
            if (masterKey) {
              // Intentar descargar sesiones cifradas
              const sessionsData = await this.nextcloudService.downloadFile('nodeterm-sessions.enc');
              if (sessionsData) {
                const encryptedSessions = JSON.parse(sessionsData);
                // Restaurando sesiones cifradas
                try {
                  const importResult = await sessionManager.importAllDataFromSync(encryptedSessions, masterKey);
                  // Sesiones importadas correctamente
                  sessionsResult = {
                    success: true,
                    sessionsImported: importResult.sessionsImported,
                    metadata: importResult.metadata
                  };
                } catch (error) {
                  console.error('[SYNC] Error en importAllDataFromSync:', error);
                  sessionsResult = {
                    success: false,
                    error: error.message
                  };
                }
              }
            }
          } else {
            sessionsResult = {
              success: false,
              error: 'No se pudo cargar SessionManager'
            };
          }
        } catch (error) {
          console.warn('Error sincronizando sesiones desde la nube:', error);
          sessionsResult = {
            success: false,
            error: error.message
          };
        }
      }
      
      // Descargar vault de passwords (siempre; el blob ya está cifrado con la clave maestra del usuario)
      let passwordsResult = null;
      let passwordsVaultFileApplied = false;
      try {
        if (skipVaultHydrate) {
          passwordsResult = {
            success: true,
            passwordsImported: 0,
            message: 'Vault de passwords omitido: pendiente crear clave maestra tras wipe'
          };
        } else {
        const passwordsData = await this.nextcloudService.downloadFile('nodeterm-passwords.enc');
        if (passwordsData) {
          const wrotePw = setVaultEncryptedItem('passwords_encrypted', passwordsData);
          if (!wrotePw.ok) {
            console.error('[SYNC] Vault passwords nube rechazado:', wrotePw.reason);
            passwordsResult = { success: false, error: wrotePw.reason };
          } else {
          passwordsVaultFileApplied = true;
          localStorage.removeItem('passwordManagerNodes');

          let importCount = null;
          const masterKey = await this.secureStorage.getMasterKey();
          if (masterKey) {
            try {
              const encryptedObj = JSON.parse(passwordsData);
              const decryptedPasswords = await this.secureStorage.decryptData(encryptedObj, masterKey);
              if (Array.isArray(decryptedPasswords)) {
                const counts = this.countAllSecretsRecursively(decryptedPasswords);
                importCount = counts.total;
                console.log('[SYNC] Secretos descargados desde Nextcloud:', {
                  total: counts.total,
                  porTipo: counts.byType,
                  estructura: 'Árbol completo con carpetas y secretos'
                });
                passwordsResult = {
                  success: true,
                  passwordsImported: counts.total,
                  byType: counts.byType,
                  message: `Descargados ${counts.total} secreto(s) desde Nextcloud`
                };
              } else {
                passwordsResult = {
                  success: true,
                  passwordsImported: 0,
                  message: 'Vault descargado; estructura inválida al descifrar'
                };
              }
            } catch (countError) {
              console.warn('Error contando passwords importados:', countError);
              passwordsResult = {
                success: true,
                passwordsImported: 'unknown',
                message: 'Vault descargado (desbloquea la clave maestra para ver los secretos)'
              };
            }
          } else {
            passwordsResult = {
              success: true,
              passwordsImported: 'unknown',
              message: 'Vault descargado; desbloquea la clave maestra para ver los secretos'
            };
          }

          dispatchPasswordsSyncedFromCloud({
            count: importCount,
            silent: false
          });
          }
        } else {
          passwordsResult = {
            success: true,
            passwordsImported: 0,
            message: 'No se encontró nodeterm-passwords.enc en la nube'
          };
        }
        }
      } catch (error) {
        console.warn('Error sincronizando passwords desde la nube:', error);
        passwordsResult = {
          success: false,
          error: error.message
        };
      }

      // Metadatos, árbol plano y copia del vault en JSON (respaldo si falta el .enc)
      let passwordsMetaApplied = false;
      try {
        if (skipVaultHydrate) {
          passwordsMetaApplied = false;
        } else {
        passwordsMetaApplied = await ncDownloadJsonBundle(
          this.nextcloudService,
          'nodeterm-passwords-meta.json',
          NC_BUNDLE_PASSWORDS_META,
          {
            passwordManagerNodes: () => !!localStorage.getItem('passwords_encrypted'),
            passwords_encrypted: () => passwordsVaultFileApplied
          }
        );
        if (passwordsMetaApplied && !passwordsVaultFileApplied) {
          dispatchPasswordsSyncedFromCloud({ count: null, silent: false });
        } else if (passwordsMetaApplied && passwordsVaultFileApplied) {
          dispatchPasswordsSyncedFromCloud({ count: null, silent: true });
        }
        }
      } catch (e) {
        console.warn('[SYNC] nodeterm-passwords-meta.json (descarga):', e.message);
      }

      let extraVaultsResult = null;
      if (isMultiVaultEnabled() && !skipVaultHydrate) {
        try {
          const manifest = await this.readCloudSyncManifest();
          extraVaultsResult = await downloadExtraVaultsFromCloud(this.nextcloudService, {
            extraVaultIds: manifest?.extraVaultIds || []
          });
        } catch (e) {
          console.warn('[SYNC] Error descargando vaults extras:', e.message);
          extraVaultsResult = { success: false, error: e.message };
        }
      }
      
      // Actualizar tiempo de sincronización
      this.lastSyncTime = new Date();
      this.saveSyncConfig();

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('documents-storage-updated'));
      }

      const security = await this.buildDownloadSecuritySummary({
        connectionsVaultApplied,
        passwordsVaultApplied: passwordsVaultFileApplied,
        extraVaultsApplied: !!(extraVaultsResult?.restored?.length)
      });

      if (security.requiresMasterKey && !security.canUnlockSecrets) {
        dispatchCloudRestoreRequiresMasterKey({
          vaultsDownloaded: security.vaultsDownloaded,
          legacyPlainTreePossible: security.legacyPlainTreePossible
        });
      }
      
      return {
        success: true,
        message: 'Datos descargados desde la nube',
        timestamp: this.lastSyncTime,
        itemsCount: appliedItems.length,
        appliedItems,
        sessions: sessionsResult,
        connections: connectionsResult,
        passwords: passwordsResult,
        tools: { applied: toolsApplied },
        forensics: forensicsResult,
        extraVaults: extraVaultsResult,
        security
      };
    } finally {
      this.syncInProgress = false;
    }
  }

  /**
   * Sincronización bidireccional inteligente
   */
  async smartSync() {
    if (!this.nextcloudService.isConfigured) {
      throw new Error('Nextcloud no está configurado');
    }

    try {
      // Obtener información del archivo remoto
      const remoteFileInfo = await this.nextcloudService.getFileInfo('nodeterm-settings.json');
      
      if (!remoteFileInfo) {
        // No hay archivo remoto, subir datos locales
        return await this.syncToCloud();
      }
      
      // Comparar fechas de modificación
      const localLastModified = this.lastSyncTime || new Date(0);
      const remoteLastModified = remoteFileInfo.lastModified;
      
      if (remoteLastModified > localLastModified) {
        // Archivo remoto es más reciente, descargar
        return await this.syncFromCloud();
      } else {
        // Datos locales son más recientes o iguales, subir
        return await this.syncToCloud();
      }
    } catch (error) {
      console.error('Error en sincronización inteligente:', error);
      throw error;
    }
  }

  /**
   * Indica si en este dispositivo se puede descifrar lo descargado de la nube
   */
  async canUnlockCloudSecrets() {
    const hasKey = await this.secureStorage.checkHasSavedMasterKey();
    if (!hasKey) return false;
    const masterKey = await this.secureStorage.getMasterKey();
    return !!masterKey;
  }

  async readCloudSyncManifest() {
    try {
      const raw = await this.nextcloudService.downloadFile(NC_FILE_SYNC_MANIFEST);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  async buildDownloadSecuritySummary({
    connectionsVaultApplied,
    passwordsVaultApplied,
    extraVaultsApplied = false
  }) {
    const manifest = await this.readCloudSyncManifest();
    const hasLocalVaults = !!(
      localStorage.getItem('connections_encrypted') ||
      localStorage.getItem('passwords_encrypted')
    );
    const requiresMasterKey = !!(
      connectionsVaultApplied ||
      passwordsVaultApplied ||
      extraVaultsApplied ||
      hasLocalVaults ||
      (manifest?.extraVaultIds || []).length > 0 ||
      manifest?.requiresMasterKeyForSecrets
    );
    const canUnlockSecrets = requiresMasterKey ? await this.canUnlockCloudSecrets() : true;
    return {
      requiresMasterKey,
      canUnlockSecrets,
      vaultsDownloaded: {
        connections: connectionsVaultApplied,
        passwords: passwordsVaultApplied,
        extraVaults: !!extraVaultsApplied
      },
      masterKeyNeverSynced: true,
      legacyPlainTreePossible: manifest ? !manifest.treeSanitized : !connectionsVaultApplied
    };
  }

  /**
   * Obtiene el estado de la sincronización
   */
  getSyncStatus() {
    return {
      enabled: this.syncEnabled,
      configured: this.nextcloudService.isConfigured,
      lastSync: this.lastSyncTime,
      inProgress: this.syncInProgress,
      autoSyncActive: this.autoSyncInterval !== null,
      autoSyncIntervalMinutes: this.autoSyncIntervalMinutes
    };
  }

  /**
   * Obtiene estadísticas de sincronización
   */
  async getSyncStats() {
    if (!this.nextcloudService.isConfigured) {
      return null;
    }

    try {
      const files = await this.nextcloudService.listFiles();
      const settingsFile = await this.nextcloudService.getFileInfo('nodeterm-settings.json');
      
      return {
        totalFiles: files.length,
        settingsFileExists: !!settingsFile,
        settingsFileSize: settingsFile?.size || 0,
        settingsLastModified: settingsFile?.lastModified
      };
    } catch (error) {
      console.error('Error obteniendo estadísticas:', error);
      return null;
    }
  }

  /**
   * Limpia todos los datos de sincronización
   */
  clearSyncData() {
    this.stopAutoSync();
    this.syncEnabled = false;
    this.lastSyncTime = null;
    localStorage.removeItem('nodeterm_sync_config');
    this.nextcloudService.clearConfig();
  }
}

export default SyncManager;