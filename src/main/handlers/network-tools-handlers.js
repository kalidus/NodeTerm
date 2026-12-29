/**
 * Network Tools Handlers - Handlers IPC para herramientas de red y seguridad
 *
 * Capa de ejecución común:
 *  - Cada invocación puede llevar un `opId` (lo genera el renderer con useToolRun).
 *  - Se registra un AbortController por operación; `network-tools:abort` lo aborta.
 *  - Los servicios reciben un objeto `options` (último parámetro) con TODOS los campos del
 *    payload (opciones avanzadas planas) más `signal` (AbortSignal).
 *  - El progreso se emite como `network-tools:progress` { tool, opId, data }, donde `data`
 *    es un string o un objeto { message, percent?, stage? }.
 *  - Si se cancela, la respuesta es { success: false, cancelled: true }.
 */

const { ipcMain, dialog, BrowserWindow } = require('electron');
const fs = require('fs');
const NetworkToolsService = require('../services/NetworkToolsService');

// Instancia singleton del servicio
let networkToolsService = null;

function getService() {
  if (!networkToolsService) {
    networkToolsService = new NetworkToolsService();
  }
  return networkToolsService;
}

/** Registro de operaciones activas: opId -> AbortController */
const activeOps = new Map();

function beginOp(opId) {
  const controller = new AbortController();
  if (opId) activeOps.set(opId, controller);
  return controller;
}

function endOp(opId, controller) {
  if (opId && activeOps.get(opId) === controller) activeOps.delete(opId);
}

function abortOp(opId) {
  const controller = activeOps.get(opId);
  if (!controller) return false;
  controller.abort();
  return true;
}

const CANCELLED = Object.freeze({ success: false, cancelled: true, error: 'Operación cancelada' });

function makeProgress(event, tool, opId) {
  return (data) => {
    try {
      if (event.sender && !event.sender.isDestroyed()) {
        event.sender.send('network-tools:progress', { tool, opId, data });
      }
    } catch { /* el renderer pudo cerrarse */ }
  };
}

/**
 * Registra un handler "de operación".
 * @param {string} channel Canal IPC
 * @param {string} tool    Identificador para el progreso
 * @param {(service, payload, ctx) => any} run
 *        ctx = { onProgress, signal, options }; options = payload completo + signal
 */
function handleOperation(channel, tool, run) {
  ipcMain.handle(channel, async (event, payload = {}) => {
    const safePayload = payload && typeof payload === 'object' ? payload : {};
    const { opId } = safePayload;
    const controller = beginOp(opId);
    const signal = controller.signal;
    const onProgress = makeProgress(event, tool, opId);
    const options = { ...safePayload, signal };
    delete options.opId;

    try {
      const result = await run(getService(), safePayload, { onProgress, signal, options });
      if (signal.aborted) return { ...CANCELLED };
      if (!result || typeof result !== 'object') {
        return { success: false, error: 'Respuesta inválida del servicio' };
      }
      return result;
    } catch (err) {
      if (signal.aborted) return { ...CANCELLED };
      console.error(`[${channel}] Error:`, err);
      return { success: false, error: err?.message || 'Error desconocido' };
    } finally {
      endOp(opId, controller);
    }
  });
}

const required = (value, message) => (value ? null : { success: false, error: message });

/**
 * Registra todos los handlers de herramientas de red
 */
