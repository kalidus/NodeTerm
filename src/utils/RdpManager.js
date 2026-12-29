const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const { RDP_SCREEN_PRESETS, normalizeRdpColorDepth } = require('./rdpScreenConfig');

function tRdp(key, fallback) {
  try {
    const { translateOr } = require('../i18n/translate.js');
    return translateOr(key, fallback);
  } catch (_) {
    return fallback;
  }
}

class RdpManager {
  constructor() {
    this.activeConnections = new Map();
    this.tempFiles = new Set();
    this.connectionCounter = 0;
  }

  /**
   * Conectar a servidor RDP
   */
  async connect(config, onConnect, onDisconnect, onError) {
    const connectionId = `rdp_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    
    try {
      console.log(`[RDP] Iniciando conexión ${connectionId} a ${config.server}:${config.port || 3389}`);
      
      // Validar configuración
      this.validateConfig(config);
      
      // Crear archivo .rdp temporal con configuración simple
      const rdpFilePath = await this.createRdpFile(config, connectionId);
      console.log(`[RDP] Archivo temporal creado: ${rdpFilePath}`);
      
      // Construir argumentos para mstsc.exe
      const args = this.buildMstscArgs(config, rdpFilePath);
      
      // Lanzar proceso
      const process = this.launchMstscProcess(args, connectionId);
      
      // Guardar conexión
      this.activeConnections.set(connectionId, {
        id: connectionId,
        config: config,
        process: process,
        rdpFilePath: rdpFilePath,
        status: 'connecting',
        startTime: Date.now(),
        server: config.server,
        port: config.port || 3389,
        username: config.username
      });
      
      console.log(`[RDP] Conexión ${connectionId} guardada en activeConnections. Total: ${this.activeConnections.size}`);
      
      // Configurar handlers
      this.setupProcessHandlers(process, connectionId, onConnect, onDisconnect, onError);
      
      return connectionId;
      
    } catch (error) {
      console.error(`[RDP] Error starting RDP connection ${connectionId}:`, error);
      throw error;
    }
  }

  /**
   * Desconectar conexión RDP
   */
  disconnect(connectionId) {
    const connection = this.activeConnections.get(connectionId);
    
    if (!connection) {
      console.log(`[RDP] No se encontró conexión ${connectionId} para desconectar`);
      return false;
    }
    
    try {
      console.log(`[RDP] Desconectando ${connectionId} (${connection.server}:${connection.port})`);
      
      // Terminar proceso si existe
      if (connection.process && !connection.process.killed) {
        connection.process.kill('SIGTERM');
        console.log(`[RDP] Proceso terminado para ${connectionId}`);
      }
      
      // Limpiar archivo temporal si existe
      if (connection.rdpFilePath) {
        this.cleanupTempFile(connection.rdpFilePath);
      }

      // Limpiar credenciales temporales de Windows Vault
      if (connection.config) {
        this.removeCredentialsFromWindowsVault(connection.config);
      }
      
      // Remover de conexiones activas
      this.activeConnections.delete(connectionId);
      console.log(`[RDP] Conexión ${connectionId} eliminada. Total restante: ${this.activeConnections.size}`);
      
      return true;
      
    } catch (error) {
      console.error(`[RDP] Error disconnecting ${connectionId}:`, error);
      return false;
    }
  }

  /**
   * Obtener lista de conexiones activas
   */
  getActiveConnections() {
    const connections = [];
    
    for (const [id, conn] of this.activeConnections) {
      connections.push({
        id,
        server: conn.config.server,
        username: conn.config.username,
        startTime: conn.startTime,
        status: conn.status
      });
    }
    
    return connections;
  }

  /**
   * Desconectar todas las conexiones
   */
  disconnectAll() {
    const results = [];
    
    for (const connectionId of this.activeConnections.keys()) {
      const result = this.disconnect(connectionId);
      results.push({ connectionId, result });
    }
    
    return results;
  }

  /**
   * Generar ID único para conexión
   */
  generateConnectionId() {
    this.connectionCounter++;
    return `rdp_${Date.now()}_${this.connectionCounter}`;
  }

  /**
   * Validar configuración de conexión
   */
  validateConfig(config) {
    if (!config.server || typeof config.server !== 'string') {
      throw new Error(tRdp('session.rdpManager.serverRequired', 'Servidor es requerido'));
    }
    
    if (!config.username || typeof config.username !== 'string') {
      throw new Error(tRdp('session.rdpManager.userRequired', 'Usuario es requerido'));
    }
    
    // Validaciones opcionales
    if (config.port && (isNaN(config.port) || config.port < 1 || config.port > 65535)) {
      throw new Error(tRdp('session.rdpManager.portRange', 'Puerto debe estar entre 1 y 65535'));
    }
  }

  /**
   * Guardar credencial en Windows Vault (cmdkey) de forma segura (sin invocar shell cmd.exe)
   */
  async saveCredentialsToWindowsVault(config) {
    if (process.platform !== 'win32' || !config.server || !config.password) return;
    try {
      const { execFile } = require('child_process');
      const util = require('util');
      const execFileAsync = util.promisify(execFile);
      const user = config.domain ? `${config.domain}\\${config.username}` : config.username;
      const host = config.port && config.port !== 3389 ? `${config.server}:${config.port}` : config.server;
      // ✅ SEGURIDAD: Usar execFile con array de argumentos previene inyección de comandos en cmd.exe
      await execFileAsync('cmdkey.exe', [
        `/generic:TERMSRV/${host}`,
        `/user:${user}`,
        `/pass:${config.password}`
      ], { windowsHide: true });
      console.log(`[RDP] Credenciales registradas de forma segura en Windows Vault para TERMSRV/${host}`);
    } catch (e) {
      console.warn('[RDP] Aviso: no se pudo registrar credencial en Windows Vault:', e.message);
    }
  }

  /**
   * Eliminar credencial de Windows Vault al cerrar la sesión RDP para evitar persistencia innecesaria
   */
  async removeCredentialsFromWindowsVault(config) {
    if (process.platform !== 'win32' || !config?.server) return;
    try {
      const { execFile } = require('child_process');
      const util = require('util');
      const execFileAsync = util.promisify(execFile);
      const host = config.port && config.port !== 3389 ? `${config.server}:${config.port}` : config.server;
      await execFileAsync('cmdkey.exe', [`/delete:TERMSRV/${host}`], { windowsHide: true });
      console.log(`[RDP] Credenciales eliminadas de Windows Vault para TERMSRV/${host}`);
    } catch (e) {
      // Ignorar si la credencial no existía o ya se había eliminado
    }
  }

  /**
   * Crear archivo .rdp temporal
   */
  async createRdpFile(config, connectionId) {
    const fs = require('fs');
    const path = require('path');
    const os = require('os');
    
    // Guardar credencial en almacén si es posible
    await this.saveCredentialsToWindowsVault(config);

    const tempDir = os.tmpdir();
    const fileName = `nodeterm_rdp_${connectionId}.rdp`;
    const filePath = path.join(tempDir, fileName);
    
    const content = this.generateRdpContent(config);
    
    fs.writeFileSync(filePath, content, 'utf8');
    
    // Guardar referencia para limpieza posterior
    this.tempFiles.add(filePath);
    
    return filePath;
  }

  /**
   * Generar contenido del archivo .rdp
   */
  generateRdpContent(config) {
    // Detectar si es un servidor que probablemente requiera certificados
    const isEnterpriseServer = (config.server && (
      config.server.includes('.sec.') || 
      config.server.includes('bastion') || 
      config.server.includes('corporate') ||
      config.server.includes('enterprise')
    ));

    const showWallpaper = config.enableWallpaper !== false && config.guacEnableWallpaper !== false;
    const isDriveRedirect = config.redirectFolders !== false && (config.enableDrive !== false || config.guacEnableDrive !== false || config.redirectFolders === true);
    const isClipboardRedirect = config.redirectClipboard !== false;
    const isAudioRedirect = config.redirectAudio !== false;
    const isPrinterRedirect = config.redirectPrinters === true;
    const isSmartSizing = config.smartSizing !== false && config.autoResize !== false;
    
    // Configuración base
    const lines = [
      `full address:s:${config.server}${config.port ? ':' + config.port : ''}`,
      `username:s:${config.username}`,
      'enablecredsspsupport:i:1',
      'authentication level:i:2',
      `administrative session:i:${config.admin === true ? 1 : 0}`,
      'negotiate security layer:i:1',
      'connect to console:i:0',
      `disable wallpaper:i:${showWallpaper ? 0 : 1}`,
      `disable full window drag:i:${config.guacEnableFullWindowDrag === true ? 0 : 1}`,
      `disable menu anims:i:${config.guacEnableMenuAnimations === true ? 0 : 1}`,
      `disable themes:i:${config.guacEnableTheming !== false ? 0 : 1}`,
      'disable cursor setting:i:0',
      'bitmapcachepersistenable:i:1',
      'compression:i:1',
      'keyboardhook:i:2',
      `audiomode:i:${isAudioRedirect ? 0 : 2}`,
      'audiocapturemode:i:0',
      'videoplaybackmode:i:1',
      'connection type:i:7',
      `redirectclipboard:i:${isClipboardRedirect ? 1 : 0}`,
      `redirectprinters:i:${isPrinterRedirect ? 1 : 0}`,
      `redirectdrives:i:${isDriveRedirect ? 1 : 0}`,
      `drivestoredirect:s:${isDriveRedirect ? '*' : ''}`,
      'redirectsmartcards:i:1',
      'redirectcomports:i:0',
      'redirectposdevices:i:0',
      'redirectdirectx:i:1',
      `session bpp:i:${normalizeRdpColorDepth(config.colorDepth, 32)}`,
      `allow font smoothing:i:${config.guacEnableFontSmoothing !== false ? 1 : 0}`,
      `allow desktop composition:i:${config.guacEnableDesktopComposition !== false ? 1 : 0}`,
      'promptcredentialonce:i:1'
    ];

    if (config.domain) {
      lines.push(`domain:s:${config.domain}`);
    }

    // Configuraciones adicionales según opciones
    let finalWidth = 1600;
    let finalHeight = 1000;

    // Parsear resolución si está disponible
    if (config.resolution && config.resolution !== 'fullscreen') {
      const [width, height] = config.resolution.split('x');
      if (width && height) {
        finalWidth = parseInt(width);
        finalHeight = parseInt(height);
      }
    }

    // Configuración de pantalla
    if (config.fullscreen === true || config.resolution === 'fullscreen') {
      lines.push('screen mode id:i:2'); // Pantalla completa
    } else {
      lines.push('screen mode id:i:1'); // Ventana
      lines.push(`desktopwidth:i:${finalWidth}`);
      lines.push(`desktopheight:i:${finalHeight}`);
      lines.push(`winposstr:s:0,1,100,100,${100 + finalWidth + 16},${100 + finalHeight + 39}`);
    }

    if (config.span === true) {
      lines.push('span:i:1');
      lines.push('use multimon:i:1');
    }

    // Smart sizing
    if (isSmartSizing) {
      lines.push('smart sizing:i:1');   // Activar smart sizing
    } else {
      lines.push('smart sizing:i:0');   // Desactivar smart sizing
    }

    // Configuración de autenticación según el tipo de servidor
    if (isEnterpriseServer) {
      // Para servidores empresariales que requieren certificados
      lines.push('authentication level:i:2');
      lines.push('prompt for credentials:i:1');
      lines.push('promptcredentialonce:i:0');
    } else {
      // Para servidores normales (Microsoft, etc.)
      lines.push('authentication level:i:0');
      lines.push('prompt for credentials:i:0');
      lines.push('promptcredentialonce:i:1');
    }

    return lines.join('\r\n') + '\r\n';
  }

  /**
   * Construir argumentos para mstsc.exe
   */
  buildMstscArgs(config, rdpFilePath) {
    // Solo pasar el archivo .rdp
    const args = [rdpFilePath];
    
    return args;
  }

  /**
   * Lanzar proceso mstsc.exe
   */
  launchMstscProcess(args, connectionId) {
    const { exec } = require('child_process');
    
    // Usar start para ejecutar mstsc.exe de forma independiente
    const command = `start "" mstsc.exe "${args[0]}"`;
    
    const childProcess = exec(command, {
      windowsHide: false,
      shell: true
    });
    
    return childProcess;
  }

  /**
   * Configurar event handlers para el proceso
   */
  setupProcessHandlers(process, connectionId, onConnect, onDisconnect, onError) {
    const connection = this.activeConnections.get(connectionId);
    
    if (!connection) return;

    // Con start, el proceso se ejecuta de forma independiente
    connection.status = 'launched';
    
    console.log(`[RDP] Conexión lanzada: ${connectionId} - esperando 8 segundos para confirmar`);
    
    // Considerar conectado después de un delay más corto
    // 8 segundos es suficiente para que se abra la ventana de mstsc
    setTimeout(() => {
      if (connection.status === 'launched') {
        connection.status = 'connected';
        console.log(`[RDP] Conexión confirmada como conectada: ${connectionId}`);
        if (onConnect) {
          onConnect(connectionId);
        }
      }
    }, 8000); // 8 segundos de delay

    // Con exec usamos 'close' en lugar de 'exit'
    process.on('close', (code, signal) => {
      console.log(`[RDP] Proceso cerrado para ${connectionId} - code: ${code}, signal: ${signal}`);
      
      // Con start, el proceso launcher se cierra inmediatamente pero mstsc.exe sigue ejecutándose
      // No hacer nada aquí ya que code === 0 indica que el comando start se ejecutó correctamente
      // El proceso mstsc.exe sigue corriendo independientemente
      
      // Solo marcar como desconectado si hay un error real del launcher
      if (code !== 0 && code !== null) {
        console.log(`[RDP] Error en launcher para ${connectionId}, marcando como desconectado`);
        connection.status = 'disconnected';
        
        if (onDisconnect) {
          onDisconnect(connectionId, { code, signal });
        }
        
        // Limpiar archivo temporal si existe
        if (connection.rdpFilePath) {
          this.cleanupTempFile(connection.rdpFilePath);
        }
        
        // Remover de conexiones activas
        this.activeConnections.delete(connectionId);
      } else {
        console.log(`[RDP] Launcher cerrado normalmente para ${connectionId}, mstsc.exe sigue ejecutándose`);
      }
    });

    // Error en el proceso
    process.on('error', (error) => {
      console.error(`[RDP] Error en proceso launcher para ${connectionId}:`, error);
      
      // Solo marcar como error si realmente hay un problema
      if (connection.status !== 'connected') {
        connection.status = 'error';
        console.log(`[RDP] Marcando ${connectionId} como error`);
        
        if (onError) {
          onError(connectionId, error);
        }
      }
    });
  }

  /**
   * Limpiar archivo temporal
   */
  cleanupTempFile(filePath) {
    if (!filePath) return;
    
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
      this.tempFiles.delete(filePath);
    } catch (error) {
      console.warn('Error eliminando archivo temporal RDP:', error.message);
    }
  }

  /**
   * Limpiar todos los archivos temporales
   */
  cleanupAllTempFiles() {
    for (const filePath of this.tempFiles) {
      this.cleanupTempFile(filePath);
    }
  }

  /**
   * Obtener presets comunes de configuración
   */
  getPresets() {
    return RDP_SCREEN_PRESETS;
  }
}

module.exports = RdpManager;
