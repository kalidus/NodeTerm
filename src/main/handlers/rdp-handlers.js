/**
 * Handlers para conexiones RDP (Remote Desktop Protocol)
 * 
 * 🚀 OPTIMIZACIÓN: Los handlers de RDP no son críticos para el arranque
 * Se registran de forma diferida con el resto de handlers secundarios
 */

const { ipcMain } = require('electron');
const path = require('path');

// Lazy loading de RdpManager
let RdpManager = null;
let rdpManager = null;

function getRdpManager() {
  if (!rdpManager) {
    if (!RdpManager) {
      RdpManager = require('../../utils/RdpManager');
    }
    rdpManager = new RdpManager();
  }
  return rdpManager;
}

/**
 * Registra los handlers de RDP
 */
function registerRdpHandlers(dependencies) {
  const { sendToRenderer } = dependencies;
  const rdpNativeBridgeService = require('../services/RdpNativeBridgeService');
  const { isRendererSendable } = require('../utils/connection-utils');

  const broadcastToRenderers = (eventName, eventData) => {
    try {
      const { BrowserWindow } = require('electron');
      BrowserWindow.getAllWindows().forEach((win) => {
        if (isRendererSendable(win)) {
          sendToRenderer(win, eventName, eventData);
        }
      });
    } catch (err) {
      console.warn(`[RDP Handlers] Error enviando ${eventName}:`, err);
    }
  };

  // Reenviar evento tipado de desconexión del puente nativo hacia el renderer
  rdpNativeBridgeService.removeAllListeners('session-closed');
  rdpNativeBridgeService.on('session-closed', (eventData) => {
    broadcastToRenderers('rdp:native-session-closed', eventData);
  });

  rdpNativeBridgeService.removeAllListeners('clipboard-unhealthy');
  rdpNativeBridgeService.on('clipboard-unhealthy', (eventData) => {
    broadcastToRenderers('rdp:clipboard-unhealthy', eventData);
  });

  rdpNativeBridgeService.removeAllListeners('clipboard-fileclip-status');
  rdpNativeBridgeService.on('clipboard-fileclip-status', (eventData) => {
    broadcastToRenderers('rdp:clipboard-fileclip-status', eventData);
  });

  // Reenviar telemetría de canales y portapapeles del puente nativo hacia el renderer
  const egfxJournal = require('../services/rdp-egfx-journal');

  ipcMain.removeHandler('rdp:egfx-journal');
  ipcMain.handle('rdp:egfx-journal', async (_event, payload) => {
    try {
      if (payload?.line) egfxJournal.appendLine(payload.line);
      if (payload?.bytes) egfxJournal.writeCapture(payload.bytes);
      return { success: true };
    } catch (err) {
      return { success: false, error: err?.message || String(err) };
    }
  });

  rdpNativeBridgeService.removeAllListeners('diagnostic-log');
  rdpNativeBridgeService.on('diagnostic-log', (diag) => {
    broadcastToRenderers('rdp:diagnostic-log', diag);
  });
  
  // === RDP Connection Handlers ===
  ipcMain.handle('rdp:connect', async (event, config) => {
    try {
      const connectionId = await getRdpManager().connect(config);
      
      // Setup process handlers for events
      const connection = getRdpManager().activeConnections.get(connectionId);
      if (connection) {
        getRdpManager().setupProcessHandlers(
          connection.process,
          connectionId,
          (connectionId) => {
            // On connect
            sendToRenderer(event.sender, 'rdp:connected', { connectionId });
          },
          (connectionId) => {
            // On disconnect
            sendToRenderer(event.sender, 'rdp:disconnected', { connectionId });
          },
          (connectionId, error) => {
            // On error
            sendToRenderer(event.sender, 'rdp:error', { connectionId, error });
          }
        );
      }
      
      return {
        success: true,
        connectionId,
        timestamp: connection?.timestamp,
        server: connection?.server,
        port: connection?.port,
        username: connection?.username
      };
    } catch (error) {
      console.error('❌ [RDP] Error conectando:', error);
      return {
        success: false,
        error: error?.message || 'Error desconocido al conectar'
      };
    }
  });
  
  ipcMain.handle('rdp:disconnect', async (event, connectionId) => {
    return getRdpManager().disconnect(connectionId);
  });
  
  ipcMain.handle('rdp:disconnect-all', async (event) => {
    return getRdpManager().disconnectAll();
  });
  
  ipcMain.handle('rdp:get-active-connections', async (event) => {
    return getRdpManager().getActiveConnections();
  });
  
  ipcMain.handle('rdp:get-presets', async (event) => {
    return getRdpManager().getPresets();
  });
  
  // Handler para mostrar ventana RDP si está minimizada
  ipcMain.handle('rdp:show-window', async (event, { server }) => {
    try {
      const { exec } = require('child_process');
      const util = require('util');
      const execPromise = util.promisify(exec);
      
      if (process.platform === 'win32') {
        // Intentar restaurar la ventana de mstsc.exe usando PowerShell
        const psCommand = `
          $windows = Get-Process mstsc -ErrorAction SilentlyContinue | Select-Object -ExpandProperty MainWindowHandle;
          foreach ($hwnd in $windows) {
            $signature = '[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);';
            $ShowWindow = Add-Type -MemberDefinition $signature -Name Win32ShowWindow -Namespace Win32Functions -PassThru;
            $ShowWindow::ShowWindow($hwnd, 9);
            $ShowWindow::SetForegroundWindow($hwnd);
          }
        `;
        
        await execPromise(`powershell -Command "${psCommand.replace(/\n/g, ' ')}"`);
        return { success: true };
      }
      return { success: false, error: 'Solo soportado en Windows' };
    } catch (error) {
      console.error('❌ [RDP] Error mostrando ventana:', error);
      return { success: false, error: error?.message || 'Error desconocido' };
    }
  });
  
  // Handler para desconectar sesión RDP específica
  ipcMain.handle('rdp:disconnect-session', async (event, { server }) => {
    try {
      // Buscar y terminar procesos mstsc.exe que coincidan con el servidor
      if (process.platform === 'win32') {
        const { exec } = require('child_process');
        const util = require('util');
        const execPromise = util.promisify(exec);
        
        // Terminar procesos mstsc.exe
        await execPromise('taskkill /F /IM mstsc.exe /T');
        return { success: true };
      }
      return { success: false, error: 'Solo soportado en Windows' };
    } catch (error) {
      console.error('❌ [RDP] Error desconectando sesión:', error);
      return { success: false, error: error?.message || 'Error desconocido' };
    }
  });
  
  // Handler para RDP Web HTML5 Nativo (Sin guacd/WSL/Docker)
  ipcMain.handle('rdp:get-diag-flags', async () => {
    try {
      const { getDiagFlagsSnapshot } = require('../services/RdpNativeBridgeService');
      return { success: true, flags: getDiagFlagsSnapshot() };
    } catch (error) {
      return { success: false, error: error?.message || 'Error leyendo flags', flags: {} };
    }
  });

  ipcMain.handle('rdp:set-diag-flags', async (_event, patch) => {
    try {
      const { writeDiagFlagsPatch } = require('../services/RdpNativeBridgeService');
      return writeDiagFlagsPatch(patch || {});
    } catch (error) {
      return { success: false, error: error?.message || 'Error escribiendo flags' };
    }
  });

  ipcMain.handle('rdp:create-native-bridge-token', async (event, config) => {
    try {
      const rdpNativeBridgeService = require('../services/RdpNativeBridgeService');
      const { probeSelectedProtocol } = require('../services/rdp-nego-probe');
      const { applyHostRemap } = require('../services/RdpNativeBridgeService');
      await rdpNativeBridgeService.initialize();

      const host = applyHostRemap(config?.hostname || config?.server || config?.host);
      const port = config?.port || 3389;
      const rawUser = (config?.useBastionWallix && config?.bastionUser)
        ? config.bastionUser
        : (config?.username || config?.user || 'nodeterm');
      const username = String(rawUser).trim();
      // Propagar host remapeado al token (createSessionToken vuelve a aplicar remap idempotente).
      if (host && config) {
        config = { ...config, host, hostname: host, server: host };
      }

      let nego = null;
      try {
        nego = await probeSelectedProtocol({ host, port, username });
        if (process.env.NODETERM_RDP_DEBUG === '1' || require('../services/RdpNativeBridgeService').getDiagFlagsSnapshot?.()?.NODETERM_RDP_DEBUG === '1') {
          console.log(`[RDP Native Bridge] Preflight X.224 ${host}:${port} -> ${nego.protocolLabel}${nego.error ? ` (${nego.error})` : ''}`);
        }
      } catch (probeErr) {
        if (process.env.NODETERM_RDP_DEBUG === '1') {
          console.warn('[RDP Native Bridge] Preflight X.224 fallo:', probeErr?.message || probeErr);
        }
      }

      // Si el preflight falló por un error de red a nivel de socket/TCP (puerto cerrado, host no existe, timeout),
      // abortar inmediatamente con un mensaje claro en vez de dejar que WASM falle con "read RDCleanPath request: not enough bytes".
      if (nego && !nego.ok && nego.errorCode) {
        const code = nego.errorCode;
        if (code === 'ECONNREFUSED') {
          return {
            success: false,
            error: `Conexión rechazada por ${host}:${port} (ECONNREFUSED). Comprueba que la dirección IP sea correcta y que el servicio RDP esté activo escuchando en el puerto ${port}.`
          };
        }
        if (code === 'ENOTFOUND') {
          return {
            success: false,
            error: `No se pudo resolver el host "${host}" (ENOTFOUND). Verifica el nombre o dirección del servidor.`
          };
        }
        if (code === 'ETIMEDOUT') {
          return {
            success: false,
            error: `Tiempo de espera agotado al conectar con ${host}:${port} (ETIMEDOUT). Verifica la dirección IP y las reglas de cortafuegos/VPN.`
          };
        }
        if (code === 'EHOSTUNREACH' || code === 'ENETUNREACH') {
          return {
            success: false,
            error: `Host o red no alcanzable (${code}) al conectar con ${host}:${port}. Verifica tu conexión de red o si necesitas conectar una VPN.`
          };
        }
      }

      const effectiveConfig = {
        ...config,
        selectedProtocol: (nego && nego.ok && typeof nego.selectedProtocol === 'number')
          ? nego.selectedProtocol
          : (typeof config?.selectedProtocol === 'number' ? config.selectedProtocol : null)
      };
      const sessionInfo = rdpNativeBridgeService.createSessionToken(effectiveConfig);
      if (process.env.NODETERM_RDP_DEBUG === '1') {
        console.log('🚀 [RDP Native Bridge] Token creado para RDP Web Nativo (Sin guacd/WSL):', sessionInfo.tokenId);
      }
      return {
        success: true,
        wsUrl: sessionInfo.wsUrl,
        tokenId: sessionInfo.tokenId,
        port: sessionInfo.port,
        selectedProtocol: nego && nego.ok ? nego.selectedProtocol : null,
        protocolLabel: nego ? nego.protocolLabel : null,
        negoOk: !!(nego && nego.ok)
      };
    } catch (error) {
      console.error('❌ [RDP Native Bridge] Error creando token:', error);
      return {
        success: false,
        error: error?.message || 'Error al iniciar puente RDP nativo'
      };
    }
  });

  ipcMain.handle('rdp:mark-user-close', async (event, tokenId) => {
    try {
      const marked = rdpNativeBridgeService.markUserClose(tokenId);
      return { success: true, marked };
    } catch (err) {
      return { success: false, error: err?.message || String(err) };
    }
  });

  // Handler para guardar PDFs de trabajos de impresión RDP redirigidos
  ipcMain.handle('rdp:save-print-pdf', async (event, { filename, data }) => {
    try {
      const { app, shell } = require('electron');
      const fs = require('fs').promises;
      const downloadsDir = app.getPath('downloads');
      
      const { targetPath, cleanName } = sanitizePrintPdfFilename(filename, downloadsDir);
      const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data || []);
      
      await fs.writeFile(targetPath, buffer);
      console.log(`🖨️ [RDP Print] Documento PDF guardado exitosamente en: ${targetPath} (${buffer.length} bytes)`);
      try {
        shell.showItemInFolder(targetPath);
      } catch (_) {}
      return { success: true, filePath: targetPath, filename: cleanName };
    } catch (err) {
      console.error('❌ [RDP Print] Error guardando PDF:', err);
      return { success: false, error: err.message };
    }
  });
}