function registerNetworkToolsHandlers() {
  // === ABORT ===
  ipcMain.handle('network-tools:abort', async (event, { opId } = {}) => {
    return { success: true, aborted: opId ? abortOp(opId) : false };
  });

  // === CONECTIVIDAD ===
  handleOperation('network-tools:ping', 'ping', (service, p, { onProgress, options }) => {
    const bad = required(p.host, 'Host es requerido');
    if (bad) return bad;
    return service.ping(p.host, p.count ?? 4, p.timeout ?? 5, onProgress, options);
  });

  handleOperation('network-tools:traceroute', 'traceroute', (service, p, { onProgress, options }) => {
    const bad = required(p.host, 'Host es requerido');
    if (bad) return bad;
    return service.traceroute(p.host, p.maxHops ?? 30, onProgress, options);
  });

  handleOperation('network-tools:port-scan', 'port-scan', (service, p, { onProgress, options }) => {
    const bad = required(p.host, 'Host es requerido');
    if (bad) return bad;
    return service.portScan(p.host, p.ports ?? '1-1024', p.timeout ?? 2000, onProgress, options);
  });

  handleOperation('network-tools:network-scan', 'network-scan', (service, p, { onProgress, options }) => {
    const bad = required(p.subnet, 'Subred es requerida');
    if (bad) return bad;
    const scanMode = p.mode === 'quick' ? 'quick' : 'full';
    const scanTimeout = typeof p.timeout === 'number' ? p.timeout : (scanMode === 'quick' ? 400 : 1000);
    return service.networkScan(p.subnet, scanTimeout, onProgress, { ...options, mode: scanMode });
  });

  handleOperation('network-tools:ssh-fingerprint', 'ssh-fingerprint', (service, p, { options }) => {
    const bad = required(p.host, 'Host es requerido');
    if (bad) return bad;
    return service.sshFingerprint(p.host, p.port ?? 22, options);
  });

  // === DOMINIO ===
  handleOperation('network-tools:dns-lookup', 'dns-lookup', (service, p, { options }) => {
    const bad = required(p.domain, 'Dominio es requerido');
    if (bad) return bad;
    return service.dnsLookup(p.domain, p.type ?? 'A', options);
  });

  handleOperation('network-tools:reverse-dns', 'reverse-dns', (service, p, { options }) => {
    const bad = required(p.ip, 'IP es requerida');
    if (bad) return bad;
    return service.reverseDns(p.ip, options);
  });

  handleOperation('network-tools:dns-compare', 'dns-compare', (service, p, { options }) => {
    const bad = required(p.domain, 'Dominio es requerido');
    if (bad) return bad;
    return service.dnsCompare(p.domain, p.type ?? 'A', options);
  });

  handleOperation('network-tools:mail-dns', 'mail-dns', (service, p, { options }) => {
    const bad = required(p.domain, 'Dominio es requerido');
    if (bad) return bad;
    return service.mailDns(p.domain, p.selector, options);
  });

  handleOperation('network-tools:whois', 'whois', (service, p, { onProgress, options }) => {
    const bad = required(p.domain, 'Dominio es requerido');
    if (bad) return bad;
    return service.whois(p.domain, onProgress, options);
  });

  handleOperation('network-tools:whois-ip', 'whois-ip', (service, p, { options }) => {
    const bad = required(p.ip, 'IP es requerida');
    if (bad) return bad;
    return service.whoisIp(p.ip, options);
  });

  // === WEB ===
  handleOperation('network-tools:ssl-check', 'ssl-check', (service, p, { options }) => {
    const bad = required(p.host, 'Host es requerido');
    if (bad) return bad;
    return service.sslCheck(p.host, p.port ?? 443, options);
  });

  handleOperation('network-tools:http-headers', 'http-headers', (service, p, { options }) => {
    const bad = required(p.url, 'URL es requerida');
    if (bad) return bad;
    return service.httpHeaders(p.url, options);
  });

  handleOperation('network-tools:redirect-chain', 'redirect-chain', (service, p, { options }) => {
    const bad = required(p.url, 'URL es requerida');
    if (bad) return bad;
    return service.redirectChain(p.url, options);
  });

  handleOperation('network-tools:web-security-scan', 'web-security-scan', (service, p, { onProgress, options }) => {
    const bad = required(p.url, 'URL es requerida');
    if (bad) return bad;
    return service.webSecurityScan(p.url, p.timeout ?? 10000, onProgress, options);
  });

  // === VULNERABILIDADES ===
  handleOperation('network-tools:host-vuln-scan', 'host-vuln-scan', (service, p, { onProgress, options }) => {
    const bad = required(p.host, 'Host es requerido');
    if (bad) return bad;
    return service.hostVulnScan(p.host, p.ports, p.timeout ?? 5000, p.useOnline ?? true, onProgress, options);
  });

  handleOperation('network-tools:get-recent-vulns', 'recent-vulns', (service, p, { options }) => {
    return service.getRecentCriticalVulns(p.years, p.minScore, p.days, options);
  });

  handleOperation('network-tools:get-cve-details', 'cve-details', (service, p) => {
    const bad = required(p.cveId, 'CVE ID es requerido');
    if (bad) return bad;
    return service.getCveDetails(p.cveId);
  });

  // === RED LOCAL ===
  handleOperation('network-tools:subnet-calc', 'subnet-calc', (service, p) => {
    const bad = required(p.cidr, 'CIDR es requerido');
    if (bad) return bad;
    return p.ip ? service.ipInCidr(p.ip, p.cidr) : service.subnetCalc(p.cidr);
  });

  handleOperation('network-tools:wake-on-lan', 'wake-on-lan', (service, p, { options }) => {
    const bad = required(p.mac, 'Dirección MAC es requerida');
    if (bad) return bad;
    return service.wakeOnLan(p.mac, p.broadcast ?? '255.255.255.255', p.port ?? 9, options);
  });

  handleOperation('network-tools:resolve-mac-ip', 'resolve-mac-ip', (service, p) => {
    const bad = required(p.mac, 'MAC es requerida');
    if (bad) return bad;
    return service.findIpByMac(p.mac);
  });

  handleOperation('network-tools:neighbors', 'neighbors', (service) => service.getNeighbors());
  handleOperation('network-tools:routes', 'routes', (service) => service.getLocalRoutes());

  // === Búsqueda de guías de verificación de CVE ===
  handleOperation('network-tools:search-cve-verification', 'cve-verification', async (service, p) => {
    const bad = required(p.cveId, 'CVE ID es requerido');
    if (bad) return bad;
    const WebSearchService = require('../services/WebSearchService');
    const query = `${p.cveId} vulnerability detection check version advisory`;
    const results = await WebSearchService.search(query, { maxResults: 5, mode: 'scraping' });
    return { success: true, results };
  });

  // === INTERFACES LOCALES ===
  ipcMain.handle('network-tools:get-interfaces', async () => {
    try {
      const service = getService();
      const result = service.getNetworkInterfaces();

      if (!result || typeof result !== 'object') {
        console.error('[network-tools:get-interfaces] Respuesta inválida del servicio:', result);
        return { success: false, error: 'Respuesta inválida del servicio', interfaces: [] };
      }
      if (!Array.isArray(result.interfaces)) {
        result.interfaces = [];
      }
      if (result.success === false) {
        return result;
      }
      result.success = true;
      return result;
    } catch (err) {
      console.error('[network-tools:get-interfaces] Error:', err);
      return { success: false, error: err?.message || 'Error desconocido', interfaces: [] };
    }
  });

  // ── CVSS: Guardar reporte HTML ────────────────────────────────────────────
  ipcMain.handle('network-tools:save-cvss-report-html', async (event, { html, suggestedName }) => {
    try {
      const focusedWin = BrowserWindow.getFocusedWindow();
      const { canceled, filePath } = await dialog.showSaveDialog(focusedWin, {
        title: require('../utils/app-locale').nativeT('saveCvssReport'),
        defaultPath: suggestedName || 'cvss-report.html',
        filters: [{ name: 'HTML', extensions: ['html'] }]
      });
      if (canceled || !filePath) return { success: false, cancelled: true, error: require('../utils/app-locale').nativeT('operationCancelled') };
      fs.writeFileSync(filePath, html, 'utf-8');
      return { success: true, filePath };
    } catch (err) {
      console.error('[network-tools:save-cvss-report-html]', err);
      return { success: false, error: err?.message || require('../utils/app-locale').nativeT('saveHtmlFailed') };
    }
  });

  const saveReportPdf = async (event, { html, suggestedName, title }) => {
    let pdfWin = null;
    try {
      const focusedWin = BrowserWindow.getFocusedWindow();
      const { canceled, filePath } = await dialog.showSaveDialog(focusedWin, {
        title: title || require('../utils/app-locale').nativeT('savePdfReport'),
        defaultPath: suggestedName || 'informe.pdf',
        filters: [{ name: 'PDF', extensions: ['pdf'] }]
      });
      if (canceled || !filePath) return { success: false, cancelled: true, error: require('../utils/app-locale').nativeT('operationCancelled') };

      pdfWin = new BrowserWindow({ show: false, webPreferences: { javascript: false } });
      const dataUrl = `data:text/html;charset=utf-8;base64,${Buffer.from(html, 'utf-8').toString('base64')}`;
      await pdfWin.loadURL(dataUrl);

      const pdfBuffer = await pdfWin.webContents.printToPDF({
        marginsType: 1,
        printBackground: true,
        pageSize: 'A4',
        landscape: false
      });

      fs.writeFileSync(filePath, pdfBuffer);
      return { success: true, filePath };
    } catch (err) {
      console.error('[network-tools:save-report-pdf]', err);
      return { success: false, error: err?.message || require('../utils/app-locale').nativeT('savePdfFailed') };
    } finally {
      if (pdfWin && !pdfWin.isDestroyed()) pdfWin.destroy();
    }
  };

  ipcMain.handle('network-tools:save-report-pdf', saveReportPdf);
  ipcMain.handle('network-tools:save-cvss-report-pdf', async (event, payload) => {
    return saveReportPdf(event, {
      ...payload,
      title: payload?.title || require('../utils/app-locale').nativeT('saveCvssPdfReport')
    });
  });
}

module.exports = {
  registerNetworkToolsHandlers
};
