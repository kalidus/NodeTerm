/**
 * ExportImportService - Servicio para exportar/importar todos los datos de NodeTerm
 * Características:
 * - Exporta conexiones, contraseñas, conversaciones, configuraciones, notas/documentos
 * - Encriptación AES-256-GCM opcional con contraseña
 * - Validación de integridad de datos
 * - NO exporta la master key por seguridad
 * - Formato de archivo: .nodeterm (JSON encriptado)
 */

import { getVersionInfo } from '../version-info';
import { normalizeTreeSettings, TREE_THEME_STORAGE_KEY } from '../themes/tree-themes';
import { helpers as connectionHelpers } from '../utils/connectionStore';

class ExportImportService {
  constructor() {
    this.supportedVersion = '1.0';
    this.supportedVersions = ['1.0', '1.1'];
    this.fileExtension = '.nodeterm';
  }

  /** Quita secretos de listas de favoritos/historial antes de exportar. */
  redactConnectionList(list) {
    if (!Array.isArray(list)) return list;
    const redact = connectionHelpers.redactSensitiveFields || ((item) => item);
    return list.map((item) => redact(item));
  }

  /**
   * Obtiene todas las claves de localStorage con un prefijo específico
   */
  getKeysWithPrefix(prefix) {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(prefix)) {
        keys.push(key);
      }
    }
    return keys;
  }

  /**
   * Obtiene todas las claves de localStorage (para debugging)
   */
  getAllStorageKeys() {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key) {
        keys.push(key);
      }
    }
    return keys;
  }

  /**
   * Obtiene configuración de temas de tabs
   */
  getTabThemeConfig() {
    const tabThemeKeys = this.getKeysWithPrefix('tab_theme_');
    const config = {};
    tabThemeKeys.forEach(key => {
      config[key] = this.safeGetItem(key);
    });
    // También incluir claves específicas conocidas
    const knownTabKeys = [
      'tab_theme_default',
      'tab_theme_active',
      'tab_theme_hover'
    ];
    knownTabKeys.forEach(key => {
      const value = this.safeGetItem(key);
      if (value !== null) {
        config[key] = value;
      }
    });
    return config;
  }

  /**
   * Exporta todos los datos seleccionados
   * @param {Object} options - Opciones de exportación
   * @param {boolean} options.connections - Incluir conexiones
   * @param {boolean} options.passwords - Incluir contraseñas
   * @param {boolean} options.conversations - Incluir conversaciones IA
   * @param {boolean} options.config - Incluir configuraciones
   * @param {boolean} options.recordings - Incluir grabaciones (metadata)
   * @param {boolean} options.documents - Incluir notas/documentos (árbol Tiptap)
   * @param {string} options.encryptPassword - Contraseña para encriptar (opcional)
   * @returns {Promise<Object>} Datos exportados
   */
  async exportAllData(options = {}) {
    const {
      connections = true,
      passwords = true,
      conversations = false,
      config = true,
      recordings = false,
      documents = true,
      encryptPassword = null,
      connectionsVaultId = null, // legacy: null/'default' | 'all' | extraId
      connectionsVaultIds = null, // preferido: subset de vault ids
      connectionsVaultName = null,
      availableVaults = null // opcional: [{id,name}] para normalizar sin IPC
    } = options;

    const {
      connectionVaultStorageKey,
      passwordVaultStorageKey,
      documentVaultStorageKey,
      DEFAULT_VAULT_ID
    } = require('../shared/vault-connection-trees');
    const {
      ALL_VAULTS_ID,
      BACKUP_VERSION_ALL_VAULTS,
      BACKUP_VERSION_SINGLE,
      packAllExtraVaultEntries,
      normalizeExportVaultIds,
      filterExtraVaultMetas
    } = require('../shared/extra-vaults-backup');

    let extraVaultMetas = [];
    try {
      if (Array.isArray(availableVaults)) {
        extraVaultMetas = availableVaults.filter(
          (v) => v && v.id && v.id !== DEFAULT_VAULT_ID && v.id !== ALL_VAULTS_ID
        );
      } else if (window.electron?.vaults?.list) {
        const res = await window.electron.vaults.list();
        extraVaultMetas = res?.vaults || [];
      }
    } catch (e) {
      console.warn('[ExportImportService] No se pudo listar vaults extras:', e.message);
    }

    const availableForNormalize = [
      { id: DEFAULT_VAULT_ID, name: 'Vault principal' },
      ...extraVaultMetas
    ];
    const selectedVaultIds = normalizeExportVaultIds(
      connectionsVaultIds,
      connectionsVaultId,
      availableForNormalize
    );
    if (!selectedVaultIds.length) {
      throw new Error('Debes seleccionar al menos un vault para exportar');
    }

    const includesPrimary = selectedVaultIds.includes(DEFAULT_VAULT_ID);
    const selectedExtraMetas = filterExtraVaultMetas(extraVaultMetas, selectedVaultIds);
    const selectedExtraIds = selectedExtraMetas.map((v) => v.id);
    const isMultiVaultExport = selectedVaultIds.length > 1;
    // Un solo vault extra (sin principal): mismo comportamiento v1.0 de siempre
    const isExtraVault = !includesPrimary && selectedExtraIds.length === 1 && !isMultiVaultExport;
    const vaultId = isExtraVault
      ? selectedExtraIds[0]
      : includesPrimary
        ? DEFAULT_VAULT_ID
        : selectedExtraIds[0] || DEFAULT_VAULT_ID;

    const allExtrasSelected =
      extraVaultMetas.length > 0 &&
      selectedExtraIds.length === extraVaultMetas.length &&
      includesPrimary;
    const vaultScope = isMultiVaultExport
      ? allExtrasSelected
        ? 'all-vaults'
        : 'selected-vaults'
      : isExtraVault
        ? 'extra-vault'
        : 'primary';
    const skipGlobalCategories = !includesPrimary; // config/recordings solo con principal

    const selectedNames = selectedVaultIds.map((id) => {
      if (id === DEFAULT_VAULT_ID) return 'Vault principal';
      const meta = extraVaultMetas.find((v) => v.id === id);
      return meta?.name || id;
    });

    const exportData = {
      version: isMultiVaultExport ? BACKUP_VERSION_ALL_VAULTS : BACKUP_VERSION_SINGLE,
      exportedAt: new Date().toISOString(),
      appVersion: window.electronAPI?.getVersionInfo ? 
        (await window.electronAPI.getVersionInfo()).appVersion : getVersionInfo().appVersion,
      encrypted: !!encryptPassword,
      vault: isMultiVaultExport
        ? {
            id: allExtrasSelected ? ALL_VAULTS_ID : 'selected',
            name:
              connectionsVaultName ||
              (allExtrasSelected ? 'Todos los vaults' : selectedNames.join(', ')),
            scope: vaultScope,
            selectedIds: selectedVaultIds
          }
        : {
            id: vaultId,
            name:
              connectionsVaultName ||
              (isExtraVault
                ? selectedExtraMetas[0]?.name || vaultId
                : 'default'),
            scope: vaultScope
          },
      categories: {
        connections: connections,
        passwords: passwords,
        conversations: skipGlobalCategories ? false : conversations,
        config: skipGlobalCategories ? false : config,
        recordings: skipGlobalCategories ? false : recordings,
        documents: documents
      },
      data: {}
    };

    // Empaquetar bloques del vault "activo" (principal o un único extra)
    const packPrimaryLikeBlocks = includesPrimary || isExtraVault;

    try {
      // === 1. CONEXIONES ===
      if (connections && packPrimaryLikeBlocks) {
        const storageKey = connectionVaultStorageKey(vaultId);
        const treeData = isExtraVault ? null : this.safeGetItem('basicapp2_tree_data');
        const encryptedConnections = this.safeGetItem(storageKey);
        const importSources = isExtraVault ? null : this.safeGetItem('IMPORT_SOURCES');
        const favorites = isExtraVault ? null : this.safeGetItem('nodeterm_favorite_connections');
        const favoriteGroups = isExtraVault ? null : this.safeGetItem('nodeterm_favorite_groups');
        const favoriteGroupAssignments = isExtraVault
          ? null
          : this.safeGetItem('nodeterm_favorite_group_assignments');
        const favoriteMemberOrder = isExtraVault
          ? null
          : this.safeGetItem('nodeterm_favorite_member_order');
        const filterConfig = isExtraVault ? null : this.safeGetItem('nodeterm_filter_config');
        const groupAssignments = isExtraVault ? null : this.safeGetItem('nodeterm_group_assignments');
        
        console.log('[ExportImportService] Exportando conexiones:', {
          vaultId,
          selectedVaultIds,
          isMultiVaultExport,
          storageKey,
          hasTreeData: !!treeData,
          treeDataLength: Array.isArray(treeData) ? treeData.length : 'N/A',
          hasEncrypted: !!encryptedConnections,
          hasImportSources: !!importSources,
          hasFavorites: !!favorites,
          allKeys: this.getAllStorageKeys().filter(k => k.includes('tree') || k.includes('connection') || k.includes('basicapp'))
        });
        
        exportData.data.connections = {
          tree: treeData,
          encrypted: encryptedConnections,
          importSources: importSources,
          favorites: this.redactConnectionList(favorites),
          favoriteGroups: favoriteGroups,
          favoriteGroupAssignments: favoriteGroupAssignments,
          favoriteMemberOrder: favoriteMemberOrder,
          filterConfig: filterConfig,
          groupAssignments: groupAssignments,
          vaultId,
          vaultName: isExtraVault
            ? exportData.vault.name
            : includesPrimary
              ? 'Vault principal'
              : exportData.vault.name
        };
      }

      // === 2. CONTRASEÑAS ===
      if (passwords && packPrimaryLikeBlocks) {
        const pwKey = passwordVaultStorageKey(vaultId);
        const encryptedPasswords = this.safeGetItem(pwKey);
        const passwordNodes = isExtraVault
          ? null
          : this.safeGetItem('passwordManagerNodes');
        
        console.log('[ExportImportService] Exportando contraseñas:', {
          vaultId,
          storageKey: pwKey,
          hasEncrypted: !!encryptedPasswords,
          hasNodes: !!passwordNodes,
          nodesLength: Array.isArray(passwordNodes) ? passwordNodes.length : 'N/A',
          allKeys: this.getAllStorageKeys().filter(k => k.includes('password'))
        });
        
        exportData.data.passwords = {
          encrypted: encryptedPasswords,
          // Si hay vault cifrado, no exportar nodos en claro
          nodes: encryptedPasswords ? null : passwordNodes,
          expandedKeys: isExtraVault ? null : this.safeGetItem('passwords_expanded_keys'),
          allExpanded: isExtraVault ? null : this.safeGetItem('passwords_all_expanded'),
          count: isExtraVault ? null : this.safeGetItem('passwords_count'),
          vaultId,
          storageKey: pwKey
        };
      }

      // === 3. CONVERSACIONES DE IA (legacy; desactivado por defecto) ===
      if (conversations && !skipGlobalCategories) {
        const conversationKeys = this.getKeysWithPrefix('conversation_');
        const conversationData = {};
        conversationKeys.forEach(key => {
          conversationData[key] = this.safeGetItem(key);
        });
        
        console.log('[ExportImportService] Exportando conversaciones:', {
          conversationKeysCount: conversationKeys.length,
          conversationKeys: conversationKeys,
          hasIndex: !!this.safeGetItem('ai_conversations_index'),
          allKeys: this.getAllStorageKeys().filter(k => k.includes('conversation') || k.includes('ai_'))
        });
        
        exportData.data.conversations = {
          conversations: conversationData,
          index: this.safeGetItem('ai_conversations_index'),
          // Incluir backups si existen
          backups: this.getBackups()
        };
      }

      // === 4. CONFIGURACIONES ===
      if (config && !skipGlobalCategories) {
        const configData = {
          // Clientes de IA
          aiClientsEnabled: this.safeGetItem('ai_clients_enabled'),
          selectedMcpServers: this.safeGetItem('selectedMcpServers'),
          
          // Terminal
          defaultTerminal: this.safeGetItem('nodeterm_default_local_terminal'),
          scrollbackLines: this.safeGetItem('nodeterm_scrollback_lines'),
          
          // === TEMAS PRINCIPALES ===
          ui_theme: this.safeGetItem('ui_theme'),
          iconTheme: this.safeGetItem('iconTheme'),
          iconThemeSidebar: this.safeGetItem('iconThemeSidebar'),
          actionBarIconTheme: this.safeGetItem('actionBarIconTheme'),
          sessionActionIconTheme: this.safeGetItem('sessionActionIconTheme'),
          iconThemeColorMode: this.safeGetItem('iconThemeColorMode'),
          iconThemeColor: this.safeGetItem('iconThemeColor'),
          iconThemeSidebarColorMode: this.safeGetItem('iconThemeSidebarColorMode'),
          iconThemeSidebarColor: this.safeGetItem('iconThemeSidebarColor'),
          sessionActionIconColorMode: this.safeGetItem('sessionActionIconColorMode'),
          sessionActionIconColor: this.safeGetItem('sessionActionIconColor'),
          [TREE_THEME_STORAGE_KEY]: this.safeGetItem(TREE_THEME_STORAGE_KEY) ?? this.safeGetItem('treeTheme'),
          sidebarSectionAppearance: this.safeGetItem('sidebarSectionAppearance'),
          
          // === TEMAS DE TERMINAL ===
          localLinuxTerminalTheme: this.safeGetItem('localLinuxTerminalTheme'),
          localPowerShellTheme: this.safeGetItem('localPowerShellTheme'),
          localDockerTerminalTheme: this.safeGetItem('localDockerTerminalTheme'),
          
          // === FUENTES ===
          uiFont: this.safeGetItem('uiFont'),
          uiFontSize: this.safeGetItem('uiFontSize'),
          sidebarFont: this.safeGetItem('sidebarFont'),
          sidebarFontSize: this.safeGetItem('sidebarFontSize'),
          homeTabFont: this.safeGetItem('homeTabFont'),
          homeTabFontSize: this.safeGetItem('homeTabFontSize'),
          explorerFont: this.safeGetItem('explorerFont'),
          explorerFontSize: this.safeGetItem('explorerFontSize'),
          explorerColorTheme: this.safeGetItem('explorerColorTheme'),
          
          // Fuentes de terminal
          basicapp_local_terminal_font_family: this.safeGetItem('basicapp_local_terminal_font_family'),
          basicapp_local_terminal_font_size: this.safeGetItem('basicapp_local_terminal_font_size'),
          nodeterm_linux_font_size: this.safeGetItem('nodeterm_linux_font_size'),
          nodeterm_docker_font_family: this.safeGetItem('nodeterm_docker_font_family'),
          nodeterm_docker_font_size: this.safeGetItem('nodeterm_docker_font_size'),
          
          // === CONFIGURACIONES DE UI ===
          custom_titlebar_color: this.safeGetItem('custom_titlebar_color'),
          titlebar_color_mode: this.safeGetItem('titlebar_color_mode'),
          use_primary_colors_titlebar: this.safeGetItem('use_primary_colors_titlebar'),
          nodeterm_ui_anim_speed: this.safeGetItem('nodeterm_ui_anim_speed'),
          nodeterm_ui_reduced_motion: this.safeGetItem('nodeterm_ui_reduced_motion'),
          nodeterm_ui_lite_effects: this.safeGetItem('nodeterm_ui_lite_effects'),
          nodeterm_themes_per_row: this.safeGetItem('nodeterm_themes_per_row'),
          connectionDetailsPanelHeight: this.safeGetItem('connectionDetailsPanelHeight'),
          lock_home_button: this.safeGetItem('lock_home_button'),
          localTelemetryEnabled: this.safeGetItem('localTelemetryEnabled'),
          nodeterm_fav_type: this.safeGetItem('nodeterm_fav_type'),
          
          // === CONFIGURACIONES DE TABS ===
          // Buscar todas las claves relacionadas con temas de tabs
          ...this.getTabThemeConfig(),
          
          // Auditoría
          audit_auto_recording: this.safeGetItem('audit_auto_recording'),
          audit_recording_quality: this.safeGetItem('audit_recording_quality'),
          audit_encrypt_recordings: this.safeGetItem('audit_encrypt_recordings'),
          
          // Idioma
          nodeterm_language: this.safeGetItem('nodeterm_language'),
          
          // Home Tab Icon
          home_tab_icon: this.safeGetItem('home_tab_icon'),
          
          // Status Bar
          statusBarIconTheme: this.safeGetItem('statusBarIconTheme'),
          statusBarPollingInterval: this.safeGetItem('statusBarPollingInterval'),
          
          // Status Bar extra config
          basicapp_statusbar_theme: this.safeGetItem('basicapp_statusbar_theme'),
          basicapp_terminal_theme: this.safeGetItem('basicapp_terminal_theme'),
          basicapp_statusbar_icon_theme: this.safeGetItem('basicapp_statusbar_icon_theme'),
          basicapp_statusbar_layout: this.safeGetItem('basicapp_statusbar_layout'),
          basicapp_statusbar_height: this.safeGetItem('basicapp_statusbar_height'),
          basicapp_local_powershell_theme: this.safeGetItem('basicapp_local_powershell_theme'),
          basicapp_local_linux_terminal_theme: this.safeGetItem('basicapp_local_linux_terminal_theme'),
          
          // Extra styles/UI settings
          uiFontColor: this.safeGetItem('uiFontColor'),
          sidebarFontColor: this.safeGetItem('sidebarFontColor'),
          sidebarFontColorSource: this.safeGetItem('sidebarFontColorSource'),
          nodeterm_interactive_icon: this.safeGetItem('nodeterm_interactive_icon'),
          nodeterm_tab_theme: this.safeGetItem('nodeterm_tab_theme'),
          nodeterm_tab_layout: this.safeGetItem('nodeterm_tab_layout'),
          
          // Sync & History
          nodeterm_sync_config: this.safeGetItem('nodeterm_sync_config'),
          nodeterm_connection_history: this.redactConnectionList(this.safeGetItem('nodeterm_connection_history'))
        };

        const { TOOL_BACKUP_KEYS } = require('../shared/sync-keys');
        const isBlankTool = (value) => {
          const text = typeof value === 'string' ? value.trim() : JSON.stringify(value);
          return text === '' || text === '[]' || text === '{}' || text === 'null';
        };
        TOOL_BACKUP_KEYS.forEach((key) => {
          const value = this.safeGetItem(key);
          if (value !== null && !isBlankTool(value)) configData[key] = value;
        });
        
        console.log('[ExportImportService] Exportando configuraciones:', {
          totalKeys: Object.keys(configData).length,
          themes: {
            ui_theme: configData.ui_theme,
            iconTheme: configData.iconTheme,
            iconThemeSidebar: configData.iconThemeSidebar,
            iconThemeColorMode: configData.iconThemeColorMode,
            iconThemeColor: configData.iconThemeColor,
            iconThemeSidebarColorMode: configData.iconThemeSidebarColorMode,
            iconThemeSidebarColor: configData.iconThemeSidebarColor,
            sessionActionIconColorMode: configData.sessionActionIconColorMode,
            sessionActionIconColor: configData.sessionActionIconColor,
            localLinuxTerminalTheme: configData.localLinuxTerminalTheme,
            localPowerShellTheme: configData.localPowerShellTheme
          },
          fonts: {
            sidebarFont: configData.sidebarFont,
            homeTabFont: configData.homeTabFont,
            explorerFont: configData.explorerFont
          }
        });
        
        exportData.data.config = configData;

        const forensicsBundle = await this.exportForensicsBundle();
        if (forensicsBundle) {
          exportData.data.forensics = forensicsBundle;
          exportData.categories.forensics = forensicsBundle.cases.length;
        }
      }

      // === 5. NOTAS / DOCUMENTOS ===
      if (documents && packPrimaryLikeBlocks) {
        const docKey = documentVaultStorageKey(vaultId);
        const encryptedDocuments = this.safeGetItem(docKey);
        exportData.data.documents = {
          encrypted: encryptedDocuments,
          // Si hay vault cifrado de notas, no exportar nodos en claro
          nodes: encryptedDocuments
            ? null
            : isExtraVault
              ? null
              : this.safeGetItem('documentManagerNodes'),
          expandedKeys: isExtraVault ? null : this.safeGetItem('documents_expanded_keys'),
          vaultId,
          storageKey: docKey
        };
      }

      // === 5b. VAULTS EXTRAS (multi-select o "all") ===
      // En export de un único extra, los blobs ya van en data.connections/passwords/documents.
      if (selectedExtraIds.length > 0 && !isExtraVault) {
        exportData.data.extraVaults = packAllExtraVaultEntries(
          selectedExtraMetas,
          (key) => this.safeGetItem(key),
          { connections, passwords, documents }
        );
        exportData.categories.extraVaults = exportData.data.extraVaults.length;
      }

      // === 6. GRABACIONES (solo metadata) ===
      if (recordings && !skipGlobalCategories) {
        const recordingKeys = this.getKeysWithPrefix('recording_');
        const recordingMetadata = {};
        recordingKeys.forEach(key => {
          if (key.includes('_metadata')) {
            recordingMetadata[key] = this.safeGetItem(key);
          }
        });
        exportData.data.recordings = recordingMetadata;
      }

      // === 7. ENCRIPTAR SI SE SOLICITA ===
      if (encryptPassword) {
        const encryptedData = await this.encryptData(exportData.data, encryptPassword);
        exportData.data = encryptedData;
        exportData.encrypted = true;
      }

      // === 8. METADATA FINAL ===
      exportData.dataSize = JSON.stringify(exportData.data).length;
      exportData.checksum = await this.generateChecksum(exportData.data);

      return exportData;

    } catch (error) {
      console.error('[ExportImportService] Error al exportar datos:', error);
      throw new Error(`Error al exportar: ${error.message}`);
    }
  }

  /**
   * Obtiene un item de localStorage de forma segura
   */
  safeGetItem(key) {
    try {
      const value = localStorage.getItem(key);
      if (!value) return null;
      
      // Intentar parsear como JSON
      try {
        return JSON.parse(value);
      } catch {
        // Si no es JSON válido, devolver como string
        return value;
      }
    } catch (error) {
      console.warn(`[ExportImportService] Error al obtener ${key}:`, error);
      return null;
    }
  }

  /**
   * Obtiene backups de conversaciones
   */
  getBackups() {
    const backupKeys = this.getKeysWithPrefix('ai_conversations_backup_');
    const backups = {};
    backupKeys.forEach(key => {
      backups[key] = this.safeGetItem(key);
    });
    return backups;
  }

  /**
   * Encripta datos con una contraseña usando AES-256-GCM y PBKDF2-HMAC-SHA-512 post-cuántico
   */
  async encryptData(data, password) {
    try {
      const encoder = new TextEncoder();
      const dataString = JSON.stringify(data);
      const iterations = 210000;
      
      // Generar salt aleatorio de 256 bits (32 bytes) resistente a ataques post-cuánticos (Grover)
      const salt = crypto.getRandomValues(new Uint8Array(32));
      
      // Derivar clave usando PBKDF2-HMAC-SHA-512
      const keyMaterial = await crypto.subtle.importKey(
        'raw',
        encoder.encode(password),
        'PBKDF2',
        false,
        ['deriveBits', 'deriveKey']
      );
      
      const key = await crypto.subtle.deriveKey(
        {
          name: 'PBKDF2',
          salt: salt,
          iterations: iterations,
          hash: 'SHA-512'
        },
        keyMaterial,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt']
      );
      
      // Generar IV aleatorio (96 bits estándar para AES-GCM)
      const iv = crypto.getRandomValues(new Uint8Array(12));
      
      // Encriptar
      const encryptedBuffer = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: iv },
        key,
        encoder.encode(dataString)
      );
      
      const encryptedArray = new Uint8Array(encryptedBuffer);
      
      return {
        encrypted: true,
        kdf: 'pbkdf2-sha512',
        iterations: iterations,
        salt: Array.from(salt),
        iv: Array.from(iv),
        data: Array.from(encryptedArray)
      };
    } catch (error) {
      console.error('[ExportImportService] Error al encriptar:', error);
      throw new Error('Error al encriptar los datos');
    }
  }

  /**
   * Desencripta datos con una contraseña (soporta PBKDF2-SHA-512 post-cuántico y SHA-256 legacy)
   */
  async decryptData(encryptedObj, password) {
    try {
      const encoder = new TextEncoder();
      const decoder = new TextDecoder();
      
      // Restaurar arrays desde el formato serializado
      const salt = new Uint8Array(encryptedObj.salt);
      const iv = new Uint8Array(encryptedObj.iv);
      const data = new Uint8Array(encryptedObj.data);
      
      const isSha512 = encryptedObj.kdf === 'pbkdf2-sha512';
      const hash = isSha512 ? 'SHA-512' : 'SHA-256';
      const defaultIterations = isSha512 ? 210000 : 100000;
      const iterations =
        typeof encryptedObj.iterations === 'number' && encryptedObj.iterations > 0
          ? encryptedObj.iterations
          : defaultIterations;

      // Derivar clave
      const keyMaterial = await crypto.subtle.importKey(
        'raw',
        encoder.encode(password),
        'PBKDF2',
        false,
        ['deriveBits', 'deriveKey']
      );
      
      const key = await crypto.subtle.deriveKey(
        {
          name: 'PBKDF2',
          salt: salt,
          iterations: iterations,
          hash: hash
        },
        keyMaterial,
        { name: 'AES-GCM', length: 256 },
        false,
        ['decrypt']
      );
      
      // Desencriptar
      const decryptedBuffer = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: iv },
        key,
        data
      );
      
      const decryptedString = decoder.decode(decryptedBuffer);
      return JSON.parse(decryptedString);
    } catch (error) {
      console.error('[ExportImportService] Error al desencriptar:', error);
      throw new Error('Contraseña incorrecta o datos corruptos');
    }
  }

  /**
   * Genera checksum de los datos para validación de integridad (SHA-512 por defecto, soporta SHA-256 legacy)
   */
  async generateChecksum(data, algorithm = 'SHA-512') {
    try {
      const dataString = JSON.stringify(data);
      const encoder = new TextEncoder();
      const dataBuffer = encoder.encode(dataString);
      const hashBuffer = await crypto.subtle.digest(algorithm, dataBuffer);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    } catch (error) {
      console.warn('[ExportImportService] Error al generar checksum:', error);
      return null;
    }
  }

  /**
   * Valida la integridad de un archivo de exportación
   */
  async validateExportFile(exportData) {
    try {
      // Validar estructura básica
      if (!exportData.version || !exportData.data || !exportData.exportedAt) {
        return { valid: false, error: 'Estructura de archivo inválida' };
      }

      // Validar versión (1.0 single-vault, 1.1 all-vaults)
      const { isSupportedBackupVersion } = require('../shared/extra-vaults-backup');
      if (!isSupportedBackupVersion(exportData.version)) {
        return { 
          valid: false, 
          error: `Versión no compatible. Soportadas: ${(this.supportedVersions || ['1.0']).join(', ')}, Recibida: ${exportData.version}` 
        };
      }

      // Validar checksum si existe (SHA-512 de 128 chars hex o SHA-256 legacy de 64 chars hex)
      if (exportData.checksum) {
        const algo = exportData.checksum.length === 128 ? 'SHA-512' : 'SHA-256';
        const calculatedChecksum = await this.generateChecksum(exportData.data, algo);
        if (calculatedChecksum !== exportData.checksum) {
          return { valid: false, error: 'Checksum inválido - Archivo corrupto' };
        }
      }

      return { valid: true };
    } catch (error) {
      return { valid: false, error: error.message };
    }
  }

  /**
   * Importa datos desde un archivo
   * @param {Object} exportData - Datos del archivo de exportación
   * @param {Object} options - Opciones de importación
   * @param {boolean} options.merge - Fusionar con datos existentes
   * @param {boolean} options.replace - Reemplazar datos existentes
   * @param {Array} options.categories - Categorías a importar
   * @param {string} options.decryptPassword - Contraseña para desencriptar
   */
  async importAllData(exportData, options = {}) {
    const {
      merge = false,
      replace = false,
      categories = ['connections', 'passwords', 'conversations', 'config', 'documents'],
      decryptPassword = null,
      importConnectionsAsNewVault = false,
      newVaultName = null
    } = options;

    try {
      // 1. Validar archivo
      const validation = await this.validateExportFile(exportData);
      if (!validation.valid) {
        throw new Error(validation.error);
      }

      let dataToImport = exportData.data;

      // 2. Desencriptar si es necesario
      if (exportData.encrypted) {
        if (!decryptPassword) {
          throw new Error('Se requiere contraseña para desencriptar el archivo');
        }
        dataToImport = await this.decryptData(exportData.data, decryptPassword);
      }

      // 3. Crear backup antes de importar
      const backupKey = `nodeterm_backup_${Date.now()}`;
      await this.createBackup(backupKey);

      const importStats = {
        connections: 0,
        passwords: 0,
        conversations: 0,
        config: 0,
        recordings: 0,
        documents: 0,
        extraVaults: 0,
        newVault: null
      };

      const isAllVaultsBackup =
        exportData.vault?.scope === 'all-vaults' ||
        exportData.vault?.scope === 'selected-vaults' ||
        Array.isArray(dataToImport.extraVaults);

      // 4. Importar por categorías
      if (categories.includes('connections') && dataToImport.connections) {
        if (importConnectionsAsNewVault && !isAllVaultsBackup) {
          const vaultMeta = exportData.vault || {};
          importStats.newVault = await this.importConnectionsAsNewVault(dataToImport.connections, {
            name:
              newVaultName ||
              dataToImport.connections.vaultName ||
              vaultMeta.name ||
              'Vault importado'
          });
          importStats.connections = this.countImportedConnections(dataToImport.connections);
        } else {
          await this.importConnections(dataToImport.connections, { merge, replace });
          importStats.connections = this.countImportedConnections(dataToImport.connections);
        }
      }

      if (categories.includes('passwords') && dataToImport.passwords) {
        await this.importPasswords(dataToImport.passwords, { merge, replace });
        importStats.passwords = this.countImportedPasswords(dataToImport.passwords);
      }

      if (categories.includes('conversations') && dataToImport.conversations) {
        await this.importConversations(dataToImport.conversations, { merge, replace });
        importStats.conversations = Object.keys(dataToImport.conversations.conversations || {}).length;
      }

      if (categories.includes('config') && dataToImport.config) {
        await this.importConfig(dataToImport.config, { merge, replace });
        importStats.config = Object.keys(dataToImport.config).filter(k => dataToImport.config[k] !== null).length;
        if (dataToImport.forensics) {
          importStats.forensics = await this.importForensicsBundle(dataToImport.forensics);
        }
      }

      if (categories.includes('recordings') && dataToImport.recordings) {
        await this.importRecordings(dataToImport.recordings, { merge, replace });
        importStats.recordings = Object.keys(dataToImport.recordings || {}).length;
      }

      if (categories.includes('documents') && dataToImport.documents) {
        await this.importDocuments(dataToImport.documents, { merge, replace });
        importStats.documents = this.countImportedDocuments(dataToImport.documents);
      }

      if (
        isAllVaultsBackup &&
        Array.isArray(dataToImport.extraVaults) &&
        dataToImport.extraVaults.length > 0 &&
        (categories.includes('connections') ||
          categories.includes('passwords') ||
          categories.includes('documents'))
      ) {
        importStats.extraVaults = await this.importExtraVaults(dataToImport.extraVaults, {
          merge,
          replace,
          categories
        });
      }

      return {
        success: true,
        stats: importStats,
        backupKey: backupKey,
        message: 'Datos importados correctamente'
      };

    } catch (error) {
      console.error('[ExportImportService] Error al importar:', error);
      throw error;
    }
  }

  /**
   * Crea un backup selectivo del localStorage (solo claves relevantes para evitar QuotaExceededError)
   */
  async createBackup(backupKey) {
    // Solo hacer backup de las claves relevantes de NodeTerm, no todo el localStorage
    const relevantKeys = [
      'basicapp2_tree_data',
      'connections_encrypted',
      'passwords_encrypted',
      'passwordManagerNodes',
      'IMPORT_SOURCES',
      'nodeterm_favorite_connections',
      'nodeterm_favorite_groups',
      'nodeterm_favorite_group_assignments',
      'nodeterm_favorite_member_order',
      'nodeterm_filter_config',
      'nodeterm_group_assignments',
      'passwords_expanded_keys',
      'passwords_all_expanded',
      'passwords_count',
      'ai_clients_enabled',
      'selectedMcpServers',
      'nodeterm_default_local_terminal',
      'scrollbackLines',
      'ai_conversations_index',
      // Añadir todas las claves de conversaciones
      ...this.getKeysWithPrefix('conversation_'),
      // Añadir todas las claves de configuraciones relevantes
      'ui_theme',
      'iconTheme',
      'iconThemeSidebar',
      'actionBarIconTheme',
      'sessionActionIconTheme',
      'iconThemeColorMode',
      'iconThemeColor',
      'iconThemeSidebarColorMode',
      'iconThemeSidebarColor',
      'sessionActionIconColorMode',
      'sessionActionIconColor',
      TREE_THEME_STORAGE_KEY,
      'sidebarSectionAppearance',
      'localLinuxTerminalTheme',
      'localPowerShellTheme',
      'localDockerTerminalTheme',
      'uiFont',
      'uiFontSize',
      'sidebarFont',
      'sidebarFontSize',
      'uiFontColor',
      'sidebarFontColor',
      'sidebarFontColorSource',
      'homeTabFont',
      'homeTabFontSize',
      'explorerFont',
      'explorerFontSize',
      'explorerColorTheme',
      'basicapp_local_terminal_font_family',
      'basicapp_local_terminal_font_size',
      'nodeterm_linux_font_size',
      'nodeterm_docker_font_family',
      'nodeterm_docker_font_size',
      'custom_titlebar_color',
      'titlebar_color_mode',
      'use_primary_colors_titlebar',
      'nodeterm_ui_anim_speed',
      'nodeterm_ui_reduced_motion',
      'nodeterm_themes_per_row',
      'connectionDetailsPanelHeight',
      'lock_home_button',
      'localTelemetryEnabled',
      'nodeterm_fav_type',
      'audit_auto_recording',
      'audit_recording_quality',
      'audit_encrypt_recordings',
      'nodeterm_language',
      'home_tab_icon',
      'statusBarIconTheme',
      'statusBarPollingInterval',
      'documents_encrypted',
      'documentManagerNodes',
      'documents_expanded_keys',
      
      // Nuevas claves de configuración
      'basicapp_statusbar_theme',
      'basicapp_terminal_theme',
      'basicapp_statusbar_icon_theme',
      'basicapp_statusbar_layout',
      'basicapp_statusbar_height',
      'basicapp_local_powershell_theme',
      'basicapp_local_linux_terminal_theme',
      'nodeterm_interactive_icon',
      'nodeterm_tab_theme',
      'nodeterm_tab_layout',
      'nodeterm_sync_config',
      'nodeterm_connection_history',
      
      // Añadir dinámicamente claves relacionadas con temas de pestañas
      ...Object.keys(this.getTabThemeConfig())
    ];
    
    const backup = {};
    let totalSize = 0;
    const maxSize = 4 * 1024 * 1024; // 4MB máximo para evitar QuotaExceededError
    
    for (const key of relevantKeys) {
      try {
        const value = localStorage.getItem(key);
        if (value) {
          const size = value.length;
          if (totalSize + size > maxSize) {
            console.warn(`[ExportImportService] Backup excedería límite, omitiendo clave: ${key}`);
            break;
          }
          backup[key] = value;
          totalSize += size;
        }
      } catch (error) {
        console.warn(`[ExportImportService] Error al obtener ${key} para backup:`, error);
      }
    }
    
    try {
      const backupString = JSON.stringify(backup);
      if (backupString.length > maxSize) {
        console.warn('[ExportImportService] Backup demasiado grande, creando backup mínimo');
        // Backup mínimo solo con las claves más críticas
        const minimalBackup = {
          'basicapp2_tree_data': backup['basicapp2_tree_data'],
          'connections_encrypted': backup['connections_encrypted'],
          'passwords_encrypted': backup['passwords_encrypted'],
          'passwordManagerNodes': backup['passwordManagerNodes'],
          'documents_encrypted': backup['documents_encrypted'],
          'documentManagerNodes': backup['documentManagerNodes'],
          'documents_expanded_keys': backup['documents_expanded_keys'],
          'nodeterm_favorite_connections': backup['nodeterm_favorite_connections'],
          'nodeterm_favorite_groups': backup['nodeterm_favorite_groups'],
          'nodeterm_favorite_group_assignments': backup['nodeterm_favorite_group_assignments'],
          'nodeterm_favorite_member_order': backup['nodeterm_favorite_member_order'],
          'nodeterm_filter_config': backup['nodeterm_filter_config'],
          'passwords_expanded_keys': backup['passwords_expanded_keys'],
          'passwords_all_expanded': backup['passwords_all_expanded'],
          'passwords_count': backup['passwords_count']
        };
        localStorage.setItem(backupKey, JSON.stringify(minimalBackup));
      } else {
        localStorage.setItem(backupKey, JSON.stringify(backup));
      }
      console.log(`[ExportImportService] Backup creado: ${backupKey} (${(totalSize / 1024).toFixed(1)} KB)`);
    } catch (error) {
      if (error.name === 'QuotaExceededError') {
        console.error('[ExportImportService] Error: localStorage lleno, no se puede crear backup');
        throw new Error('El almacenamiento local está lleno. Por favor, limpia algunos datos antes de importar.');
      }
      throw error;
    }
  }

  /**
   * Restaura desde un backup
   */
  async restoreFromBackup(backupKey) {
    try {
      const backupData = localStorage.getItem(backupKey);
      if (!backupData) {
        throw new Error('Backup no encontrado');
      }
      
      const backup = JSON.parse(backupData);
      Object.keys(backup).forEach(key => {
        localStorage.setItem(key, backup[key]);
      });
      
      return { success: true, message: 'Backup restaurado correctamente' };
    } catch (error) {
      throw new Error(`Error al restaurar backup: ${error.message}`);
    }
  }

  /**
   * Escribe un blob cifrado de vault (principal o extra) vía setVaultEncryptedItem.
   */
  writeEncryptedVaultBlob(storageKey, encrypted) {
    const { setVaultEncryptedItem } = require('../shared/vault-write');
    const { normalizeEncryptedBlob } = require('../shared/extra-vaults-backup');
    const enc = normalizeEncryptedBlob(encrypted);
    if (enc == null) return { ok: false, reason: 'empty' };
    return setVaultEncryptedItem(storageKey, enc);
  }

  /**
   * Restaura vaults extras desde data.extraVaults (backup v1.1).
   * @returns {number} cantidad de vaults restaurados
   */
  async importExtraVaults(extraVaults, options = {}) {
    const {
      connectionVaultStorageKey,
      passwordVaultStorageKey,
      documentVaultStorageKey
    } = require('../shared/vault-connection-trees');
    const categories = options.categories || [
      'connections',
      'passwords',
      'documents'
    ];
    const list = Array.isArray(extraVaults) ? extraVaults : [];
    let restored = 0;

    for (const entry of list) {
      if (!entry?.id) continue;
      const vaultId = String(entry.id);
      const name = String(entry.name || vaultId);

      if (!window.electron?.vaults?.create) {
        throw new Error('API de vaults no disponible para importar vaults extras');
      }

      try {
        const created = await window.electron.vaults.create({ id: vaultId, name });
        if (!created?.success && !/ya existe/i.test(String(created?.error || ''))) {
          // Si falla por otro motivo, intentar listar — puede existir
          const listed = await window.electron.vaults.list?.();
          const exists = (listed?.vaults || []).some((v) => v.id === vaultId);
          if (!exists) {
            throw new Error(created?.error || `No se pudo crear vault ${vaultId}`);
          }
        }
      } catch (e) {
        if (!/ya existe/i.test(String(e?.message || e))) {
          const listed = await window.electron.vaults.list?.().catch(() => null);
          const exists = (listed?.vaults || []).some((v) => v.id === vaultId);
          if (!exists) throw e;
        }
      }

      if (categories.includes('connections') && entry.connections?.encrypted != null) {
        const key =
          entry.connections.storageKey || connectionVaultStorageKey(vaultId);
        const wrote = this.writeEncryptedVaultBlob(key, entry.connections.encrypted);
        if (!wrote.ok) {
          throw new Error(`No se pudo guardar conexiones de ${vaultId}: ${wrote.reason}`);
        }
      }
      if (categories.includes('passwords') && entry.passwords?.encrypted != null) {
        const key = entry.passwords.storageKey || passwordVaultStorageKey(vaultId);
        const wrote = this.writeEncryptedVaultBlob(key, entry.passwords.encrypted);
        if (!wrote.ok) {
          throw new Error(`No se pudo guardar passwords de ${vaultId}: ${wrote.reason}`);
        }
      }
      if (categories.includes('documents') && entry.documents?.encrypted != null) {
        const key = entry.documents.storageKey || documentVaultStorageKey(vaultId);
        const wrote = this.writeEncryptedVaultBlob(key, entry.documents.encrypted);
        if (!wrote.ok) {
          throw new Error(`No se pudo guardar documentos de ${vaultId}: ${wrote.reason}`);
        }
      }
      restored += 1;
    }

    try {
      window.dispatchEvent(new CustomEvent('extra-vaults-reload'));
    } catch (_) {
      /* noop */
    }

    return restored;
  }

  /**
   * Importa conexiones cifradas como un vault extra nuevo.
   * El blob permanece cifrado: hay que desbloquearlo con la misma clave maestra del vault origen.
   */
  async importConnectionsAsNewVault(connectionsData, options = {}) {
    const { connectionVaultStorageKey } = require('../shared/vault-connection-trees');
    const { setVaultEncryptedItem } = require('../shared/vault-write');

    if (!window.electron?.vaults?.create) {
      throw new Error('API de vaults no disponible');
    }
    const name = String(options.name || 'Vault importado').trim() || 'Vault importado';
    const created = await window.electron.vaults.create({ name });
    if (!created?.success || !created.vault) {
      throw new Error(created?.error || 'No se pudo crear el vault');
    }

    const storageKey = connectionVaultStorageKey(created.vault.id);
    let enc = connectionsData?.encrypted;
    if (enc == null) {
      throw new Error('El archivo no incluye conexiones cifradas para crear un vault');
    }
    if (typeof enc !== 'string') {
      enc = JSON.stringify(enc);
    }
    const wrote = setVaultEncryptedItem(storageKey, enc);
    if (!wrote.ok) {
      try {
        await window.electron.vaults.delete({ vaultId: created.vault.id });
      } catch (_) {
        /* noop */
      }
      throw new Error(`No se pudo guardar el vault importado: ${wrote.reason}`);
    }
    try {
      // Persistencia a disco vía sync si está disponible
      const syncMod = await import('./LocalStorageSyncService');
      const sync = syncMod.default || syncMod;
      sync.updateCache?.(storageKey, enc);
      sync.debouncedSync?.({ [storageKey]: enc });
    } catch (_) {
      /* noop */
    }

    try {
      window.dispatchEvent(new CustomEvent('extra-vaults-reload'));
    } catch (_) {
      /* noop */
    }

    return created.vault;
  }

  /**
   * Importa conexiones
   */
  async importConnections(connectionsData, options) {
    if (options.replace) {
      // Reemplazar: eliminar datos existentes
      localStorage.removeItem('basicapp2_tree_data');
      localStorage.removeItem('connections_encrypted');
      localStorage.removeItem('IMPORT_SOURCES');
      localStorage.removeItem('nodeterm_favorite_connections');
      localStorage.removeItem('nodeterm_favorite_groups');
      localStorage.removeItem('nodeterm_favorite_group_assignments');
      localStorage.removeItem('nodeterm_favorite_member_order');
      localStorage.removeItem('nodeterm_filter_config');
      localStorage.removeItem('nodeterm_group_assignments');
    }

    // Importar (fusionar o reemplazar según options)
    if (connectionsData.tree) {
      if (options.merge && localStorage.getItem('basicapp2_tree_data')) {
        const existing = JSON.parse(localStorage.getItem('basicapp2_tree_data'));
        const merged = this.mergeTreeData(existing, connectionsData.tree);
        localStorage.setItem('basicapp2_tree_data', JSON.stringify(merged));
      } else {
        localStorage.setItem('basicapp2_tree_data', JSON.stringify(connectionsData.tree));
      }
    }

    if (connectionsData.encrypted) {
      localStorage.setItem('connections_encrypted', JSON.stringify(connectionsData.encrypted));
    }

    if (connectionsData.importSources) {
      localStorage.setItem('IMPORT_SOURCES', JSON.stringify(connectionsData.importSources));
    }

    if (connectionsData.favorites) {
      localStorage.setItem('nodeterm_favorite_connections', JSON.stringify(connectionsData.favorites));
    }

    if (connectionsData.favoriteGroups) {
      localStorage.setItem('nodeterm_favorite_groups', JSON.stringify(connectionsData.favoriteGroups));
    }

    if (connectionsData.favoriteGroupAssignments) {
      localStorage.setItem('nodeterm_favorite_group_assignments', JSON.stringify(connectionsData.favoriteGroupAssignments));
    }

    if (connectionsData.favoriteMemberOrder) {
      localStorage.setItem('nodeterm_favorite_member_order', JSON.stringify(connectionsData.favoriteMemberOrder));
    }

    if (connectionsData.filterConfig) {
      localStorage.setItem('nodeterm_filter_config', JSON.stringify(connectionsData.filterConfig));
    }

    if (connectionsData.groupAssignments) {
      localStorage.setItem('nodeterm_group_assignments', JSON.stringify(connectionsData.groupAssignments));
    }
  }

  /**
   * Importa contraseñas
   */
  async importPasswords(passwordsData, options) {
    const {
      passwordVaultStorageKey,
      DEFAULT_VAULT_ID
    } = require('../shared/vault-connection-trees');
    const vaultId =
      passwordsData?.vaultId && passwordsData.vaultId !== DEFAULT_VAULT_ID
        ? String(passwordsData.vaultId)
        : DEFAULT_VAULT_ID;
    const storageKey =
      passwordsData?.storageKey || passwordVaultStorageKey(vaultId);

    if (options.replace) {
      localStorage.removeItem(storageKey);
      if (vaultId === DEFAULT_VAULT_ID) {
        localStorage.removeItem('passwordManagerNodes');
      }
    }

    if (passwordsData.encrypted) {
      localStorage.setItem(storageKey, JSON.stringify(passwordsData.encrypted));
    }

    if (passwordsData.nodes && vaultId === DEFAULT_VAULT_ID) {
      localStorage.setItem('passwordManagerNodes', JSON.stringify(passwordsData.nodes));
    }

    if (passwordsData.expandedKeys && vaultId === DEFAULT_VAULT_ID) {
      localStorage.setItem('passwords_expanded_keys', JSON.stringify(passwordsData.expandedKeys));
    }

    if (passwordsData.allExpanded !== null && vaultId === DEFAULT_VAULT_ID) {
      localStorage.setItem('passwords_all_expanded', JSON.stringify(passwordsData.allExpanded));
    }

    if (passwordsData.count && vaultId === DEFAULT_VAULT_ID) {
      localStorage.setItem('passwords_count', passwordsData.count);
    }
  }

  /**
   * Importa conversaciones de IA
   */
  async importConversations(conversationsData, options) {
    if (options.replace) {
      // Eliminar todas las conversaciones existentes
      const keys = this.getKeysWithPrefix('conversation_');
      keys.forEach(key => localStorage.removeItem(key));
      localStorage.removeItem('ai_conversations_index');
    }

    // Importar conversaciones
    if (conversationsData.conversations) {
      Object.keys(conversationsData.conversations).forEach(key => {
        const value = conversationsData.conversations[key];
        if (value !== null) {
          localStorage.setItem(key, JSON.stringify(value));
        }
      });
    }

    if (conversationsData.index) {
      localStorage.setItem('ai_conversations_index', JSON.stringify(conversationsData.index));
    }

    // Importar backups si existen
    if (conversationsData.backups) {
      Object.keys(conversationsData.backups).forEach(key => {
        const value = conversationsData.backups[key];
        if (value !== null) {
          localStorage.setItem(key, JSON.stringify(value));
        }
      });
    }
  }

  /**
   * Importa configuraciones
   */
  async importConfig(configData, options) {
    configData = normalizeTreeSettings(configData);
    const { TOOL_BACKUP_KEYS } = require('../shared/sync-keys');
    const toolKeys = new Set(TOOL_BACKUP_KEYS);
    const isBlank = (value) => {
      const text = String(value ?? '').trim();
      return text === '' || text === '[]' || text === '{}' || text === 'null';
    };
    let toolsTouched = false;
    Object.keys(configData).forEach(key => {
      const value = configData[key];
      if (value !== null && value !== undefined) {
        const serialized = typeof value === 'object' ? JSON.stringify(value) : String(value);
        if (toolKeys.has(key)) {
          const local = localStorage.getItem(key);
          if (isBlank(serialized) && !isBlank(local)) return;
          localStorage.setItem(key, serialized);
          toolsTouched = true;
          return;
        }
        localStorage.setItem(key, serialized);
      }
    });
    if (toolsTouched && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tools-storage-updated'));
    }
  }

  async exportForensicsBundle() {
    try {
      const ipc = typeof window !== 'undefined' ? window.electron?.ipcRenderer : null;
      if (!ipc?.invoke) return null;
      const res = await ipc.invoke('forensics:export-bundle');
      if (!res?.success || !Array.isArray(res.bundle?.cases) || res.bundle.cases.length === 0) {
        return null;
      }
      return res.bundle;
    } catch (error) {
      console.warn('[ExportImportService] No se pudieron exportar los casos forenses:', error.message);
      return null;
    }
  }

  async importForensicsBundle(bundle) {
    try {
      const ipc = typeof window !== 'undefined' ? window.electron?.ipcRenderer : null;
      if (!ipc?.invoke || !bundle) return 0;
      const res = await ipc.invoke('forensics:import-bundle', { bundle });
      if (res?.success && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('forensics-cases-updated'));
      }
      return res?.imported || 0;
    } catch (error) {
      console.warn('[ExportImportService] No se pudieron importar los casos forenses:', error.message);
      return 0;
    }
  }

  /**
   * Importa grabaciones (metadata)
   */
  async importRecordings(recordingsData, options) {
    Object.keys(recordingsData).forEach(key => {
      const value = recordingsData[key];
      if (value !== null) {
        localStorage.setItem(key, JSON.stringify(value));
      }
    });
  }

  /**
   * Importa notas/documentos (árbol en localStorage).
   * Fusión de árbol en claro con mergeTreeData; con blob cifrado no se puede fusionar por nodo sin master key — sustituye el blob importado.
   */
  async importDocuments(documentsData, options) {
    if (!documentsData || typeof documentsData !== 'object') return;

    const {
      documentVaultStorageKey,
      DEFAULT_VAULT_ID
    } = require('../shared/vault-connection-trees');
    const vaultId =
      documentsData?.vaultId && documentsData.vaultId !== DEFAULT_VAULT_ID
        ? String(documentsData.vaultId)
        : DEFAULT_VAULT_ID;
    const storageKey =
      documentsData?.storageKey || documentVaultStorageKey(vaultId);

    if (options.replace) {
      localStorage.removeItem(storageKey);
      if (vaultId === DEFAULT_VAULT_ID) {
        localStorage.removeItem('documentManagerNodes');
        localStorage.removeItem('documents_expanded_keys');
      }
    }

    if (documentsData.encrypted) {
      localStorage.setItem(storageKey, JSON.stringify(documentsData.encrypted));
      if (vaultId === DEFAULT_VAULT_ID) {
        localStorage.removeItem('documentManagerNodes');
      }
    } else if (documentsData.nodes != null && vaultId === DEFAULT_VAULT_ID) {
      const nodesArray = Array.isArray(documentsData.nodes) ? documentsData.nodes : null;
      if (nodesArray) {
        if (options.merge && localStorage.getItem('documentManagerNodes')) {
          try {
            const existing = JSON.parse(localStorage.getItem('documentManagerNodes'));
            if (Array.isArray(existing)) {
              const merged = this.mergeTreeData(existing, nodesArray);
              localStorage.setItem('documentManagerNodes', JSON.stringify(merged));
            } else {
              localStorage.setItem('documentManagerNodes', JSON.stringify(nodesArray));
            }
          } catch {
            localStorage.setItem('documentManagerNodes', JSON.stringify(nodesArray));
          }
        } else {
          localStorage.setItem('documentManagerNodes', JSON.stringify(nodesArray));
        }
      }
      localStorage.removeItem('documents_encrypted');
    }

    if (documentsData.expandedKeys != null) {
      const incomingExpanded =
        typeof documentsData.expandedKeys === 'string'
          ? JSON.parse(documentsData.expandedKeys)
          : documentsData.expandedKeys;
      if (options.merge && localStorage.getItem('documents_expanded_keys')) {
        try {
          const existing = JSON.parse(localStorage.getItem('documents_expanded_keys'));
          const merged = { ...existing, ...incomingExpanded };
          localStorage.setItem('documents_expanded_keys', JSON.stringify(merged));
        } catch {
          localStorage.setItem('documents_expanded_keys', JSON.stringify(incomingExpanded));
        }
      } else {
        localStorage.setItem('documents_expanded_keys', JSON.stringify(incomingExpanded));
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('documents-storage-updated'));
    }
  }

  /**
   * Fusiona árboles de nodos (conexiones, documentos, etc.)
   */
  mergeTreeData(existing, imported) {
    // Implementación simple: concatenar y eliminar duplicados por key
    const merged = [...existing];
    
    imported.forEach(importedNode => {
      const existingIndex = merged.findIndex(n => n.key === importedNode.key);
      if (existingIndex === -1) {
        merged.push(importedNode);
      } else {
        // Si existe, fusionar hijos si es folder
        if (importedNode.children && merged[existingIndex].children) {
          merged[existingIndex].children = this.mergeTreeData(
            merged[existingIndex].children,
            importedNode.children
          );
        }
      }
    });
    
    return merged;
  }

  /**
   * Cuenta conexiones importadas
   */
  countImportedConnections(connectionsData) {
    if (!connectionsData || typeof connectionsData !== 'object') {
      return 0;
    }
    
    let count = 0;
    
    // Intentar contar desde tree (datos sin encriptar)
    if (connectionsData.tree && Array.isArray(connectionsData.tree)) {
      const countNodes = (nodes) => {
        if (!Array.isArray(nodes)) return;
        nodes.forEach(node => {
          if (node && node.data && (node.data.type === 'ssh' || node.data.type === 'rdp' || node.data.type === 'rdp-guacamole' || node.data.type === 'vnc' || node.data.type === 'sftp' || node.data.type === 'ftp' || node.data.type === 'scp')) {
            count++;
          }
          if (node.children && Array.isArray(node.children)) {
            countNodes(node.children);
          }
        });
      };
      countNodes(connectionsData.tree);
    }
    
    // Si no hay tree pero hay datos encriptados, indicar que hay datos pero no podemos contarlos
    if (count === 0 && connectionsData.encrypted) {
      // No podemos contar sin desencriptar, pero sabemos que hay datos
      return -1; // -1 indica "hay datos encriptados pero no podemos contar"
    }
    
    return count;
  }

  /**
   * Cuenta contraseñas importadas
   */
  countImportedPasswords(passwordsData) {
    if (!passwordsData || typeof passwordsData !== 'object') {
      return 0;
    }
    
    let count = 0;
    
    // Intentar contar desde nodes (datos sin encriptar)
    if (passwordsData.nodes && Array.isArray(passwordsData.nodes)) {
      const countNodes = (nodes) => {
        if (!Array.isArray(nodes)) return;
        nodes.forEach(node => {
          if (node && node.data && node.data.type === 'password') {
            count++;
          }
          if (node.children && Array.isArray(node.children)) {
            countNodes(node.children);
          }
        });
      };
      countNodes(passwordsData.nodes);
    }
    
    // Si no hay nodes pero hay datos encriptados, indicar que hay datos pero no podemos contarlos
    if (count === 0 && passwordsData.encrypted) {
      // No podemos contar sin desencriptar, pero sabemos que hay datos
      return -1; // -1 indica "hay datos encriptados pero no podemos contar"
    }
    
    return count;
  }

  /**
   * Cuenta notas (documentos hoja) en el árbol importado
   */
  countImportedDocuments(documentsData) {
    if (!documentsData || typeof documentsData !== 'object') {
      return 0;
    }

    let count = 0;

    if (documentsData.nodes && Array.isArray(documentsData.nodes)) {
      const countNodes = (nodes) => {
        if (!Array.isArray(nodes)) return;
        nodes.forEach((node) => {
          const isDoc =
            node &&
            (node.type === 'document' || node.data?.type === 'document');
          if (isDoc) count++;
          if (node.children && Array.isArray(node.children)) {
            countNodes(node.children);
          }
        });
      };
      countNodes(documentsData.nodes);
    }

    if (count === 0 && documentsData.encrypted) {
      return -1;
    }

    return count;
  }

  /**
   * Obtiene preview de los datos del archivo
   */
  async getExportPreview(exportData) {
    try {
      let dataToAnalyze = exportData.data;

      // Si está encriptado, no podemos hacer preview sin contraseña
      if (exportData.encrypted) {
        return {
          encrypted: true,
          version: exportData.version,
          exportedAt: exportData.exportedAt,
          appVersion: exportData.appVersion,
          dataSize: exportData.dataSize,
          categories: exportData.categories
        };
      }

      // Analizar datos
      const connectionsCount = this.countImportedConnections(dataToAnalyze.connections || {});
      const passwordsCount = this.countImportedPasswords(dataToAnalyze.passwords || {});
      const documentsCount = this.countImportedDocuments(dataToAnalyze.documents || {});
      
      console.log('[ExportImportService] Preview stats:', {
        connectionsCount,
        passwordsCount,
        hasConnectionsData: !!dataToAnalyze.connections,
        hasPasswordsData: !!dataToAnalyze.passwords,
        connectionsTree: dataToAnalyze.connections?.tree ? 'existe' : 'null',
        passwordsNodes: dataToAnalyze.passwords?.nodes ? 'existe' : 'null',
        passwordsEncrypted: !!dataToAnalyze.passwords?.encrypted,
        connectionsEncrypted: !!dataToAnalyze.connections?.encrypted
      });
      
      const preview = {
        encrypted: false,
        version: exportData.version,
        exportedAt: exportData.exportedAt,
        appVersion: exportData.appVersion,
        dataSize: exportData.dataSize,
        vaultScope: exportData.vault?.scope || 'primary',
        stats: {
          connections: connectionsCount >= 0 ? connectionsCount : 0, // Si es -1, mostrar 0 pero con nota
          passwords: passwordsCount >= 0 ? passwordsCount : 0,
          conversations: Object.keys(dataToAnalyze.conversations?.conversations || {}).length,
          configItems: Object.keys(dataToAnalyze.config || {}).filter(k => dataToAnalyze.config[k] !== null).length,
          recordings: Object.keys(dataToAnalyze.recordings || {}).length,
          documents: documentsCount >= 0 ? documentsCount : 0,
          documentsEncryptedUnknown: documentsCount === -1,
          extraVaults: Array.isArray(dataToAnalyze.extraVaults)
            ? dataToAnalyze.extraVaults.length
            : 0,
          // Flags para indicar si hay datos encriptados
          hasEncryptedConnections: connectionsCount === -1,
          hasEncryptedPasswords: passwordsCount === -1
        }
      };

      return preview;
    } catch (error) {
      console.error('[ExportImportService] Error al obtener preview:', error);
      throw error;
    }
  }
}

// Exportar como singleton
const exportImportService = new ExportImportService();
export default exportImportService;