/**
 * Sanitiza y confina nombres de archivo de impresión RDP para prevenir Path Traversal
 * y asegurar que solo se guarden documentos PDF legítimos en downloadsDir.
 */
function sanitizePrintPdfFilename(filename, downloadsDir) {
  if (!downloadsDir || typeof downloadsDir !== 'string') {
    throw new Error('Directorio de descargas inválido');
  }

  // 1. Extraer nombre base descartando cualquier prefijo de ruta (../../, C:\, etc.)
  const normalizedSlashes = String(filename || '').replace(/\\/g, '/');
  const rawBase = path.basename(normalizedSlashes).trim();

  // 2. Eliminar caracteres reservados o peligrosos de sistemas de archivos
  let cleanName = rawBase.replace(/[/\\?%*:|"<>]/g, '_').replace(/\0/g, '');

  // 3. Si quedó vacío o solo puntos, generar nombre seguro por defecto
  if (!cleanName || cleanName.replace(/\./g, '') === '') {
    cleanName = `nodeterm-rdp-print-${Date.now()}.pdf`;
  }

  // 4. Forzar que termine obligatoriamente en .pdf para impedir ejecutables (.exe, .bat, etc.)
  if (!cleanName.toLowerCase().endsWith('.pdf')) {
    cleanName = `${cleanName}.pdf`;
  }

  // 5. Resolver la ruta absoluta en downloadsDir y verificar confinamiento estricto
  const resolvedDownloads = path.resolve(downloadsDir);
  const targetPath = path.resolve(resolvedDownloads, cleanName);

  const relative = path.relative(resolvedDownloads, targetPath);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('Intento de Path Traversal detectado');
  }

  return { targetPath, cleanName };
}

/**
 * Limpia las conexiones RDP (llamado al cerrar la app)
 */
function cleanupRdpConnections() {
  if (rdpManager) {
    rdpManager.disconnectAll();
    rdpManager.cleanupAllTempFiles();
  }
}

module.exports = {
  registerRdpHandlers,
  cleanupRdpConnections,
  sanitizePrintPdfFilename
};
