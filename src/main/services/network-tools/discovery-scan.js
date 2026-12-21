const { execFile, spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const dns = require('dns').promises;
const tls = require('tls');
const https = require('https');
const http = require('http');
const dgram = require('dgram');
const os = require('os');
const path = require('path');
const { promisify } = require('util');
const execFileAsync = promisify(execFile);
const sslCertAnalyzer = require('../ssl/sslCertAnalyzer');
const {
  buildPingInvocation,
  buildTracerouteInvocation,
  resolveLocalBind,
  clampScanDelay,
  clampBannerTimeout,
  clampNmapTimeout,
  limitPortList
} = require('./connectivity-args');

const methods = {};

// ---------------------------------------------------------------------------
// Helpers compartidos (validación, cancelación, progreso)
// ---------------------------------------------------------------------------

/** Resultado estándar para operaciones canceladas */
function cancelledResult(extra = {}) {
  return { ...extra, success: false, cancelled: true, error: 'Operación cancelada' };
}

/** Entero acotado; undefined/null/NaN => fallback */
function clampInt(value, min, max, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

/** Número (decimal) acotado; undefined/null/NaN => fallback */
function clampFloat(value, min, max, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function toBool(value, fallback) {
  if (typeof value === 'boolean') return value;
  if (value === 1 || value === '1' || value === 'true') return true;
  if (value === 0 || value === '0' || value === 'false') return false;
  return fallback;
}

/** Extrae un AbortSignal válido de `options` (o null) */
function getSignal(options) {
  const s = options && typeof options === 'object' ? options.signal : null;
  return s && typeof s.aborted === 'boolean' && typeof s.addEventListener === 'function' ? s : null;
}

function isAborted(signal) {
  return !!(signal && signal.aborted);
}

/**
 * Registra un handler de abort. Devuelve función de limpieza.
 * Si la señal ya estaba abortada no ejecuta el handler (el llamador debe comprobarlo antes).
 */
function onAbort(signal, handler) {
  if (!signal || signal.aborted) return () => {};
  const fn = () => { try { handler(); } catch { /* ignore */ } };
  signal.addEventListener('abort', fn, { once: true });
  return () => { try { signal.removeEventListener('abort', fn); } catch { /* ignore */ } };
}

/** Emite progreso de forma segura (string u objeto {message, percent, stage}) */
function emitProgress(onProgress, data) {
  if (typeof onProgress !== 'function') return;
  try { onProgress(data); } catch { /* ignore */ }
}

/** Pausa abortable */
function sleep(ms, signal) {
  return new Promise((resolve) => {
    if (isAborted(signal)) return resolve();
    let off = () => {};
    const timer = setTimeout(() => { off(); resolve(); }, ms);
    off = onAbort(signal, () => { clearTimeout(timer); resolve(); });
  });
}

/**
 * Sanitiza un host/IP que se pasará como argumento a un binario (spawn con array).
 * Mantiene el saneado histórico y además rechaza opciones (-x, /x), espacios y
 * caracteres de control. Devuelve null si no es válido.
 */
function sanitizeHostArg(host) {
  if (typeof host !== 'string') return null;
  let cleaned = host.trim().replace(/[;&|`$]/g, '');
  if (/^\[[^\]]+\]$/.test(cleaned)) cleaned = cleaned.slice(1, -1);
  if (!cleaned || cleaned.length > 255) return null;
  if (cleaned.startsWith('-') || cleaned.startsWith('/')) return null;
  if (/[\s\u0000-\u001f\u007f"'\\<>(){}*?!#]/.test(cleaned)) return null;
  return cleaned;
}

/** Hostname válido para pasar como valor de opción (whois server, etc.) */
function isSafeHostname(value) {
  return typeof value === 'string'
    && value.length > 0
    && value.length <= 253
    && /^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$/.test(value)
    && !value.startsWith('-');
}

/**
 * Parsea una lista de resolvers DNS ("1.1.1.1, 8.8.8.8:53, [2606:4700::1111]:53").
 * @returns {{servers: string[]}|{error: string}|null} null si no hay valor
 */
function parseDnsServers(value) {
  if (value === undefined || value === null) return null;
  const text = Array.isArray(value) ? value.join(',') : String(value);
  const parts = text.split(/[\s,;]+/).map(s => s.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  if (parts.length > 8) return { error: 'Demasiados resolvers (máximo 8)' };
  const servers = [];
  for (const part of parts) {
    let ip = part;
    let port = null;
    const v6port = part.match(/^\[([^\]]+)\]:(\d{1,5})$/);
    const v4port = part.match(/^(\d{1,3}(?:\.\d{1,3}){3}):(\d{1,5})$/);
    if (v6port) { ip = v6port[1]; port = parseInt(v6port[2], 10); }
    else if (v4port) { ip = v4port[1]; port = parseInt(v4port[2], 10); }
    if (net.isIP(ip) === 0 || (port !== null && (port < 1 || port > 65535))) {
      return { error: `Resolver inválido: ${part}` };
    }
    servers.push(port === null ? ip : (net.isIPv6(ip) ? `[${ip}]:${port}` : `${ip}:${port}`));
  }
  return { servers };
}

/** Carga de un objeto de headers HTTP controlado por el usuario (saneado) */
function sanitizeCustomHeaders(headers) {
  const out = {};
  if (!headers || typeof headers !== 'object' || Array.isArray(headers)) return out;
  const blocked = new Set(['host', 'content-length', 'transfer-encoding', 'connection', 'upgrade', 'expect']);
  let count = 0;
  for (const [key, value] of Object.entries(headers)) {
    if (count >= 40) break;
    const name = String(key).trim();
    if (!/^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,64}$/.test(name)) continue;
    if (blocked.has(name.toLowerCase())) continue;
    const val = String(value === undefined || value === null ? '' : value);
    if (/[\r\n\u0000]/.test(val) || val.length > 4096) continue;
    out[name] = val;
    count++;
  }
  return out;
}

function sanitizeUserAgent(value) {
  if (typeof value !== 'string') return null;
  const ua = value.trim();
  if (!ua || ua.length > 512 || /[\r\n\u0000]/.test(ua)) return null;
  return ua;
}

/** a.b.c.d -> entero sin signo (o null si no es IPv4 válida) */
function ipv4ToInt(ip) {
  if (net.isIPv4(ip) === false) return null;
  return ip.split('.').reduce((acc, o) => ((acc << 8) + parseInt(o, 10)) >>> 0, 0) >>> 0;
}

/**
 * Parsea una lista de exclusiones: IPs, rangos "a.b.c.d-e" / "a.b.c.d-w.x.y.z" y CIDR.
 * @returns {{ranges: Array<[number, number]>, error?: string}}
 */
function parseIpExclusions(value) {
  const ranges = [];
  if (value === undefined || value === null || value === '') return { ranges };
  const text = Array.isArray(value) ? value.join(',') : String(value);
  if (text.length > 4096) return { ranges, error: 'Lista de exclusiones demasiado larga' };
  const tokens = text.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length > 256) return { ranges, error: 'Demasiadas exclusiones (máximo 256)' };

  for (const token of tokens) {
    let m;
    if ((m = token.match(/^(\d+\.\d+\.\d+\.\d+)\/(\d{1,2})$/))) {
      const base = ipv4ToInt(m[1]);
      const prefix = parseInt(m[2], 10);
      if (base === null || prefix > 32) return { ranges, error: `Exclusión inválida: ${token}` };
      const mask = prefix === 0 ? 0 : (0xFFFFFFFF << (32 - prefix)) >>> 0;
      const start = (base & mask) >>> 0;
      ranges.push([start, (start | (~mask >>> 0)) >>> 0]);
    } else if ((m = token.match(/^(\d+\.\d+\.\d+\.\d+)-(\d+\.\d+\.\d+\.\d+)$/))) {
      const a = ipv4ToInt(m[1]);
      const b = ipv4ToInt(m[2]);
      if (a === null || b === null || a > b) return { ranges, error: `Rango de exclusión inválido: ${token}` };
      ranges.push([a, b]);
    } else if ((m = token.match(/^(\d+\.\d+\.\d+)\.(\d+)-(\d+)$/))) {
      const a = ipv4ToInt(`${m[1]}.${m[2]}`);
      const lastOctet = parseInt(m[3], 10);
      if (a === null || lastOctet > 255 || lastOctet < parseInt(m[2], 10)) {
        return { ranges, error: `Rango de exclusión inválido: ${token}` };
      }
      ranges.push([a, ((a & 0xFFFFFF00) | lastOctet) >>> 0]);
    } else if (net.isIPv4(token)) {
      const a = ipv4ToInt(token);
      ranges.push([a, a]);
    } else {
      return { ranges, error: `Exclusión inválida: ${token}` };
    }
  }
  return { ranges };
}

// --- DNS helpers -----------------------------------------------------------

const DOH_ENDPOINTS = {
  cloudflare: 'https://cloudflare-dns.com/dns-query',
  google: 'https://dns.google/resolve'
};

const DNS_TYPE_CODES = {
  A: 1, NS: 2, CNAME: 5, SOA: 6, PTR: 12, MX: 15, TXT: 16, AAAA: 28, SRV: 33, CAA: 257
};

function expandIPv6(ip) {
  let addr = ip.split('%')[0];
  // IPv4 embebido (::ffff:1.2.3.4)
  const v4 = addr.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    const o = v4[2].split('.').map(Number);
    addr = v4[1] + ((o[0] << 8) | o[1]).toString(16) + ':' + ((o[2] << 8) | o[3]).toString(16);
  }
  const halves = addr.split('::');
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length > 1 && halves[1] ? halves[1].split(':') : [];
  const fill = halves.length > 1 ? Math.max(0, 8 - head.length - tail.length) : 0;
  const groups = [...head, ...new Array(fill).fill('0'), ...tail];
  return groups.map(g => g.padStart(4, '0')).join('');
}

/** IP -> nombre in-addr.arpa / ip6.arpa */
function ipToArpa(ip) {
  if (net.isIPv4(ip)) {
    return ip.split('.').reverse().join('.') + '.in-addr.arpa';
  }
  return expandIPv6(ip).split('').reverse().join('.') + '.ip6.arpa';
}

/** Parsea el RDATA textual de un CAA devuelto por DoH ("0 issue \"x\"" o "\\# 15 00 05 ...") */
function parseCaaData(data) {
  const text = String(data || '').trim();
  const m = text.match(/^(\d+)\s+(\w+)\s+"?(.*?)"?$/);
  if (m) return { flags: parseInt(m[1], 10), tag: m[2], value: m[3] };
  const hex = text.match(/^\\#\s+\d+\s+([0-9a-fA-F\s]+)$/);
  if (hex) {
    const buf = Buffer.from(hex[1].replace(/\s+/g, ''), 'hex');
    if (buf.length < 2) return null;
    const tagLen = buf[1];
    return {
      flags: buf[0],
      tag: buf.slice(2, 2 + tagLen).toString('ascii'),
      value: buf.slice(2 + tagLen).toString('utf8')
    };
  }
  return null;
}

/**
 * Prepara el contexto de resolución DNS (sistema / Resolver propio / DoH).
 * Sin opciones avanzadas usa exactamente `dns.promises` como antes.
 */
function buildDnsContext(opts = {}) {
  const dohRaw = typeof opts.doh === 'string' ? opts.doh.trim().toLowerCase() : '';
  let doh = null;
  if (dohRaw && !['none', 'null', 'system', 'false'].includes(dohRaw)) {
    if (!DOH_ENDPOINTS[dohRaw]) return { error: `Proveedor DoH no soportado: ${opts.doh}` };
    doh = dohRaw;
  }

  const parsed = parseDnsServers(opts.resolver);
  if (parsed && parsed.error) return { error: parsed.error };

  const timeout = clampInt(opts.timeout, 500, 60000, null);
  const tries = clampInt(opts.tries, 1, 5, null);

  const ctx = {
    doh,
    timeout: timeout === null ? 4000 : timeout,
    impl: dns,
    label: 'system',
    custom: false,
    resolverInstance: null,
    dispose: () => {},
    guard: null
  };

  if (doh) {
    ctx.label = `doh:${doh}`;
    ctx.custom = true;
  } else if (parsed || timeout !== null || tries !== null) {
    try {
      const resolver = new dns.Resolver({ timeout: ctx.timeout, tries: tries === null ? 1 : tries });
      if (parsed) resolver.setServers(parsed.servers);
      ctx.impl = resolver;
      ctx.resolverInstance = resolver;
      ctx.label = parsed ? parsed.servers.join(', ') : 'system';
      ctx.custom = true;
    } catch (err) {
      return { error: `Configuración de resolver inválida: ${err.message}` };
    }
  }

  // Devuelve una función que compite cada promesa con la señal de aborto
  ctx.guard = (signal) => {
    if (!signal) return (p) => p;
    let offAbort = () => {};
    const abortPromise = new Promise((_, reject) => {
      offAbort = onAbort(signal, () => {
        if (ctx.resolverInstance) {
          try { ctx.resolverInstance.cancel(); } catch { /* ignore */ }
        }
        reject(Object.assign(new Error('Operación cancelada'), { code: 'ABORT_ERR' }));
      });
    });
    abortPromise.catch(() => {});
    ctx.dispose = offAbort;
    return (p) => Promise.race([p, abortPromise]);
  };

  return ctx;
}

/** Resuelve un tipo de registro con dns.promises o un dns.promises.Resolver */
async function resolveSystemRecords(impl, name, type) {
  switch (type) {
    case 'A':
      return (await impl.resolve4(name)).map(ip => ({ type: 'A', value: ip }));
    case 'AAAA':
      return (await impl.resolve6(name)).map(ip => ({ type: 'AAAA', value: ip }));
    case 'MX':
      return (await impl.resolveMx(name)).map(r => ({ type: 'MX', priority: r.priority, value: r.exchange }));
    case 'TXT':
      return (await impl.resolveTxt(name)).map(r => ({ type: 'TXT', value: r.join(' ') }));
    case 'NS':
      return (await impl.resolveNs(name)).map(n => ({ type: 'NS', value: n }));
    case 'SOA': {
      const soa = await impl.resolveSoa(name);
      return [{
        type: 'SOA',
        nsname: soa.nsname,
        hostmaster: soa.hostmaster,
        serial: soa.serial,
        refresh: soa.refresh,
        retry: soa.retry,
        expire: soa.expire,
        minttl: soa.minttl
      }];
    }
    case 'CNAME':
      return (await impl.resolveCname(name)).map(c => ({ type: 'CNAME', value: c }));
    case 'SRV':
      return (await impl.resolveSrv(name)).map(r => ({
        type: 'SRV',
        priority: r.priority,
        weight: r.weight,
        port: r.port,
        value: r.name
      }));
    case 'CAA':
      return (await impl.resolveCaa(name)).map(r => {
        const tag = Object.keys(r).find(k => k !== 'critical') || '';
        return { type: 'CAA', flags: r.critical || 0, tag, value: tag ? r[tag] : '' };
      });
    case 'PTR': {
      const ptrs = net.isIP(name) ? await impl.reverse(name) : await impl.resolvePtr(name);
      return ptrs.map(p => ({ type: 'PTR', value: p }));
    }
    default:
      throw new Error(`Tipo de registro no soportado: ${type}`);
  }
}


  /**
   * Ping a host with statistics
   * @param {string} host - Host or IP to ping
   * @param {number} count - Number of pings (default: 4)
   * @param {number} timeout - Timeout in seconds (default: 5)
   * @param {Function} onProgress - Callback para actualizaciones en tiempo real (data: string)
   * @param {Object} [options] - { signal, size, interval, ttl, ipVersion }
   * @returns {Promise<Object>} Ping results
   */
methods.ping = async function(host, count = 4, timeout = 5, onProgress = null, options = null) {
    const opts = options && typeof options === 'object' ? options : {};
    const signal = getSignal(opts);
    if (isAborted(signal)) return cancelledResult();

    return new Promise(async (resolve) => {
      if (!host || typeof host !== 'string') {
        return resolve({ success: false, error: 'Host inválido' });
      }

      const sanitizedHost = sanitizeHostArg(host);
      if (!sanitizedHost) {
        return resolve({ success: false, error: 'Host inválido' });
      }

      count = clampInt(count, 1, 100, 4);
      timeout = clampInt(timeout, 1, 60, 5);

      const invocation = buildPingInvocation({
        platform: this.platform,
        host: sanitizedHost,
        count,
        timeout,
        options: opts,
        interfaces: os.networkInterfaces()
      });
      if (invocation.error) {
        return resolve({ success: false, error: invocation.error });
      }
      const { command, args } = invocation;
      const interval = clampFloat(opts.interval, 0.2, 60, null);

      // Verificar disponibilidad del comando ping
      const pingCmd = this._getCommand('ping');
      const isAvailable = await this._isCommandAvailable(pingCmd);
      
      if (!isAvailable) {
        return resolve({ 
          success: false, 
          error: `El comando 'ping' no está disponible en esta plataforma (${this.platform}). Por favor, instálalo o usa una alternativa.` 
        });
      }

      if (command === 'ping6' && !(await this._isCommandAvailable('ping6'))) {
        return resolve({ success: false, error: `El comando 'ping6' no está disponible en esta plataforma (${this.platform}).` });
      }

      if (isAborted(signal)) return resolve(cancelledResult());

      // Con intervalo, la duración total crece: (count-1)*interval + timeout
      const perPing = interval && this.platform !== 'win32' ? Math.max(timeout, interval) : timeout;

      const startTime = Date.now();
      const results = {
        success: false,
        host: sanitizedHost,
        sent: count,
        received: 0,
        lost: 0,
        lossPercent: 100,
        times: [],
        min: null,
        max: null,
        avg: null,
        rawOutput: '',
        error: null,
        commandLine: invocation.commandLine,
        ignored: invocation.ignored
      };

      const child = spawn(command, args, { timeout: (perPing * count + 5) * 1000 });
      let output = '';
      let errorOutput = '';
      let settled = false;
      let safetyTimer = null;
      let offAbort = () => {};
      const settle = (value) => {
        if (settled) return;
        settled = true;
        if (safetyTimer) clearTimeout(safetyTimer);
        offAbort();
        resolve(value);
      };

      offAbort = onAbort(signal, () => {
        try { child.kill(); } catch { /* ignore */ }
        results.rawOutput = output;
        results.duration = Date.now() - startTime;
        settle(cancelledResult(results));
      });

      child.stdout.on('data', (data) => {
        const dataStr = data.toString();
        output += dataStr;
        // Enviar actualización en tiempo real si hay callback
        if (onProgress && typeof onProgress === 'function') {
          onProgress(dataStr);
        }
      });

      child.stderr.on('data', (data) => {
        const dataStr = data.toString();
        errorOutput += dataStr;
        // Enviar actualización en tiempo real si hay callback
        if (onProgress && typeof onProgress === 'function') {
          onProgress(dataStr);
        }
      });

      child.on('close', (code) => {
        results.rawOutput = output;
        results.duration = Date.now() - startTime;

        // Parse output based on platform
        if (this.platform === 'win32') {
          // Windows ping output parsing - múltiples formatos posibles
          // Formato 1: tiempo=XXms o time=XXms
          // Formato 2: tiempo<XXms o time<XXms
          const timePatterns = [
            /tiempo[=<](\d+)\s*ms/gi,
            /time[=<](\d+)\s*ms/gi,
            /(\d+)\s*ms\s*TTL/gi,
            /TTL[=\s]+(\d+).*?(\d+)\s*ms/gi
          ];
          
          for (const pattern of timePatterns) {
            const matches = output.match(pattern);
            if (matches && matches.length > 0) {
              results.times = matches.map(m => {
                const numMatch = m.match(/\d+/);
                return numMatch ? parseInt(numMatch[0]) : null;
              }).filter(t => t !== null);
              if (results.times.length > 0) {
                results.received = results.times.length;
                break;
              }
            }
          }

          // Estadísticas de Windows
          // Buscar "Paquetes: enviados = X, recibidos = Y, perdidos = Z"
          const statsPatterns = [
            /Paquetes[:\s]+enviados\s*=\s*(\d+)[,\s]+recibidos\s*=\s*(\d+)[,\s]+perdidos\s*=\s*(\d+)/i,
            /Packets[:\s]+Sent\s*=\s*(\d+)[,\s]+Received\s*=\s*(\d+)[,\s]+Lost\s*=\s*(\d+)/i,
            /(\d+)\s*enviados[,\s]+(\d+)\s*recibidos/i,
            /(\d+)\s*sent[,\s]+(\d+)\s*received/i
          ];

          for (const pattern of statsPatterns) {
            const match = output.match(pattern);
            if (match) {
              results.sent = parseInt(match[1]) || results.sent;
              results.received = parseInt(match[2]) || results.received;
              if (match[3]) {
                results.lost = parseInt(match[3]);
              }
              break;
            }
          }

          // Tiempo promedio
          const avgPatterns = [
            /Media\s*=\s*(\d+)\s*ms/i,
            /Average\s*=\s*(\d+)\s*ms/i,
            /Tiempo\s+promedio[:\s]+(\d+)\s*ms/i
          ];

          for (const pattern of avgPatterns) {
            const match = output.match(pattern);
            if (match) {
              results.avg = parseInt(match[1]);
              break;
            }
          }

          // Si no encontramos estadísticas, calcular desde los tiempos
          if (results.times.length > 0 && results.received === 0) {
            results.received = results.times.length;
          }
        } else {
          // Linux/macOS ping output parsing
          // macOS puede usar formato diferente: "time=XX.XXX ms" o "time<XX ms"
          const timePatterns = [
            /(?:time|tiempo)[=<](\d+\.?\d*)\s*ms/gi,
            /time[=<](\d+\.?\d*)\s*ms/gi
          ];
          
          for (const pattern of timePatterns) {
            const matches = output.match(pattern);
            if (matches && matches.length > 0) {
              results.times = matches.map(m => {
                const numMatch = m.match(/[\d.]+/);
                return numMatch ? parseFloat(numMatch[0]) : null;
              }).filter(t => t !== null);
              if (results.times.length > 0) {
                results.received = results.times.length;
                break;
              }
            }
          }

          // Estadísticas de paquetes
          const statsPatterns = [
            /(\d+)\s*packets?\s*transmitted[,\s]+(\d+)\s*(?:packets?\s*)?received/i,
            /(\d+)\s*packets?\s*transmitted[,\s]+(\d+)\s*received/i,
            /(\d+)\s*transmitted[,\s]+(\d+)\s*received/i,
            /(\d+)\s*paquetes?\s*transmitidos[,\s]+(\d+)\s*recibidos/i
          ];

          for (const pattern of statsPatterns) {
            const match = output.match(pattern);
            if (match) {
              results.sent = parseInt(match[1]);
              results.received = parseInt(match[2]);
              break;
            }
          }

          // RTT statistics (Linux y algunos macOS)
          const rttPatterns = [
            /rtt\s+min\/avg\/max\/\w+\s*=\s*([\d.]+)\/([\d.]+)\/([\d.]+)/i,
            /round-trip\s+min\/avg\/max\s*=\s*([\d.]+)\/([\d.]+)\/([\d.]+)/i,
            /min\/avg\/max\s*=\s*([\d.]+)\/([\d.]+)\/([\d.]+)/i
          ];

          for (const pattern of rttPatterns) {
            const rttMatch = output.match(pattern);
            if (rttMatch) {
              results.min = parseFloat(rttMatch[1]);
              results.avg = parseFloat(rttMatch[2]);
              results.max = parseFloat(rttMatch[3]);
              break;
            }
          }
        }

        // Calculate statistics
        if (results.times.length > 0) {
          results.min = results.min || Math.min(...results.times);
          results.max = results.max || Math.max(...results.times);
          results.avg = results.avg || (results.times.reduce((a, b) => a + b, 0) / results.times.length);
        }

        results.lost = results.sent - results.received;
        results.lossPercent = results.sent > 0 ? Math.round((results.lost / results.sent) * 100) : 100;
        results.success = results.received > 0;

        if (errorOutput && !results.success) {
          results.error = errorOutput.trim();
        }

        settle(results);
      });

      child.on('error', (err) => {
        console.error('[NetworkToolsService] Error en ping:', err);
        if (err.code === 'ENOENT') {
          results.error = `El comando 'ping' no se encontró. Por favor, asegúrate de que está instalado y disponible en tu PATH.`;
        } else {
          results.error = err.message || 'Error ejecutando ping';
        }
        results.success = false;
        settle(results);
      });

      // Timeout de seguridad
      safetyTimer = setTimeout(() => {
        if (child && !child.killed) {
          child.kill();
          if (!results.rawOutput) {
            results.error = 'Timeout: El comando ping excedió el tiempo máximo';
            results.success = false;
            settle(results);
          }
        }
      }, (perPing * count + 10) * 1000);
    });
  };


  /**
   * Scan ports on a host
   * @param {string} host - Host to scan
   * @param {string|Array} ports - Ports to scan (e.g., "80,443" or "1-1024" or [80, 443])
   * @param {number} timeout - Timeout per port in ms (default: 2000)
   * @returns {Promise<Object>} Scan results
   */
methods.portScan = async function(host, ports = '1-1024', timeout = 2000, onProgress = null, options = null) {
    const opts = options && typeof options === 'object' ? options : {};
    const signal = getSignal(opts);
    if (isAborted(signal)) return cancelledResult();

    if (!host || typeof host !== 'string') {
      return { success: false, error: 'Host inválido' };
    }

    const sanitizedHost = host.trim();
    if (!sanitizedHost) {
      return { success: false, error: 'Host inválido' };
    }
    const portList = this._parsePorts(ports);

    if (portList.length === 0) {
      return { success: false, error: 'Lista de puertos inválida' };
    }

    if (portList.length > 65535) {
      return { success: false, error: 'Demasiados puertos (máximo 65535)' };
    }

    timeout = clampInt(timeout, 50, 60000, 2000);
    const concurrency = clampInt(opts.concurrency, 1, 500, 100); // puertos simultáneos (def 100)
    const grabBanner = toBool(opts.grabBanner, false);
    const includeClosed = toBool(opts.includeClosed, false);
    const delayMs = clampScanDelay(opts.delayMs);
    const bannerTimeout = clampBannerTimeout(opts.bannerTimeout);
    const tlsProbe = toBool(opts.tlsProbe, false);
    const ipVersion = Number(opts.ipVersion) === 6 ? 6 : (Number(opts.ipVersion) === 4 ? 4 : null);

    let scanHost = sanitizedHost;
    let scanFamily = net.isIP(sanitizedHost) || null;
    let servername = net.isIP(sanitizedHost) ? undefined : sanitizedHost;
    if (ipVersion && scanFamily && scanFamily !== ipVersion) {
      return { success: false, error: 'La dirección no coincide con la familia IP elegida' };
    }
    if (!scanFamily) {
      try {
        const looked = await dns.lookup(sanitizedHost, ipVersion ? { family: ipVersion } : {});
        scanHost = looked.address;
        scanFamily = looked.family;
      } catch (err) {
        return { success: false, error: err?.message || 'No se pudo resolver el host' };
      }
    } else if (ipVersion) {
      scanFamily = ipVersion;
    }

    let localAddress = null;
    if (opts.localAddress) {
      const bind = resolveLocalBind(opts.localAddress, os.networkInterfaces(), scanFamily);
      if (bind.error) return { success: false, error: bind.error };
      localAddress = bind.address;
    }
    const scanExtra = { grabBanner, signal, bannerTimeout, tlsProbe, localAddress, family: scanFamily, servername };

    const results = {
      success: true,
      host: sanitizedHost,
      totalPorts: portList.length,
      openPorts: [],
      closedPorts: [],
      filteredPorts: [],
      scanTime: 0
    };

    const startTime = Date.now();
    const total = portList.length;
    const outcomes = new Array(total);
    let nextIndex = 0;
    let scannedCount = 0;
    let lastPercent = -1;

    // Pool de workers: progreso suave y parada inmediata al abortar
    const worker = async () => {
      while (!isAborted(signal)) {
        const idx = nextIndex++;
        if (idx >= total) return;
        const port = portList[idx];
        const result = await this._scanPort(scanHost, port, timeout, scanExtra);
        if (delayMs > 0 && !isAborted(signal)) await sleep(delayMs, signal);
        if (isAborted(signal)) return;

        outcomes[idx] = result;
        scannedCount++;
        const percent = Math.floor((scannedCount / total) * 100);

        if (result.status === 'open') {
          const bannerLine = result.banner ? ` · ${String(result.banner).split('\n')[0].slice(0, 80)}` : '';
          emitProgress(onProgress, {
            message: `✓ Puerto ${port} (${this._getServiceName(port)}) - ABIERTO${bannerLine}\n`,
            percent,
            stage: 'scan'
          });
          lastPercent = percent;
        } else if (percent !== lastPercent) {
          emitProgress(onProgress, {
            message: `Escaneando puertos... (${scannedCount}/${total})\n`,
            percent,
            stage: 'scan'
          });
          lastPercent = percent;
        }
      }
    };

    const workers = [];
    for (let i = 0; i < Math.min(concurrency, total); i++) workers.push(worker());
    await Promise.all(workers);

    if (isAborted(signal)) {
      results.scanTime = Date.now() - startTime;
      return cancelledResult(results);
    }

    const allPorts = [];
    portList.forEach((port, index) => {
      const result = outcomes[index] || { status: 'filtered' };
      const service = this._getServiceName(port);
      if (result.status === 'open') {
        const entry = { port, service };
        if (grabBanner || result.tls) entry.banner = result.banner || null;
        if (result.tls) entry.tls = result.tls;
        results.openPorts.push(entry);
      } else if (result.status === 'closed') {
        results.closedPorts.push(port);
      } else {
        results.filteredPorts.push(port);
      }
      if (includeClosed) {
        const row = { port, service, state: result.status };
        if (result.banner) row.banner = result.banner;
        if (result.tls) row.tls = result.tls;
        allPorts.push(row);
      }
    });

    results.closedCount = results.closedPorts.length;
    results.filteredCount = results.filteredPorts.length;
    results.totalScanned = scannedCount;
    if (includeClosed) results.allPorts = allPorts;

    results.scanTime = Date.now() - startTime;
    
    // Mensaje final
    emitProgress(onProgress, {
      message: `\nEscaneo completado: ${results.openPorts.length} puertos abiertos de ${portList.length} escaneados (${results.scanTime}ms)\n`,
      percent: 100,
      stage: 'done'
    });
    
    return results;
  };



  /**
   * Scan a single port
   * @private
   */
methods._scanPort = function(host, port, timeout, extra = null) {
    const grabBanner = !!(extra && extra.grabBanner);
    const signal = getSignal(extra);
    const tlsProbe = !!(extra && extra.tlsProbe);
    const bannerTimeout = clampBannerTimeout(extra && extra.bannerTimeout);
    const localAddress = extra && extra.localAddress ? extra.localAddress : undefined;
    const family = extra && extra.family ? extra.family : undefined;
    // Puertos que hablan TLS: no tiene sentido sondear con texto plano
    const tlsPorts = new Set([443, 465, 636, 993, 995, 8443]);
    const httpPorts = new Set([80, 8000, 8008, 8080, 8888]);

    if (tlsProbe && tlsPorts.has(port)) {
      return this._probeTlsPort(host, port, timeout, extra);
    }

    return new Promise((resolve) => {
      if (isAborted(signal)) return resolve({ status: 'filtered', aborted: true });

      const socket = new net.Socket();
      let status = 'filtered';
      let banner = '';
      let probeTimer = null;
      let endTimer = null;
      let settleTimer = null;
      let offAbort = () => {};

      const clearTimers = () => {
        if (probeTimer) clearTimeout(probeTimer);
        if (endTimer) clearTimeout(endTimer);
        if (settleTimer) clearTimeout(settleTimer);
        probeTimer = endTimer = settleTimer = null;
      };

      socket.setTimeout(timeout);

      socket.on('connect', () => {
        status = 'open';
        if (!grabBanner) {
          socket.destroy();
          return;
        }

        // Modo banner: se desactiva el timeout de conexión y se espera datos del servicio
        socket.setTimeout(0);
        endTimer = setTimeout(() => socket.destroy(), bannerTimeout);

        if (httpPorts.has(port)) {
          try { socket.write(`HEAD / HTTP/1.0\r\nHost: ${String(host).replace(/[\r\n]/g, '')}\r\n\r\n`); } catch { /* ignore */ }
        } else if (!tlsPorts.has(port)) {
          // Si el servicio no habla primero, un CRLF suele provocar respuesta
          probeTimer = setTimeout(() => {
            if (!banner) {
              try { socket.write('\r\n'); } catch { /* ignore */ }
            }
          }, 700);
        }
      });

      socket.on('data', (data) => {
        if (!grabBanner) return;
        banner += data.toString('utf8');
        if (banner.length >= 1024) {
          socket.destroy();
          return;
        }
        if (!settleTimer) {
          settleTimer = setTimeout(() => socket.destroy(), 150);
        }
      });

      socket.on('timeout', () => {
        status = 'filtered';
        socket.destroy();
      });

      socket.on('error', (err) => {
        if (status === 'open') {
          // Puerto abierto que cierra/resetea la conexión durante la lectura del banner
        } else if (err.code === 'ECONNREFUSED') {
          status = 'closed';
        } else {
          status = 'filtered';
        }
        socket.destroy();
      });

      socket.on('close', () => {
        clearTimers();
        offAbort();
        if (!grabBanner) return resolve({ status });
        const clean = banner
          .replace(/\r/g, '')
          .replace(/[^\x20-\x7E\n\t]/g, '.')
          .trim()
          .slice(0, 256);
        resolve({ status, banner: status === 'open' && clean ? clean : null });
      });

      offAbort = onAbort(signal, () => socket.destroy());

      try {
        socket.connect({ port, host, localAddress, family });
      } catch {
        socket.destroy();
      }
    });
  };


  /**
   * Handshake TLS solo para leer protocolo y emisor. Sin suites a medida.
   * @private
   */
methods._probeTlsPort = function(host, port, timeout, extra = null) {
    const signal = getSignal(extra);
    const localAddress = extra && extra.localAddress ? extra.localAddress : undefined;
    const family = extra && extra.family ? extra.family : undefined;
    const servername = extra && extra.servername ? extra.servername : (net.isIP(host) ? undefined : host);
    const bannerTimeout = clampBannerTimeout(extra && extra.bannerTimeout);

    const formatIssuer = (issuer) => {
      if (!issuer || typeof issuer !== 'object') return null;
      const text = Object.entries(issuer).map(([k, v]) => `${k}=${v}`).join(', ');
      return text ? text.slice(0, 180) : null;
    };

    return new Promise((resolve) => {
      if (isAborted(signal)) return resolve({ status: 'filtered', aborted: true });
      let settled = false;
      let socket = null;
      let offAbort = () => {};
      const finish = (status, tlsInfo) => {
        if (settled) return;
        settled = true;
        offAbort();
        try { if (socket) socket.destroy(); } catch { /* ignore */ }
        const banner = tlsInfo
          ? [`TLS ${tlsInfo.protocol || ''}`.trim(), tlsInfo.issuer].filter(Boolean).join(' · ')
          : null;
        resolve({ status, banner, tls: tlsInfo || null });
      };

      try {
        socket = tls.connect({
          host,
          port,
          servername,
          rejectUnauthorized: false,
          timeout: Math.max(timeout, bannerTimeout),
          localAddress,
          family
        });
      } catch {
        return finish('filtered', null);
      }

      offAbort = onAbort(signal, () => finish('filtered', null));

      socket.on('secureConnect', () => {
        let tlsInfo = null;
        try {
          const cert = socket.getPeerCertificate() || {};
          tlsInfo = {
            protocol: socket.getProtocol() || null,
            issuer: formatIssuer(cert.issuer)
          };
        } catch { /* ignore */ }
        finish('open', tlsInfo);
      });

      socket.on('timeout', () => finish('filtered', null));
      socket.on('error', (err) => {
        if (err && err.code === 'ECONNREFUSED') return finish('closed', null);
        const msg = String(err && err.message || '');
        if (err && (err.code === 'EPROTO' || /certificate|alert|ssl|tls/i.test(msg))) {
          return finish('open', null);
        }
        finish('filtered', null);
      });
    });
  };



  /**
   * Parse port specification into array
   * @private
   */
methods._parsePorts = function(ports) {
    if (Array.isArray(ports)) {
      return ports.filter(p => p >= 1 && p <= 65535);
    }

    const result = [];
    const parts = String(ports).split(',');

    for (const part of parts) {
      const trimmed = part.trim();
      if (trimmed.includes('-')) {
        const [start, end] = trimmed.split('-').map(n => parseInt(n.trim()));
        if (!isNaN(start) && !isNaN(end) && start <= end) {
          for (let i = start; i <= Math.min(end, 65535); i++) {
            if (i >= 1) result.push(i);
          }
        }
      } else {
        const port = parseInt(trimmed);
        if (!isNaN(port) && port >= 1 && port <= 65535) {
          result.push(port);
        }
      }
    }

    return [...new Set(result)].sort((a, b) => a - b);
  };


  /**
   * Get common service name for a port
   * @private
   */
methods._getServiceName = function(port) {
    const services = {
      20: 'FTP-DATA', 21: 'FTP', 22: 'SSH', 23: 'Telnet', 25: 'SMTP',
      53: 'DNS', 67: 'DHCP', 68: 'DHCP', 69: 'TFTP', 80: 'HTTP',
      110: 'POP3', 119: 'NNTP', 123: 'NTP', 135: 'RPC', 137: 'NetBIOS',
      138: 'NetBIOS', 139: 'NetBIOS', 143: 'IMAP', 161: 'SNMP',
      162: 'SNMP-Trap', 389: 'LDAP', 443: 'HTTPS', 445: 'SMB',
      465: 'SMTPS', 514: 'Syslog', 587: 'SMTP', 636: 'LDAPS',
      993: 'IMAPS', 995: 'POP3S', 1433: 'MSSQL', 1521: 'Oracle',
      3306: 'MySQL', 3389: 'RDP', 5432: 'PostgreSQL', 5900: 'VNC',
      6379: 'Redis', 8080: 'HTTP-Proxy', 8443: 'HTTPS-Alt',
      27017: 'MongoDB', 11211: 'Memcached'
    };
    return services[port] || 'Unknown';
  };


  /**
   * DNS Lookup
   * @param {string} domain - Domain to lookup
   * @param {string} type - Record type (A, AAAA, MX, TXT, NS, SOA, CNAME, SRV)
   * @returns {Promise<Object>} DNS results
   */
methods.dnsLookup = async function(domain, type = 'A', options = null) {
    const opts = options && typeof options === 'object' ? options : {};
    const signal = getSignal(opts);
    if (isAborted(signal)) return cancelledResult();

    if (!domain || typeof domain !== 'string') {
      return { success: false, error: 'Dominio inválido' };
    }

    const sanitizedDomain = domain.trim().toLowerCase();
    const recordType = String(type || 'A').toUpperCase();
    const results = {
      success: false,
      domain: sanitizedDomain,
      type: recordType,
      records: [],
      ttl: null,
      queryTime: 0
    };

    const supported = ['A', 'AAAA', 'MX', 'TXT', 'NS', 'SOA', 'CNAME', 'SRV', 'CAA', 'PTR', 'ALL'];
    if (!supported.includes(recordType)) {
      return { success: false, error: `Tipo de registro no soportado: ${type}` };
    }

    const ctx = buildDnsContext(opts);
    if (ctx.error) return { success: false, error: ctx.error };
    results.resolver = ctx.label;

    const guard = ctx.guard(signal);
    const startTime = Date.now();

    try {
      const runType = async (t) => {
        if (ctx.doh) {
          return this._dohRecords(ctx.doh, sanitizedDomain, t, ctx.timeout, signal, results);
        }
        return resolveSystemRecords(ctx.impl, sanitizedDomain, t);
      };

      if (recordType === 'ALL') {
        // Get all record types
        const allRecords = [];
        for (const t of ['A', 'AAAA', 'MX', 'NS', 'TXT']) {
          if (isAborted(signal)) break;
          try {
            allRecords.push(...await guard(runType(t)));
          } catch (e) {
            if (isAborted(signal)) break;
          }
        }
        results.records = allRecords;
      } else {
        results.records = await guard(runType(recordType));
      }

      if (isAborted(signal)) {
        ctx.dispose();
        return cancelledResult(results);
      }

      results.success = results.records.length > 0;
      results.queryTime = Date.now() - startTime;

      if (!results.success) {
        results.error = 'No se encontraron registros';
      }

    } catch (err) {
      if (isAborted(signal)) {
        ctx.dispose();
        return cancelledResult(results);
      }
      results.error = err.message || 'Error en la consulta DNS';
      results.queryTime = Date.now() - startTime;
    }

    ctx.dispose();
    return results;
  };


  /**
   * Consulta DNS-over-HTTPS (JSON, application/dns-json)
   * @private
   */
methods._dohQuery = function(provider, name, typeName, timeoutMs, signal) {
    return new Promise((resolve, reject) => {
      const endpoint = DOH_ENDPOINTS[provider];
      if (!endpoint) return reject(new Error(`Proveedor DoH no soportado: ${provider}`));
      if (isAborted(signal)) return reject(Object.assign(new Error('Operación cancelada'), { code: 'ABORT_ERR' }));

      const url = new URL(endpoint);
      url.searchParams.set('name', name);
      url.searchParams.set('type', typeName);

      let settled = false;
      let offAbort = () => {};
      const done = (fn, value) => {
        if (settled) return;
        settled = true;
        offAbort();
        fn(value);
      };

      const req = https.request(url, {
        method: 'GET',
        headers: { 'Accept': 'application/dns-json', 'User-Agent': 'NodeTerm-NetworkTools/1.0' },
        timeout: timeoutMs,
        agent: false
      }, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
          if (body.length > 1024 * 1024) {
            req.destroy(new Error('Respuesta DoH demasiado grande'));
          }
        });
        res.on('end', () => {
          if (res.statusCode !== 200) {
            return done(reject, new Error(`DoH ${provider}: HTTP ${res.statusCode}`));
          }
          try {
            done(resolve, JSON.parse(body));
          } catch {
            done(reject, new Error(`DoH ${provider}: respuesta JSON inválida`));
          }
        });
        res.on('error', (err) => done(reject, err));
      });

      req.on('timeout', () => req.destroy(Object.assign(new Error(`DoH ${provider}: timeout`), { code: 'ETIMEOUT' })));
      req.on('error', (err) => done(reject, err));
      offAbort = onAbort(signal, () => {
        req.destroy();
        done(reject, Object.assign(new Error('Operación cancelada'), { code: 'ABORT_ERR' }));
      });
      req.end();
    });
  };


  /**
   * Resuelve un tipo de registro vía DoH y lo normaliza al formato de dnsLookup
   * @private
   */
methods._dohRecords = async function(provider, name, type, timeoutMs, signal, results) {
    const code = DNS_TYPE_CODES[type];
    let queryName = name;
    if (type === 'PTR' && net.isIP(name)) {
      queryName = ipToArpa(name);
    }

    const response = await this._dohQuery(provider, queryName, type, timeoutMs, signal);
    const status = response && typeof response.Status === 'number' ? response.Status : 0;
    if (status === 3) {
      throw Object.assign(new Error(`DoH ${provider}: NXDOMAIN (${name})`), { code: 'ENOTFOUND' });
    }
    if (status !== 0) {
      throw new Error(`DoH ${provider}: error DNS (RCODE ${status})`);
    }

    const answers = Array.isArray(response.Answer) ? response.Answer.filter(a => a && a.type === code) : [];
    if (results && results.ttl === null && answers.length > 0 && typeof answers[0].TTL === 'number') {
      results.ttl = answers[0].TTL;
    }

    const stripDot = (s) => String(s || '').replace(/\.$/, '');
    const out = [];
    for (const answer of answers) {
      const data = String(answer.data === undefined ? '' : answer.data).trim();
      switch (type) {
        case 'A':
        case 'AAAA':
          out.push({ type, value: data });
          break;
        case 'NS':
        case 'CNAME':
        case 'PTR':
          out.push({ type, value: stripDot(data) });
          break;
        case 'MX': {
          const m = data.match(/^(\d+)\s+(\S+)$/);
          if (m) out.push({ type: 'MX', priority: parseInt(m[1], 10), value: stripDot(m[2]) });
          break;
        }
        case 'TXT': {
          const parts = [];
          const re = /"((?:[^"\\]|\\.)*)"/g;
          let m;
          while ((m = re.exec(data)) !== null) parts.push(m[1].replace(/\\(.)/g, '$1'));
          out.push({ type: 'TXT', value: parts.length > 0 ? parts.join(' ') : data });
          break;
        }
        case 'SOA': {
          const p = data.split(/\s+/);
          if (p.length >= 7) {
            out.push({
              type: 'SOA',
              nsname: stripDot(p[0]),
              hostmaster: stripDot(p[1]),
              serial: parseInt(p[2], 10),
              refresh: parseInt(p[3], 10),
              retry: parseInt(p[4], 10),
              expire: parseInt(p[5], 10),
              minttl: parseInt(p[6], 10)
            });
          }
          break;
        }
        case 'SRV': {
          const m = data.match(/^(\d+)\s+(\d+)\s+(\d+)\s+(\S+)$/);
          if (m) {
            out.push({
              type: 'SRV',
              priority: parseInt(m[1], 10),
              weight: parseInt(m[2], 10),
              port: parseInt(m[3], 10),
              value: stripDot(m[4])
            });
          }
          break;
        }
        case 'CAA': {
          const caa = parseCaaData(data);
          if (caa) out.push({ type: 'CAA', flags: caa.flags, tag: caa.tag, value: caa.value });
          break;
        }
        default:
          break;
      }
    }
    return out;
  };


  /**
   * Reverse DNS lookup
   * @param {string} ip - IP address
   * @param {Object} [options] - { signal, resolver, timeout }
   * @returns {Promise<Object>} Reverse DNS results
   */
methods.reverseDns = async function(ip, options = null) {
    const opts = options && typeof options === 'object' ? options : {};
    const signal = getSignal(opts);
    if (isAborted(signal)) return cancelledResult();

    if (!ip || typeof ip !== 'string') {
      return { success: false, error: 'IP inválida' };
    }

    const sanitizedIp = ip.trim();
    const results = {
      success: false,
      ip: sanitizedIp,
      hostnames: [],
      queryTime: 0
    };

    // reverse-dns solo admite resolver y timeout (sin DoH ni tries)
    const ctx = buildDnsContext({ resolver: opts.resolver, timeout: opts.timeout });
    if (ctx.error) return { success: false, error: ctx.error };
    if (ctx.custom) results.resolver = ctx.label;

    const guard = ctx.guard(signal);
    const startTime = Date.now();

    try {
      const hostnames = await guard(ctx.impl.reverse(sanitizedIp));
      if (isAborted(signal)) {
        ctx.dispose();
        return cancelledResult(results);
      }
      results.hostnames = hostnames;
      results.success = hostnames.length > 0;
      results.queryTime = Date.now() - startTime;

      if (!results.success) {
        results.error = 'No se encontró nombre de host';
      }
    } catch (err) {
      if (isAborted(signal)) {
        ctx.dispose();
        return cancelledResult(results);
      }
      results.error = err.message || 'Error en la consulta DNS inversa';
      results.queryTime = Date.now() - startTime;
    }

    ctx.dispose();
    return results;
  };



  /**
   * Check SSL/TLS certificate with comprehensive protocol and cipher testing
   * @param {string} host - Host to check
   * @param {number} port - Port (default: 443)
   * @returns {Promise<Object>} SSL certificate info
   */
methods.sslCheck = async function(host, port = 443, options = null) {
    const opts = options && typeof options === 'object' ? options : {};
    const signal = getSignal(opts);
    if (isAborted(signal)) return cancelledResult();

    if (!host || typeof host !== 'string') {
      return { success: false, error: 'Host inválido' };
    }

    const parsedTarget = sslCertAnalyzer.parseSslTarget(host, port);
    const sanitizedHost = parsedTarget.host;
    let targetPort = parsedTarget.port;

    // Opciones avanzadas
    const starttlsRaw = typeof opts.starttls === 'string' ? opts.starttls.trim().toLowerCase() : '';
    const starttls = ['smtp', 'imap', 'ftp', 'pop3'].includes(starttlsRaw) ? starttlsRaw : null;
    if (starttlsRaw && !starttls && !['none', 'null', 'false'].includes(starttlsRaw)) {
      return { success: false, error: `Protocolo STARTTLS no soportado: ${opts.starttls}` };
    }
    if (starttls && targetPort === 443) {
      // 443 es el puerto por defecto de TLS directo: usar el puerto estándar del protocolo
      targetPort = { smtp: 587, imap: 143, ftp: 21, pop3: 110 }[starttls];
    }
    if (!Number.isInteger(targetPort) || targetPort < 1 || targetPort > 65535) {
      return { success: false, error: 'Puerto inválido' };
    }

    let customServername = null;
    if (typeof opts.servername === 'string' && opts.servername.trim()) {
      customServername = opts.servername.trim();
      if (customServername.length > 253 || !/^[A-Za-z0-9._-]+$/.test(customServername)) {
        return { success: false, error: 'Servername (SNI) inválido' };
      }
    }
    // Node no admite IPs como SNI
    const servername = customServername || (net.isIP(sanitizedHost) ? undefined : sanitizedHost);
    const certHostname = customServername || sanitizedHost;
    const verify = toBool(opts.verify, false);
    const customTimeout = clampInt(opts.timeout, 1000, 60000, null);
    const mainTimeout = customTimeout === null ? 10000 : customTimeout;
    const protocolTimeout = customTimeout === null ? 5000 : customTimeout;

    const results = {
      success: false,
      host: sanitizedHost,
      port: targetPort,
      certificate: null,
      chain: [],
      trust: null,
      supportedProtocols: [],
      testedProtocols: [],
      ciphers: [],
      security: {
        hasWeakProtocols: false,
        hasWeakCiphers: false,
        recommendations: [],
        score: 0,
        grade: 'F',
        breakdown: { protocol: 0, key: 0, cipher: 0 },
        riskLevel: 'ALTO'
      },
      error: null
    };

    // Protocolos a probar (de más antiguo a más moderno)
    // Nota: SSLv3 no está disponible en Node.js moderno. TLSv1.0 y TLSv1.1 pueden estar deshabilitados.
    // Los valores válidos para minVersion/maxVersion en Node.js son: 'TLSv1', 'TLSv1.1', 'TLSv1.2', 'TLSv1.3'
    const protocolsToTest = [
      { name: 'SSLv3', minVersion: null, maxVersion: null, deprecated: true, mayNotBeAvailable: true, skipTest: true },
      { name: 'TLSv1.0', minVersion: 'TLSv1', maxVersion: 'TLSv1', deprecated: true, mayNotBeAvailable: true },
      { name: 'TLSv1.1', minVersion: 'TLSv1.1', maxVersion: 'TLSv1.1', deprecated: true, mayNotBeAvailable: true },
      { name: 'TLSv1.2', minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2', deprecated: false, mayNotBeAvailable: false },
      { name: 'TLSv1.3', minVersion: 'TLSv1.3', maxVersion: 'TLSv1.3', deprecated: false, mayNotBeAvailable: false }
    ];

    // Sockets vivos (para destruirlos al abortar)
    const liveSockets = new Set();
    const offAbort = onAbort(signal, () => {
      for (const s of liveSockets) {
        try { s.destroy(); } catch { /* ignore */ }
      }
      liveSockets.clear();
    });

    /**
     * Negocia STARTTLS en un socket TCP plano (smtp | imap | ftp | pop3)
     */
    const negotiateStarttls = async (raw, proto, timeoutMs) => {
      let buffer = '';
      const waitFor = (isDone) => new Promise((resolve, reject) => {
        let timer = null;
        const cleanup = () => {
          clearTimeout(timer);
          raw.off('data', onData);
          raw.off('error', onError);
          raw.off('close', onClose);
        };
        const check = () => {
          if (isDone(buffer)) {
            cleanup();
            const out = buffer;
            buffer = '';
            resolve(out);
            return true;
          }
          return false;
        };
        const onData = (chunk) => {
          buffer += chunk.toString('latin1');
          if (buffer.length > 65536) {
            cleanup();
            return reject(new Error('Respuesta STARTTLS demasiado larga'));
          }
          check();
        };
        const onError = (err) => { cleanup(); reject(err); };
        const onClose = () => { cleanup(); reject(new Error('Conexión cerrada durante STARTTLS')); };
        timer = setTimeout(() => {
          cleanup();
          reject(Object.assign(new Error('Timeout en negociación STARTTLS'), { isTimeout: true }));
        }, timeoutMs);
        raw.on('data', onData);
        raw.on('error', onError);
        raw.on('close', onClose);
      });

      const lastLine = (b) => {
        if (!/\n$/.test(b)) return null;
        const lines = b.replace(/\r?\n$/, '').split(/\r?\n/);
        return lines[lines.length - 1];
      };
      // Respuesta SMTP/FTP completa: última línea "NNN " (con espacio)
      const numericReplyDone = (b) => {
        const l = lastLine(b);
        return l !== null && /^\d{3}( |$)/.test(l);
      };
      const expectCode = (reply, codes, label) => {
        const l = reply.replace(/\r?\n$/, '').split(/\r?\n/).pop() || '';
        if (!codes.some(c => l.startsWith(c))) {
          throw new Error(`STARTTLS ${label} rechazado: ${l.slice(0, 120) || 'sin respuesta'}`);
        }
      };

      if (proto === 'smtp') {
        expectCode(await waitFor(numericReplyDone), ['220'], 'SMTP (saludo)');
        raw.write('EHLO nodeterm.local\r\n');
        expectCode(await waitFor(numericReplyDone), ['250'], 'SMTP (EHLO)');
        raw.write('STARTTLS\r\n');
        expectCode(await waitFor(numericReplyDone), ['220'], 'SMTP');
      } else if (proto === 'ftp') {
        expectCode(await waitFor(numericReplyDone), ['220'], 'FTP (saludo)');
        raw.write('AUTH TLS\r\n');
        expectCode(await waitFor(numericReplyDone), ['234'], 'FTP');
      } else if (proto === 'imap') {
        const greeting = await waitFor((b) => /\n$/.test(b));
        if (!/^\* (OK|PREAUTH)/i.test(greeting)) throw new Error('Saludo IMAP inesperado');
        raw.write('a001 STARTTLS\r\n');
        const reply = await waitFor((b) => /(^|\n)a001 /i.test(b) && /\n$/.test(b));
        if (!/(^|\n)a001 OK/i.test(reply)) throw new Error('STARTTLS IMAP rechazado');
      } else if (proto === 'pop3') {
        const greeting = await waitFor((b) => /\n$/.test(b));
        if (!/^\+OK/i.test(greeting)) throw new Error('Saludo POP3 inesperado');
        raw.write('STLS\r\n');
        const reply = await waitFor((b) => /\n$/.test(b));
        if (!/^\+OK/i.test(reply)) throw new Error('STARTTLS POP3 rechazado');
      }
    };

    /**
     * Abre una conexión TLS (directa o vía STARTTLS). Resuelve al completar el handshake.
     */
    const openTls = ({ rejectUnauthorized, timeout, minVersion, maxVersion }) => new Promise((resolve, reject) => {
      if (isAborted(signal)) {
        return reject(Object.assign(new Error('Operación cancelada'), { isAbort: true }));
      }

      let settled = false;
      let raw = null;
      let tlsSocket = null;

      const fail = (err) => {
        if (settled) return;
        settled = true;
        for (const s of [raw, tlsSocket]) {
          if (s) { try { s.destroy(); } catch { /* ignore */ } liveSockets.delete(s); }
        }
        reject(err);
      };

      const tlsOptions = {
        rejectUnauthorized,
        timeout
      };
      if (servername) tlsOptions.servername = servername;
      if (minVersion) tlsOptions.minVersion = minVersion;
      if (maxVersion) tlsOptions.maxVersion = maxVersion;

      const startTls = (rawSocket) => {
        const connectOptions = rawSocket
          ? { ...tlsOptions, socket: rawSocket }
          : { ...tlsOptions, host: sanitizedHost, port: targetPort };

        tlsSocket = tls.connect(connectOptions, () => {
          if (settled) return;
          settled = true;
          resolve(tlsSocket);
        });
        liveSockets.add(tlsSocket);
        // Error permanente (también tras resolver) para evitar excepciones no capturadas
        tlsSocket.on('error', (err) => fail(err));
        tlsSocket.on('timeout', () => {
          fail(Object.assign(new Error('Timeout'), { isTimeout: true }));
        });
        // destroy() (p. ej. por abort) no emite 'error': cerrar antes del handshake = fallo
        tlsSocket.on('close', () => {
          liveSockets.delete(tlsSocket);
          fail(new Error('Conexión cerrada antes de completar el handshake TLS'));
        });
      };

      if (!starttls) {
        startTls(null);
        return;
      }

      raw = net.connect({ host: sanitizedHost, port: targetPort });
      liveSockets.add(raw);
      raw.setTimeout(timeout);
      raw.on('timeout', () => fail(Object.assign(new Error('Timeout'), { isTimeout: true })));
      raw.on('error', (err) => fail(err));
      raw.on('close', () => {
        liveSockets.delete(raw);
        fail(new Error('Conexión cerrada durante STARTTLS'));
      });
      raw.once('connect', async () => {
        try {
          raw.setTimeout(0);
          await negotiateStarttls(raw, starttls, timeout);
          if (settled) return;
          startTls(raw);
        } catch (err) {
          fail(err);
        }
      });
    });

    // Función para probar un protocolo específico
    const testProtocol = async (protocolInfo) => {
      // Si el protocolo debe ser omitido (como SSLv3), retornar inmediatamente
      if (protocolInfo.skipTest) {
        return {
          supported: false,
          protocol: protocolInfo.name,
          cipher: null,
          authorized: false,
          error: 'Protocolo no disponible en Node.js (SSLv3 fue removido por seguridad)',
          protocolUnavailable: true
        };
      }

      let socket;
      try {
        socket = await openTls({
          rejectUnauthorized: false,
          timeout: protocolTimeout,
          minVersion: protocolInfo.minVersion,
          maxVersion: protocolInfo.maxVersion
        });
      } catch (err) {
        if (err && err.isTimeout) {
          return {
            supported: false,
            protocol: protocolInfo.name,
            cipher: null,
            authorized: false,
            error: 'Timeout'
          };
        }
        // Error puede significar que el protocolo no está soportado por el servidor,
        // o que Node.js no soporta ese protocolo (especialmente SSLv3, TLSv1.0, TLSv1.1)
        const errorMsg = (err && err.message) || 'Error desconocido';
        const isProtocolUnavailable = protocolInfo.mayNotBeAvailable &&
          (errorMsg.includes('SSL') || errorMsg.includes('protocol') || errorMsg.includes('version'));
        return {
          supported: false,
          protocol: protocolInfo.name,
          cipher: null,
          authorized: false,
          error: isProtocolUnavailable ? 'Protocolo no disponible en Node.js/OpenSSL' : errorMsg,
          protocolUnavailable: isProtocolUnavailable
        };
      }

      try {
        socket.getPeerCertificate(true);
        const protocol = socket.getProtocol();
        const cipher = socket.getCipher();
        return {
          supported: true,
          protocol: protocol,
          cipher: cipher ? {
            name: cipher.name,
            version: cipher.version,
            standardName: cipher.standardName || null
          } : null,
          authorized: socket.authorized,
          error: null
        };
      } catch (err) {
        return {
          supported: true,
          protocol: socket.getProtocol(),
          cipher: null,
          authorized: false,
          error: err.message
        };
      } finally {
        socket.end();
      }
    };

    const runProtocolTests = () => Promise.all(protocolsToTest.map(p => testProtocol(p)));

    const finish = (value) => {
      offAbort();
      liveSockets.clear();
      return value;
    };

    // Primero, hacer una conexión estándar para obtener información del certificado
    let defaultSocket;
    try {
      defaultSocket = await openTls({ rejectUnauthorized: verify, timeout: mainTimeout });
    } catch (err) {
      if (isAborted(signal)) return finish(cancelledResult(results));

      if (err && err.isTimeout) {
        results.error = 'Timeout de conexión';
        return finish(results);
      }

      // Si falla la conexión por defecto, intentar al menos probar protocolos
      results.error = err.message;

      // Probar protocolos de todos modos
      const protocolResults = await runProtocolTests();
      if (isAborted(signal)) return finish(cancelledResult(results));

      for (let i = 0; i < protocolResults.length; i++) {
        const testResult = protocolResults[i];
        const protocolInfo = protocolsToTest[i];

        results.testedProtocols.push({
          name: protocolInfo.name,
          supported: testResult.supported,
          deprecated: protocolInfo.deprecated,
          cipher: testResult.cipher,
          authorized: testResult.authorized,
          error: testResult.error
        });

        if (testResult.supported) {
          results.supportedProtocols.push({
            name: protocolInfo.name,
            deprecated: protocolInfo.deprecated,
            cipher: testResult.cipher,
            authorized: testResult.authorized
          });
          results.success = true; // Al menos un protocolo funciona
        }
      }

      return finish(results);
    }

    try {
      const cert = defaultSocket.getPeerCertificate(true);
      const protocol = defaultSocket.getProtocol();
      const cipher = defaultSocket.getCipher();

      if (cert && cert.subject) {
        results.success = true;

        const analyzed = sslCertAnalyzer.analyzeCertificate(defaultSocket, cert, certHostname);
        results.certificate = analyzed.certificate;
        results.trust = analyzed.trust;
        results.chain = sslCertAnalyzer.buildChain(cert);

        results.protocols = {
          version: protocol,
          cipher: cipher ? cipher.name : null,
          cipherVersion: cipher ? cipher.version : null
        };
      }

      defaultSocket.end();

      // Ahora probar todos los protocolos
      const protocolResults = await runProtocolTests();
      if (isAborted(signal)) return finish(cancelledResult(results));

      // Procesar resultados de protocolos
      for (let i = 0; i < protocolResults.length; i++) {
        const testResult = protocolResults[i];
        const protocolInfo = protocolsToTest[i];

        results.testedProtocols.push({
          name: protocolInfo.name,
          supported: testResult.supported,
          deprecated: protocolInfo.deprecated,
          cipher: testResult.cipher,
          authorized: testResult.authorized,
          error: testResult.error,
          protocolUnavailable: testResult.protocolUnavailable || false
        });

        if (testResult.supported) {
          results.supportedProtocols.push({
            name: protocolInfo.name,
            deprecated: protocolInfo.deprecated,
            cipher: testResult.cipher,
            authorized: testResult.authorized
          });

          // Agregar cipher a la lista si no está duplicado
          if (testResult.cipher && testResult.cipher.name) {
            const existingCipher = results.ciphers.find(c => c.name === testResult.cipher.name);
            if (!existingCipher) {
              results.ciphers.push({
                name: testResult.cipher.name,
                version: testResult.cipher.version,
                protocols: [protocolInfo.name]
              });
            } else {
              existingCipher.protocols.push(protocolInfo.name);
            }
          }

          // Detectar protocolos débiles
          if (protocolInfo.deprecated) {
            results.security.hasWeakProtocols = true;
          }
        }
      }

      const assessment = sslCertAnalyzer.computeSecurityAssessment({
        trust: results.trust,
        daysUntilExpiry: results.certificate ? results.certificate.daysUntilExpiry : 0,
        supportedProtocols: results.supportedProtocols,
        certificate: results.certificate,
        negotiatedCipher: results.protocols && results.protocols.cipher
      });
      results.security.score = assessment.score;
      results.security.grade = assessment.grade;
      results.security.breakdown = assessment.breakdown;
      results.security.riskLevel = assessment.riskLevel;
      results.security.recommendations = sslCertAnalyzer.buildRecommendations({
        trust: results.trust,
        certificate: results.certificate,
        hasWeakProtocols: results.security.hasWeakProtocols,
        supportedProtocols: results.supportedProtocols
      });

      return finish(results);
    } catch (err) {
      results.error = err.message;
      try { defaultSocket.end(); } catch { /* ignore */ }
      return finish(isAborted(signal) ? cancelledResult(results) : results);
    }
  };



  /**
   * WHOIS lookup
   * @param {string} domain - Domain to lookup
   * @param {Function} onProgress - Callback para actualizaciones en tiempo real (data: string)
   * @returns {Promise<Object>} WHOIS results
   */
methods.whois = async function(domain, onProgress = null, options = null) {
    const opts = options && typeof options === 'object' ? options : {};
    const signal = getSignal(opts);
    if (isAborted(signal)) return cancelledResult();

    if (!domain || typeof domain !== 'string') {
      return { success: false, error: 'Dominio inválido' };
    }

    const sanitizedDomain = domain.trim().toLowerCase().replace(/[;&|`$]/g, '');
    if (
      !sanitizedDomain ||
      sanitizedDomain.length > 255 ||
      sanitizedDomain.startsWith('-') ||
      sanitizedDomain.startsWith('/') ||
      /[\s\u0000-\u001f\u007f"'\\<>(){}*?!#]/.test(sanitizedDomain)
    ) {
      return { success: false, error: 'Dominio inválido' };
    }

    // Opciones avanzadas
    let server = null;
    if (typeof opts.server === 'string' && opts.server.trim()) {
      server = opts.server.trim().toLowerCase();
      if (!isSafeHostname(server)) {
        return { success: false, error: 'Servidor WHOIS inválido' };
      }
    }
    const followReferral = toBool(opts.followReferral, true);

    const results = {
      success: false,
      domain: sanitizedDomain,
      rawData: '',
      parsed: {},
      error: null
    };

    // Sin seguir referral: consulta directa por TCP/43 al registro (o al servidor indicado)
    if (!followReferral) {
      try {
        let target = server;
        if (!target) {
          const tld = sanitizedDomain.split('.').pop();
          emitProgress(onProgress, `Buscando servidor WHOIS para .${tld} (whois.iana.org)...\n`);
          const iana = await this._whoisRawQuery('whois.iana.org', tld, 15000, signal);
          const m = iana.match(/^(?:whois|refer):\s*(\S+)/im);
          if (!m || !isSafeHostname(m[1].toLowerCase())) {
            results.error = `No se encontró servidor WHOIS para el TLD .${tld}`;
            return results;
          }
          target = m[1].toLowerCase();
        }
        emitProgress(onProgress, `Consultando ${target}...\n`);
        const query = /verisign-grs\.com$/.test(target) ? `domain ${sanitizedDomain}` : sanitizedDomain;
        const output = await this._whoisRawQuery(target, query, 20000, signal);
        if (isAborted(signal)) return cancelledResult(results);
        emitProgress(onProgress, output);
        results.rawData = output;
        if (output.trim()) {
          results.success = true;
          results.parsed = this._parseWhois(output);
        } else {
          results.error = 'No se pudo obtener información WHOIS';
        }
      } catch (err) {
        if (isAborted(signal)) return cancelledResult(results);
        results.error = err.message || 'Error consultando WHOIS';
      }
      return results;
    }

    return new Promise(async (resolve) => {
      // Verificar disponibilidad del comando whois
      const whoisCmd = this._getCommand('whois');
      const isAvailable = await this._isCommandAvailable(whoisCmd);
      
      if (!isAvailable) {
        return resolve({ 
          success: false, 
          error: `El comando 'whois' no está disponible en esta plataforma (${this.platform}). Por favor, instálalo:\n\n` +
                 `- Windows: Descarga desde https://docs.microsoft.com/en-us/sysinternals/downloads/whois\n` +
                 `- macOS: brew install whois\n` +
                 `- Linux: sudo apt-get install whois (Debian/Ubuntu) o sudo yum install whois (RHEL/CentOS)`
        });
      }

      if (isAborted(signal)) return resolve(cancelledResult(results));

      const command = whoisCmd;
      let args;
      if (!server) {
        args = [sanitizedDomain];
      } else if (this.platform === 'win32') {
        // Sysinternals whois: whois [-v] dominio [servidor]
        args = [sanitizedDomain, server];
      } else {
        args = ['-h', server, sanitizedDomain];
      }

      const child = spawn(command, args, { timeout: 30000 });
      let output = '';
      let errorOutput = '';
      let settled = false;
      let offAbort = () => {};
      const settle = (value) => {
        if (settled) return;
        settled = true;
        offAbort();
        resolve(value);
      };

      offAbort = onAbort(signal, () => {
        try { child.kill(); } catch { /* ignore */ }
        results.rawData = output;
        settle(cancelledResult(results));
      });

      child.stdout.on('data', (data) => {
        const dataStr = data.toString();
        output += dataStr;
        // Enviar actualización en tiempo real si hay callback
        emitProgress(onProgress, dataStr);
      });

      child.stderr.on('data', (data) => {
        const dataStr = data.toString();
        errorOutput += dataStr;
        // Enviar actualización en tiempo real si hay callback
        emitProgress(onProgress, dataStr);
      });

      child.on('close', (code) => {
        results.rawData = output;

        if (output) {
          results.success = true;
          // Parse common WHOIS fields
          results.parsed = this._parseWhois(output);
        } else if (errorOutput) {
          results.error = errorOutput.trim();
        } else {
          results.error = 'No se pudo obtener información WHOIS';
        }

        settle(results);
      });

      child.on('error', (err) => {
        // WHOIS might not be installed
        if (err.code === 'ENOENT') {
          results.error = `El comando 'whois' no se encontró. Por favor, instálalo:\n\n` +
                         `- Windows: Descarga desde https://docs.microsoft.com/en-us/sysinternals/downloads/whois\n` +
                         `- macOS: brew install whois\n` +
                         `- Linux: sudo apt-get install whois (Debian/Ubuntu) o sudo yum install whois (RHEL/CentOS)`;
        } else {
          results.error = err.message || 'Error ejecutando whois';
        }
        settle(results);
      });
    });
  };


  /**
   * Consulta WHOIS cruda por TCP/43
   * @private
   */
methods._whoisRawQuery = function(server, query, timeoutMs, signal) {
    return new Promise((resolve, reject) => {
      if (!isSafeHostname(server)) return reject(new Error('Servidor WHOIS inválido'));
      if (isAborted(signal)) return reject(Object.assign(new Error('Operación cancelada'), { code: 'ABORT_ERR' }));

      const socket = net.connect({ host: server, port: 43 });
      let data = '';
      let settled = false;
      let offAbort = () => {};
      const done = (fn, value) => {
        if (settled) return;
        settled = true;
        offAbort();
        socket.destroy();
        fn(value);
      };

      socket.setTimeout(timeoutMs);
      socket.on('connect', () => socket.write(`${String(query).replace(/[\r\n]/g, ' ')}\r\n`));
      socket.on('data', (chunk) => {
        data += chunk.toString('utf8');
        if (data.length > 1024 * 1024) done(resolve, data);
      });
      socket.on('end', () => done(resolve, data));
      socket.on('close', () => done(resolve, data));
      socket.on('timeout', () => done(data ? resolve : reject, data || Object.assign(new Error(`Timeout consultando ${server}`), { code: 'ETIMEDOUT' })));
      socket.on('error', (err) => done(reject, err));
      offAbort = onAbort(signal, () => done(reject, Object.assign(new Error('Operación cancelada'), { code: 'ABORT_ERR' })));
    });
  };



  /**
   * Parse WHOIS output
   * @private
   */
methods._parseWhois = function(data) {
    const parsed = {};
    const lines = data.split('\n');

    const patterns = {
      registrar: /Registrar:\s*(.+)/i,
      registrantName: /Registrant Name:\s*(.+)/i,
      registrantOrg: /Registrant Organization:\s*(.+)/i,
      creationDate: /Creation Date:\s*(.+)/i,
      expirationDate: /(?:Expir(?:y|ation) Date|Registry Expiry Date):\s*(.+)/i,
      updatedDate: /Updated Date:\s*(.+)/i,
      nameServers: /Name Server:\s*(.+)/i,
      status: /(?:Domain )?Status:\s*(.+)/i
    };

    const nameServers = [];
    const statuses = [];

    for (const line of lines) {
      for (const [key, pattern] of Object.entries(patterns)) {
        const match = line.match(pattern);
        if (match) {
          if (key === 'nameServers') {
            nameServers.push(match[1].trim().toLowerCase());
          } else if (key === 'status') {
            statuses.push(match[1].trim());
          } else if (!parsed[key]) {
            parsed[key] = match[1].trim();
          }
        }
      }
    }

    if (nameServers.length > 0) {
      parsed.nameServers = [...new Set(nameServers)];
    }
    if (statuses.length > 0) {
      parsed.status = [...new Set(statuses)];
    }

    return parsed;
  };


  /**
   * Traceroute to a host
   * @param {string} host - Destination host
   * @param {number} maxHops - Maximum hops (default: 30)
   * @param {Function} onProgress - Callback para actualizaciones en tiempo real (data: string)
   * @returns {Promise<Object>} Traceroute results
   */
methods.traceroute = async function(host, maxHops = 30, onProgress = null, options = null) {
    const opts = options && typeof options === 'object' ? options : {};
    const signal = getSignal(opts);
    if (isAborted(signal)) return cancelledResult();

    if (!host || typeof host !== 'string') {
      return { success: false, error: 'Host inválido' };
    }

    const sanitizedHost = sanitizeHostArg(host);
    if (!sanitizedHost) {
      return { success: false, error: 'Host inválido' };
    }

    maxHops = clampInt(maxHops, 1, 255, 30);

    const invocation = buildTracerouteInvocation({
      platform: this.platform,
      host: sanitizedHost,
      maxHops,
      options: opts,
      interfaces: os.networkInterfaces()
    });
    if (invocation.error) return { success: false, error: invocation.error };

    const hopTimeout = clampInt(opts.hopTimeout, 1, 30, 3);
    const queries = clampInt(opts.queries, 1, 10, null);
    const customized = opts.hopTimeout !== undefined || opts.queries !== undefined || maxHops !== 30
      || opts.firstHop != null || opts.size != null || opts.source || opts.resolveAs || opts.ipVersion;
    let totalTimeoutMs = customized
      ? Math.min(600000, Math.max(120000, maxHops * hopTimeout * (queries || 3) * 1000 + 10000))
      : 120000;
    if (toBool(opts.resolveAs, false)) totalTimeoutMs = Math.min(600000, totalTimeoutMs + 60000);

    return new Promise(async (resolve) => {
      const results = {
        success: false,
        host: sanitizedHost,
        hops: [],
        rawOutput: '',
        error: null,
        commandLine: invocation.commandLine,
        ignored: invocation.ignored
      };

      const { command, args } = invocation;

      const tracerouteCmd = this._getCommand('traceroute');
      const isAvailable = await this._isCommandAvailable(tracerouteCmd);
      
      if (!isAvailable) {
        return resolve({ 
          success: false, 
          error: `El comando '${tracerouteCmd}' no está disponible en esta plataforma (${this.platform}). Por favor, instálalo o usa una alternativa.` 
        });
      }

      if (isAborted(signal)) return resolve(cancelledResult(results));

      const child = spawn(command, args, { timeout: totalTimeoutMs });
      let output = '';
      let lineBuffer = '';
      let settled = false;
      let safetyTimer = null;
      let offAbort = () => {};
      const settle = (value) => {
        if (settled) return;
        settled = true;
        if (safetyTimer) clearTimeout(safetyTimer);
        offAbort();
        resolve(value);
      };

      offAbort = onAbort(signal, () => {
        try { child.kill(); } catch { /* ignore */ }
        results.rawOutput = output;
        settle(cancelledResult(results));
      });

      // Progreso por salto: una notificación por línea con número de salto
      const emitLines = (final = false) => {
        const parts = lineBuffer.split('\n');
        lineBuffer = final ? '' : parts.pop();
        for (const rawLine of (final ? parts.filter(Boolean) : parts)) {
          const line = rawLine.replace(/\r$/, '');
          if (!line.trim()) continue;
          const hopMatch = line.match(/^\s*(\d+)\s+/);
          if (hopMatch) {
            const hopNo = parseInt(hopMatch[1], 10);
            emitProgress(onProgress, {
              message: line + '\n',
              percent: Math.min(99, Math.round((hopNo / maxHops) * 100)),
              stage: 'hop'
            });
          } else {
            emitProgress(onProgress, { message: line + '\n', stage: 'info' });
          }
        }
      };

      child.stdout.on('data', (data) => {
        const dataStr = data.toString();
        output += dataStr;
        lineBuffer += dataStr;
        emitLines();
      });

      child.stderr.on('data', (data) => {
        const dataStr = data.toString();
        output += dataStr;
        emitProgress(onProgress, { message: dataStr, stage: 'info' });
      });

      child.on('close', (code) => {
        emitLines(true);
        results.rawOutput = output;

        // Si no hay salida, marcar como error
        if (!output || output.trim().length === 0) {
          results.error = 'El comando no produjo ninguna salida. Verifica que el comando esté instalado y funcionando.';
          results.success = false;
          return settle(results);
        }

        // Parse traceroute output
        const lines = output.split('\n');
        let hopNumber = 0;

        for (const line of lines) {
          const trimmedLine = line.trim();
          if (!trimmedLine || trimmedLine.length === 0) continue;
          
          // Windows format: "  1    <1 ms    <1 ms    <1 ms  192.168.1.1"
          // También puede ser: "  1    1 ms    2 ms    3 ms  192.168.1.1"
          // O: "  1    *        *        *     Tiempo de espera agotado."
          const winMatch = trimmedLine.match(/^\s*(\d+)\s+(?:(\*|<?\d+)\s*ms\s+)?(?:(\*|<?\d+)\s*ms\s+)?(?:(\*|<?\d+)\s*ms\s+)?(.+)?$/);
          
          // Linux format: " 1  192.168.1.1 (192.168.1.1)  0.123 ms  0.456 ms  0.789 ms"
          // O: " 1  * * *"
          const unixMatch = trimmedLine.match(/^\s*(\d+)\s+(.+?)\s+\(?([\d.]+)\)?\s+([\d.]+)\s*ms/);
          
          // macOS puede tener formato: " 1  hostname (IP)  X.XXX ms  Y.YYY ms  Z.ZZZ ms"
          const macMatch = trimmedLine.match(/^\s*(\d+)\s+(.+?)\s+\(?([\d.]+)\)?\s+([\d.]+)\s*ms\s+([\d.]+)\s*ms\s+([\d.]+)\s*ms/);
          
          // Linux alternativo: " 1  * * *" o " 1  hostname  0.123 ms * *"
          const unixAltMatch = trimmedLine.match(/^\s*(\d+)\s+(.+?)\s+([\d.]+\s*ms|\*)/);

          if (winMatch && winMatch[1]) {
            hopNumber = parseInt(winMatch[1]);
            const times = [winMatch[2], winMatch[3], winMatch[4]]
              .filter(t => t && t !== '*')
              .map(t => t.replace('<', '').replace('ms', '').trim())
              .map(t => parseFloat(t) || 0);

            const hostInfo = winMatch[5] ? winMatch[5].trim() : '*';
            // Limpiar hostInfo de texto adicional
            const cleanHost = hostInfo.replace(/Tiempo de espera agotado\.?/i, '').replace(/Request timed out\.?/i, '').trim();

            results.hops.push({
              hop: hopNumber,
              host: cleanHost !== '*' && cleanHost.length > 0 ? cleanHost : null,
              times: times,
              avgTime: times.length > 0 ? times.reduce((a, b) => a + b, 0) / times.length : null,
              timeout: cleanHost === '*' || times.length === 0 || hostInfo.includes('Tiempo de espera') || hostInfo.includes('timed out')
            });
          } else if (macMatch) {
            // macOS con 3 tiempos
            hopNumber = parseInt(macMatch[1]);
            const hostName = macMatch[2].trim();
            const ip = macMatch[3];
            const times = [parseFloat(macMatch[4]), parseFloat(macMatch[5]), parseFloat(macMatch[6])];

            results.hops.push({
              hop: hopNumber,
              host: hostName,
              ip: ip,
              times: times,
              avgTime: times.reduce((a, b) => a + b, 0) / times.length,
              timeout: false
            });
          } else if (unixMatch) {
            // Linux y otros Unix
            hopNumber = parseInt(unixMatch[1]);
            const hostName = unixMatch[2].trim();
            const ip = unixMatch[3];
            const time = parseFloat(unixMatch[4]);

            results.hops.push({
              hop: hopNumber,
              host: hostName !== '*' ? hostName : null,
              ip: ip,
              times: [time],
              avgTime: time,
              timeout: hostName === '*'
            });
          } else if (unixAltMatch) {
            // Formato alternativo de Linux
            hopNumber = parseInt(unixAltMatch[1]);
            const hostInfo = unixAltMatch[2].trim();
            const timeInfo = unixAltMatch[3];
            
            const times = [];
            if (timeInfo !== '*') {
              const timeMatch = timeInfo.match(/([\d.]+)\s*ms/);
              if (timeMatch) {
                times.push(parseFloat(timeMatch[1]));
              }
            }

            results.hops.push({
              hop: hopNumber,
              host: hostInfo !== '*' ? hostInfo : null,
              times: times,
              avgTime: times.length > 0 ? times[0] : null,
              timeout: hostInfo === '*' || times.length === 0
            });
          }
        }

        // Si no se encontraron hops pero hay salida, considerar éxito parcial
        results.success = results.hops.length > 0;
        
        if (!results.success) {
          // Si hay salida pero no se pudo parsear, incluir la salida en el error
          if (output && output.trim().length > 0) {
            results.error = `No se pudieron parsear los resultados del traceroute. Salida del comando:\n\n${output.substring(0, 500)}${output.length > 500 ? '...' : ''}`;
          } else {
            results.error = 'No se pudieron obtener resultados del traceroute';
          }
        }

        settle(results);
      });

      child.on('error', (err) => {
        if (err.code === 'ENOENT') {
          const cmdName = this.platform === 'win32' ? 'tracert' : 'traceroute';
          results.error = `El comando '${cmdName}' no se encontró. Por favor, instálalo:\n\n` +
                         `- Windows: Ya incluido en Windows\n` +
                         `- macOS: Ya incluido en macOS\n` +
                         `- Linux: sudo apt-get install traceroute (Debian/Ubuntu) o sudo yum install traceroute (RHEL/CentOS)`;
        } else {
          results.error = err.message || 'Error ejecutando traceroute';
        }
        results.rawOutput = output || ''; // Incluir cualquier salida capturada antes del error
        settle(results);
      });
      
      // Timeout de seguridad adicional
      safetyTimer = setTimeout(() => {
        if (child && !child.killed) {
          child.kill();
          if (results.hops.length === 0 && !results.error) {
            results.error = `Timeout: El comando traceroute excedió el tiempo máximo (${Math.round(totalTimeoutMs / 1000)}s). Salida parcial:\n\n${output.substring(0, 500)}${output.length > 500 ? '...' : ''}`;
            results.rawOutput = output || '';
            settle(results);
          }
        }
      }, totalTimeoutMs + 5000); // 5 segundos más que el timeout del proceso
    });
  };


  /**
   * Get HTTP headers from a URL
   * @param {string} url - URL to check
   * @returns {Promise<Object>} HTTP headers
   */
methods.httpHeaders = async function(url, options = null) {
    const opts = options && typeof options === 'object' ? options : {};
    const signal = getSignal(opts);
    if (isAborted(signal)) return cancelledResult();

    if (!url || typeof url !== 'string') {
      return { success: false, error: 'URL invalida' };
    }

    let sanitizedUrl = url.trim();
    if (!sanitizedUrl.startsWith('http://') && !sanitizedUrl.startsWith('https://')) {
      sanitizedUrl = 'https://' + sanitizedUrl;
    }

    const urlGuard = this._assertHttpToolUrl(sanitizedUrl);
    if (!urlGuard.ok) {
      return { success: false, error: `URL bloqueada: ${urlGuard.error}` };
    }

    // Opciones avanzadas (todas opcionales)
    const methodOpt = typeof opts.method === 'string' ? opts.method.trim().toUpperCase() : '';
    const forcedMethod = methodOpt === 'GET' || methodOpt === 'HEAD' ? methodOpt : null;
    const startMethod = forcedMethod || 'HEAD';
    const followRedirects = toBool(opts.followRedirects, true);
    const maxRedirects = clampInt(opts.maxRedirects, 0, 30, 6);
    const timeout = clampInt(opts.timeout, 1000, 120000, 10000);
    const requestExtra = {
      headers: sanitizeCustomHeaders(opts.headers),
      userAgent: sanitizeUserAgent(opts.userAgent),
      verifyTls: toBool(opts.verifyTls, false),
      signal
    };

    const startTime = Date.now();
    const results = {
      success: false,
      url: sanitizedUrl,
      finalUrl: sanitizedUrl,
      method: startMethod,
      statusCode: null,
      statusMessage: null,
      headers: {},
      securityHeaders: {},
      timing: {},
      error: null
    };

    let currentUrl = sanitizedUrl;
    let method = startMethod;
    let triedGetFallback = false;
    let redirectsFollowed = 0;
    // Tope de seguridad: redirecciones + 1 petición inicial + 1 fallback HEAD->GET por salto
    const maxRequests = (maxRedirects + 1) * 2 + 1;

    for (let requestNo = 0; requestNo < maxRequests; requestNo++) {
      if (isAborted(signal)) return cancelledResult(results);

      const response = await this._requestHttpHeaders(currentUrl, method, timeout, requestExtra);

      if (isAborted(signal) || response.cancelled) return cancelledResult(results);

      if (!response.success) {
        if (method === 'HEAD' && !triedGetFallback && !forcedMethod) {
          method = 'GET';
          triedGetFallback = true;
          continue;
        }
        results.error = response.error || 'Error al obtener cabeceras HTTP';
        results.method = method;
        results.finalUrl = currentUrl;
        results.timing.responseTime = Date.now() - startTime;
        return results;
      }

      const headerCount = Object.keys(response.headers || {}).length;
      const shouldFallbackGet = method === 'HEAD' && !triedGetFallback && !forcedMethod && (
        response.statusCode === 405 ||
        response.statusCode === 501 ||
        headerCount === 0
      );

      if (shouldFallbackGet) {
        method = 'GET';
        triedGetFallback = true;
        continue;
      }

      const isRedirect = response.statusCode >= 300 && response.statusCode < 400 && response.location;
      if (isRedirect && followRedirects && redirectsFollowed < maxRedirects) {
        try {
          const nextUrl = new URL(response.location, currentUrl).toString();
          const redirectGuard = this._assertHttpToolUrl(nextUrl);
          if (!redirectGuard.ok) {
            results.error = `Redirección bloqueada: ${redirectGuard.error}`;
            results.finalUrl = currentUrl;
            results.timing.responseTime = Date.now() - startTime;
            return results;
          }
          currentUrl = nextUrl;
          method = startMethod;
          triedGetFallback = false;
          redirectsFollowed++;
          continue;
        } catch (_) {
          // Si Location no es valida, devolver la respuesta actual
        }
      }

      results.success = true;
      results.finalUrl = currentUrl;
      results.method = method;
      results.statusCode = response.statusCode;
      results.statusMessage = response.statusMessage;
      results.headers = response.headers;
      results.securityHeaders = this._buildSecurityHeaders(response.headers);
      results.timing.responseTime = Date.now() - startTime;
      return results;
    }

    results.error = 'Demasiadas redirecciones';
    results.finalUrl = currentUrl;
    results.method = method;
    results.timing.responseTime = Date.now() - startTime;
    return results;
  };



  /**
   * Clone IncomingHttpHeaders into a plain IPC-safe object
   * @private
   */
methods._flattenHttpHeaders = function(headers) {
    const flat = {};
    if (!headers || typeof headers !== 'object') {
      return flat;
    }
    for (const [key, value] of Object.entries(headers)) {
      if (value == null) continue;
      flat[key] = Array.isArray(value) ? value.join(', ') : String(value);
    }
    return flat;
  };


  /**
   * Extract well-known security headers from a flat headers object
   * @private
   */
methods._buildSecurityHeaders = function(headers) {
    const lower = {};
    for (const [key, value] of Object.entries(headers || {})) {
      lower[String(key).toLowerCase()] = value;
    }
    return {
      'Strict-Transport-Security': lower['strict-transport-security'] || null,
      'Content-Security-Policy': lower['content-security-policy'] || null,
      'X-Content-Type-Options': lower['x-content-type-options'] || null,
      'X-Frame-Options': lower['x-frame-options'] || null,
      'X-XSS-Protection': lower['x-xss-protection'] || null,
      'Referrer-Policy': lower['referrer-policy'] || null,
      'Permissions-Policy': lower['permissions-policy'] || null
    };
  };


  /**
   * HTTPS agent that skips certificate validation (VPN/IoT/self-signed).
   * Request-level rejectUnauthorized is ignored by https.globalAgent in Electron.
   * @private
   */
methods._getInsecureHttpsAgent = function() {
    if (!this._insecureHttpsAgent) {
      this._insecureHttpsAgent = new https.Agent({
        keepAlive: false,
        maxSockets: 8,
        rejectUnauthorized: false
      });
    }
    return this._insecureHttpsAgent;
  };


  /**
   * Single HTTP/HTTPS request used by httpHeaders
   * @private
   */
methods._requestHttpHeaders = function(url, method, timeout = 10000, extra = null) {
    const extraOpts = extra && typeof extra === 'object' ? extra : {};
    const signal = getSignal(extraOpts);
    const verifyTls = extraOpts.verifyTls === true;

    return new Promise((resolve) => {
      if (isAborted(signal)) {
        return resolve({ success: false, cancelled: true, error: 'Operación cancelada' });
      }

      let settled = false;
      let offAbort = () => {};
      let req = null;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        offAbort();
        resolve(value);
      };

      try {
        const parsedUrl = new URL(url);
        const isHttps = parsedUrl.protocol === 'https:';
        const protocol = isHttps ? https : http;
        const port = parsedUrl.port || (isHttps ? 443 : 80);
        // URL.hostname devuelve IPv6 entre corchetes; net/tls los necesitan sin ellos
        const hostname = parsedUrl.hostname.replace(/^\[(.*)\]$/, '$1');

        const requestHeaders = {
          'User-Agent': 'NodeTerm-NetworkTools/1.0',
          'Accept': '*/*'
        };
        const customHeaders = extraOpts.headers && typeof extraOpts.headers === 'object' ? extraOpts.headers : {};
        for (const [key, value] of Object.entries(customHeaders)) {
          for (const existing of Object.keys(requestHeaders)) {
            if (existing.toLowerCase() === key.toLowerCase()) delete requestHeaders[existing];
          }
          requestHeaders[key] = value;
        }
        if (extraOpts.userAgent) {
          for (const existing of Object.keys(requestHeaders)) {
            if (existing.toLowerCase() === 'user-agent') delete requestHeaders[existing];
          }
          requestHeaders['User-Agent'] = extraOpts.userAgent;
        }

        const options = {
          method,
          hostname,
          port,
          path: (parsedUrl.pathname || '/') + parsedUrl.search,
          timeout,
          headers: requestHeaders
        };

        if (verifyTls) {
          // Verificación estricta: agente nuevo, validación de cadena y hostname por defecto
          options.rejectUnauthorized = true;
          options.agent = false;
        } else {
          options.rejectUnauthorized = false;
          options.servername = hostname;
          options.checkServerIdentity = () => undefined;

          if (isHttps) {
            options.agent = this._getInsecureHttpsAgent();
            options.createConnection = (connectOpts, callback) => {
              const socket = tls.connect({
                host: hostname,
                port: Number(port),
                servername: net.isIP(hostname) ? undefined : hostname,
                rejectUnauthorized: false,
                timeout
              }, () => {
                socket.setTimeout(0);
                if (typeof callback === 'function') {
                  callback(null, socket);
                }
              });
              socket.on('error', (err) => {
                if (typeof callback === 'function') {
                  callback(err);
                }
              });
              return socket;
            };
          }
        }

        req = protocol.request(options, (res) => {
          const headers = this._flattenHttpHeaders(res.headers);
          const location = res.headers && (res.headers.location || res.headers.Location);
          if (method === 'GET') {
            res.resume();
            res.destroy();
          }
          finish({
            success: true,
            statusCode: res.statusCode,
            statusMessage: res.statusMessage,
            headers,
            location
          });
        });

        req.on('error', (err) => {
          finish({ success: false, error: err.message });
        });

        req.on('timeout', () => {
          req.destroy();
          finish({ success: false, error: 'Timeout de conexion' });
        });

        offAbort = onAbort(signal, () => {
          try { req.destroy(); } catch { /* ignore */ }
          finish({ success: false, cancelled: true, error: 'Operación cancelada' });
        });

        req.end();
      } catch (err) {
        finish({ success: false, error: err.message });
      }
    });
  };



  /**
   * Calculate subnet information
   * @param {string} cidr - CIDR notation (e.g., "192.168.1.0/24")
   * @returns {Object} Subnet information
   */
methods.subnetCalc = function(cidr) {
    if (!cidr || typeof cidr !== 'string') {
      return { success: false, error: 'CIDR inválido' };
    }

    const sanitizedCidr = cidr.trim();
    const match = sanitizedCidr.match(/^(\d+\.\d+\.\d+\.\d+)\/(\d+)$/);

    if (!match) {
      return { success: false, error: 'Formato CIDR inválido. Use formato: 192.168.1.0/24' };
    }

    const ip = match[1];
    const prefix = parseInt(match[2]);

    if (prefix < 0 || prefix > 32) {
      return { success: false, error: 'Prefijo debe estar entre 0 y 32' };
    }

    // Validate IP
    const octets = ip.split('.').map(Number);
    if (octets.length !== 4 || octets.some(o => o < 0 || o > 255)) {
      return { success: false, error: 'Dirección IP inválida' };
    }

    // Calculate subnet info
    const ipInt = this._ipToInt(ip);
    const mask = prefix === 0 ? 0 : (0xFFFFFFFF << (32 - prefix)) >>> 0;
    const network = (ipInt & mask) >>> 0;
    const broadcast = (network | (~mask >>> 0)) >>> 0;
    const hostMin = network + 1;
    const hostMax = broadcast - 1;
    const totalHosts = Math.pow(2, 32 - prefix);
    const usableHosts = prefix >= 31 ? (prefix === 32 ? 1 : 2) : totalHosts - 2;

    return {
      success: true,
      input: sanitizedCidr,
      networkAddress: this._intToIp(network),
      broadcastAddress: this._intToIp(broadcast),
      subnetMask: this._intToIp(mask),
      wildcardMask: this._intToIp(~mask >>> 0),
      firstHost: prefix < 31 ? this._intToIp(hostMin) : this._intToIp(network),
      lastHost: prefix < 31 ? this._intToIp(hostMax) : this._intToIp(broadcast),
      totalHosts: totalHosts,
      usableHosts: usableHosts,
      prefix: prefix,
      ipClass: this._getIpClass(octets[0]),
      isPrivate: this._isPrivateIp(octets),
      binaryMask: mask.toString(2).padStart(32, '0').replace(/(.{8})/g, '$1.').slice(0, -1)
    };
  };


  /**
   * Convert IP string to integer
   * @private
   */
methods._ipToInt = function(ip) {
    return ip.split('.').reduce((acc, octet) => (acc << 8) + parseInt(octet), 0) >>> 0;
  };


  /**
   * Convert integer to IP string
   * @private
   */
methods._intToIp = function(int) {
    return [
      (int >>> 24) & 255,
      (int >>> 16) & 255,
      (int >>> 8) & 255,
      int & 255
    ].join('.');
  };


  /**
   * Get IP class
   * @private
   */
methods._getIpClass = function(firstOctet) {
    if (firstOctet < 128) return 'A';
    if (firstOctet < 192) return 'B';
    if (firstOctet < 224) return 'C';
    if (firstOctet < 240) return 'D (Multicast)';
    return 'E (Reserved)';
  };


  /**
   * Check if IP is private
   * @private
   */
methods._isPrivateIp = function(octets) {
    if (octets[0] === 10) return true;
    if (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) return true;
    if (octets[0] === 192 && octets[1] === 168) return true;
    if (octets[0] === 127) return true;
    return false;
  };


  /**
   * Wake on LAN - Send magic packet
   * @param {string} mac - MAC address
   * @param {string} broadcast - Broadcast address (default: 255.255.255.255)
   * @param {number} port - Port (default: 9)
   * @returns {Promise<Object>} Result
   */
methods.wakeOnLan = async function(mac, broadcast = '255.255.255.255', port = 9, options = null) {
    const opts = options && typeof options === 'object' ? options : {};
    const signal = getSignal(opts);
    if (isAborted(signal)) return cancelledResult();

    if (!mac || typeof mac !== 'string') {
      return { success: false, error: 'Dirección MAC inválida' };
    }

    // Normalize MAC address
    const cleanMac = mac.replace(/[:-]/g, '').toUpperCase();
    if (!/^[0-9A-F]{12}$/.test(cleanMac)) {
      return { success: false, error: 'Formato de MAC inválido. Use XX:XX:XX:XX:XX:XX o XX-XX-XX-XX-XX-XX' };
    }

    // Validación de parámetros
    if (broadcast === undefined || broadcast === null || broadcast === '') {
      broadcast = '255.255.255.255';
    }
    if (typeof broadcast !== 'string' || net.isIPv4(broadcast.trim()) === false) {
      return { success: false, error: 'Dirección de broadcast inválida (se espera IPv4)' };
    }
    broadcast = broadcast.trim();
    const parsedPort = clampInt(port, 1, 65535, null);
    if (parsedPort === null && port !== undefined && port !== null && port !== '') {
      return { success: false, error: 'Puerto inválido' };
    }
    port = parsedPort === null ? 9 : parsedPort;

    const repeat = clampInt(opts.repeat, 1, 10, 1);
    let interfaceAddress = null;
    if (typeof opts.interfaceAddress === 'string' && opts.interfaceAddress.trim()) {
      interfaceAddress = opts.interfaceAddress.trim();
      if (!net.isIPv4(interfaceAddress)) {
        return { success: false, error: 'La dirección de interfaz debe ser una IPv4 local válida' };
      }
    }

    // Create magic packet
    const macBuffer = Buffer.from(cleanMac, 'hex');
    const magicPacket = Buffer.alloc(102);

    // First 6 bytes are 0xFF
    for (let i = 0; i < 6; i++) {
      magicPacket[i] = 0xFF;
    }

    // Repeat MAC address 16 times
    for (let i = 0; i < 16; i++) {
      macBuffer.copy(magicPacket, 6 + i * 6);
    }

    // Broadcast de subred para una interfaz (a partir de cidr/netmask)
    const calcSubnetBroadcast = (addr) => {
      let calcBroadcast = '255.255.255.255';
      if (addr.cidr) {
        const subnetInfo = this.subnetCalc(addr.cidr);
        if (subnetInfo && subnetInfo.success && subnetInfo.broadcastAddress) {
          calcBroadcast = subnetInfo.broadcastAddress;
        }
      } else if (addr.netmask) {
        try {
          const ipInt = this._ipToInt(addr.address);
          const maskInt = this._ipToInt(addr.netmask);
          const broadcastInt = (ipInt & maskInt) | (~maskInt >>> 0);
          calcBroadcast = this._intToIp(broadcastInt >>> 0);
        } catch (e) {
          calcBroadcast = '255.255.255.255';
        }
      }
      return calcBroadcast;
    };

    const sendTargets = [];
    const userBroadcast = broadcast !== '255.255.255.255';

    if (interfaceAddress) {
      // Enviar solo desde la interfaz indicada
      if (userBroadcast) {
        sendTargets.push({ localIp: interfaceAddress, broadcastIp: broadcast });
      } else {
        sendTargets.push({ localIp: interfaceAddress, broadcastIp: '255.255.255.255' });
        try {
          const interfaces = os.networkInterfaces();
          for (const addrs of Object.values(interfaces)) {
            for (const addr of (addrs || [])) {
              if (addr.family === 'IPv4' && addr.address === interfaceAddress) {
                const calc = calcSubnetBroadcast(addr);
                if (calc && calc !== '255.255.255.255') {
                  sendTargets.push({ localIp: interfaceAddress, broadcastIp: calc });
                }
              }
            }
          }
        } catch (err) {
          console.error('Error listing interfaces for WoL:', err);
        }
      }
    } else if (userBroadcast) {
      // If user specified a specific broadcast IP, we just use it
      sendTargets.push({ localIp: '0.0.0.0', broadcastIp: broadcast });
    } else {
      // Get all network interfaces to broadcast on all of them
      try {
        const interfaces = os.networkInterfaces();
        for (const [name, addrs] of Object.entries(interfaces)) {
          if (!addrs) continue;
          for (const addr of addrs) {
            if (addr.family === 'IPv4' && !addr.internal) {
              const localIp = addr.address;
              const calcBroadcast = calcSubnetBroadcast(addr);
              
              // Send both to global broadcast and subnet broadcast for this interface
              sendTargets.push({ localIp, broadcastIp: '255.255.255.255' });
              if (calcBroadcast && calcBroadcast !== '255.255.255.255') {
                sendTargets.push({ localIp, broadcastIp: calcBroadcast });
              }
            }
          }
        }
      } catch (err) {
        console.error('Error listing interfaces for WoL:', err);
      }

      // Add a fallback default 0.0.0.0 -> 255.255.255.255 in case no interfaces were resolved
      if (sendTargets.length === 0) {
        sendTargets.push({ localIp: '0.0.0.0', broadcastIp: '255.255.255.255' });
      }
    }

    const sockets = new Set();
    const offAbort = onAbort(signal, () => {
      for (const s of sockets) {
        try { s.close(); } catch { /* ignore */ }
      }
      sockets.clear();
    });

    // Send the packet to all targets (repetido `repeat` veces con pausa de 100ms)
    const sendPromises = sendTargets.map(({ localIp, broadcastIp }) => {
      return new Promise((resolve) => {
        let socket;
        let closed = false;
        const closeSocket = () => {
          if (closed) return;
          closed = true;
          sockets.delete(socket);
          try { socket.close(); } catch { /* ignore */ }
        };
        try {
          socket = dgram.createSocket('udp4');
          sockets.add(socket);
          socket.on('error', (err) => {
            console.error(`WoL socket error on interface ${localIp}:`, err);
            closeSocket();
            resolve({ success: false, localIp, broadcastIp, error: err.message });
          });

          const sendOnce = () => new Promise((res) => {
            socket.send(magicPacket, 0, magicPacket.length, port, broadcastIp, (err) => res(err || null));
          });

          socket.bind(0, localIp, async () => {
            try {
              socket.setBroadcast(true);
              let sendError = null;
              for (let i = 0; i < repeat; i++) {
                if (isAborted(signal) || closed) break;
                sendError = await sendOnce();
                if (sendError) break;
                if (i < repeat - 1) await sleep(100, signal);
              }
              closeSocket();
              if (sendError) {
                resolve({ success: false, localIp, broadcastIp, error: sendError.message });
              } else {
                resolve({ success: true, localIp, broadcastIp });
              }
            } catch (err) {
              closeSocket();
              resolve({ success: false, localIp, broadcastIp, error: err.message });
            }
          });
        } catch (err) {
          if (socket) closeSocket();
          resolve({ success: false, localIp, broadcastIp, error: err.message });
        }
      });
    });

    const results = await Promise.all(sendPromises);
    offAbort();

    if (isAborted(signal)) return cancelledResult();

    const sentCount = results.filter(r => r.success).length;

    if (sentCount === 0) {
      const firstError = results.find(r => r.error)?.error || 'Error desconocido';
      return { success: false, error: `No se pudo enviar el paquete mágico: ${firstError}` };
    }

    return {
      success: true,
      mac: mac,
      broadcast: broadcast,
      port: port,
      details: results,
      message: `Paquete mágico enviado correctamente a través de ${sentCount} interfaces/direcciones.` +
        (repeat > 1 ? ` (${repeat} envíos)` : '')
    };
  };



  /**
   * Ruta a nmap.exe si está instalado
   * @private
   */
methods._getNmapPath = async function() {
    if (this._nmapPathCache !== undefined) {
      return this._nmapPathCache;
    }

    const candidates = [
      'C:\\Program Files (x86)\\Nmap\\nmap.exe',
      'C:\\Program Files\\Nmap\\nmap.exe'
    ];

    for (const candidate of candidates) {
      try {
        if (fs.existsSync(candidate)) {
          this._nmapPathCache = candidate;
          return candidate;
        }
      } catch { /* ignore */ }
    }

    try {
      const { stdout } = await execFileAsync('where', ['nmap'], { timeout: 3000, windowsHide: true });
      const line = stdout?.split(/\r?\n/).find(l => l.trim().toLowerCase().endsWith('nmap.exe'));
      if (line) {
        this._nmapPathCache = line.trim();
        return this._nmapPathCache;
      }
    } catch { /* ignore */ }

    if (await this._isCommandAvailable('nmap')) {
      this._nmapPathCache = 'nmap';
      return 'nmap';
    }

    this._nmapPathCache = null;
    return null;
  };


  /**
   * Tabla vecinos Windows vía Get-NetNeighbor (más fiable que arp -a)
   * @private
   */
methods._readWindowsNeighborTable = async function() {
    const table = {};
    const ps = [
      'Get-NetNeighbor -AddressFamily IPv4',
      '| Where-Object { $_.IPAddress -match \'^\\d+\\.\\d+\\.\\d+\\.\\d+$\' -and $_.LinkLayerAddress }',
      '| ForEach-Object { "$($_.IPAddress)|$($_.LinkLayerAddress)" }'
    ].join(' ');

    try {
      const { stdout } = await execFileAsync(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', ps],
        { timeout: 20000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }
      );
      for (const line of stdout.split(/\r?\n/)) {
        const [ip, macRaw] = line.trim().split('|');
        if (!ip || !macRaw) continue;
        const mac = this._normalizeMacAddress(macRaw);
        if (mac && !this._isInvalidMac(mac)) {
          table[ip] = mac;
        }
      }
    } catch { /* ignore */ }

    return table;
  };


  /**
   * MAC de un IP concreto (PowerShell)
   * @private
   */
methods._getMacFromNetNeighbor = async function(ip) {
    if (this.platform !== 'win32') return null;
    const cleanIp = typeof ip === 'string' ? ip.trim() : '';
    if (!this._isValidIp(cleanIp)) return null;

    const ps = `Get-NetNeighbor -IPAddress '${cleanIp}' -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty LinkLayerAddress`;
    try {
      const { stdout } = await execFileAsync(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', ps],
        { timeout: 8000, windowsHide: true }
      );
      const mac = this._normalizeMacAddress(stdout.trim());
      return mac && !this._isInvalidMac(mac) ? mac : null;
    } catch {
      return null;
    }
  };


  /**
   * Lee tabla ARP clásica (arp -a / ip neigh)
   * @private
   */
methods._readArpTableClassic = async function() {
    return new Promise((resolve) => {
      const file = this.platform === 'linux' ? 'ip' : 'arp';
      const args = this.platform === 'linux' ? ['neigh'] : ['-a'];
      execFile(file, args, { timeout: 8000, windowsHide: true }, (err, stdout) => {
        const table = {};
        if (err || !stdout) {
          return resolve(table);
        }

        const lines = stdout.split('\n');
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;

          const winMatch = trimmed.match(/^(\d{1,3}(?:\.\d{1,3}){3})\s+([0-9a-f]{2}(?:[-:][0-9a-f]{2}){5})\s+/i);
          if (winMatch) {
            const mac = this._normalizeMacAddress(winMatch[2]);
            if (mac && !this._isInvalidMac(mac)) {
              table[winMatch[1]] = mac;
            }
            continue;
          }

          const ipNeigh = trimmed.match(/^(\d{1,3}(?:\.\d{1,3}){3})\s+dev\s+\S+\s+lladdr\s+([0-9a-f:]+)/i);
          if (ipNeigh) {
            const mac = this._normalizeMacAddress(ipNeigh[2]);
            if (mac && !this._isInvalidMac(mac)) {
              table[ipNeigh[1]] = mac;
            }
            continue;
          }

          const unixMatch = trimmed.match(/\((\d{1,3}(?:\.\d{1,3}){3})\)\s+at\s+([0-9a-f:]{11,17})/i);
          if (unixMatch) {
            const mac = this._normalizeMacAddress(unixMatch[2]);
            if (mac && !this._isInvalidMac(mac)) {
              table[unixMatch[1]] = mac;
            }
          }
        }

        resolve(table);
      });
    });
  };


  /**
   * Tabla IP -> MAC combinando todas las fuentes del SO
   * @private
   */
methods._readNeighborTable = async function() {
    const merged = {};

    if (this.platform === 'win32') {
      Object.assign(merged, await this._readWindowsNeighborTable());
    }

    Object.assign(merged, await this._readArpTableClassic());
    return merged;
  };


  /** @private */
methods._readArpTable = async function() {
    return this._readNeighborTable();
  };


  /**
   * Hostname vía nslookup (Windows / entornos AD)
   * @private
   */
methods._resolveHostnameNslookup = async function(ip) {
    const cleanIp = typeof ip === 'string' ? ip.trim() : '';
    if (!this._isValidIp(cleanIp)) return null;

    try {
      const { stdout } = await execFileAsync('nslookup', [cleanIp], { timeout: 6000, windowsHide: true });
      const nameMatch = stdout.match(/^\s*Nombre:\s*(.+)$/im) || stdout.match(/^\s*Name:\s*(.+)$/im);
      if (!nameMatch) return null;
      const name = nameMatch[1].trim().replace(/\.$/, '');
      if (!name || name === cleanIp || /servidor|server|address/i.test(name)) return null;
      return name;
    } catch {
      return null;
    }
  };


  /**
   * Enriquecimiento con nmap (MAC, fabricante, SO, hostname)
   * @private
   */
methods._nmapEnrichHost = async function(ip, signal = null, extra = null) {
    const cleanIp = typeof ip === 'string' ? ip.trim() : '';
    if (!this._isValidIp(cleanIp)) return null;
    if (isAborted(signal)) return null;

    const nmap = await this._getNmapPath();
    if (!nmap || isAborted(signal)) return null;

    const nmapTimeout = clampNmapTimeout(extra && extra.nmapTimeout);
    const nmapArgs = [
      '-sn', '-PR', '-Pn', '-n',
      '-O', '--osscan-guess', '--max-os-tries', '1',
      '-F', '--host-timeout', `${nmapTimeout}s`,
      cleanIp
    ];

    try {
      const { stdout } = await execFileAsync(nmap, nmapArgs, {
        timeout: (nmapTimeout + 8) * 1000,
        windowsHide: true,
        maxBuffer: 2 * 1024 * 1024,
        ...(signal ? { signal } : {})
      });
      return this._parseNmapHostOutput(stdout, ip);
    } catch {
      if (isAborted(signal)) return null;
      try {
        const { stdout } = await execFileAsync(
          nmap,
          ['-sn', '-PR', '-Pn', '-n', cleanIp],
          { timeout: Math.min(10000, nmapTimeout * 1000), windowsHide: true, ...(signal ? { signal } : {}) }
        );
        return this._parseNmapHostOutput(stdout, ip);
      } catch {
        return null;
      }
    }
  };


  /**
   * @private
   */
methods._parseNmapHostOutput = function(stdout, ip) {
    if (!stdout) return null;
    const result = { mac: null, vendor: null, os: null, osDetails: null, hostname: null, deviceType: null };

    const macMatch = stdout.match(/MAC Address:\s*([0-9A-Fa-f:]+)\s*(?:\(([^)]+)\))?/);
    if (macMatch) {
      result.mac = this._normalizeMacAddress(macMatch[1]);
      result.vendor = macMatch[2]?.trim() || this._lookupMacVendor(result.mac);
    }

    const osDetails = stdout.match(/OS details:\s*(.+)/i);
    const running = stdout.match(/Running:\s*(.+)/i);
    const deviceType = stdout.match(/Device type:\s*(.+)/i);
    if (osDetails) {
      result.os = osDetails[1].trim();
      result.osDetails = result.os;
    } else if (running) {
      result.os = running[1].trim();
      result.osDetails = result.os;
    }
    if (deviceType) {
      result.deviceType = deviceType[1].trim();
    }

    const hostLine = stdout.match(new RegExp(`Nmap scan report for (.+?)(?:\\s+\\(${ip.replace(/\./g, '\\.')}\\)|\\s*$)`, 'im'));
    if (hostLine) {
      let name = hostLine[1].trim();
      if (name && name !== ip && !/^\d+\.\d+\.\d+\.\d+$/.test(name)) {
        result.hostname = name;
      }
    }

    return result;
  };


  /**
   * Resuelve MAC (ping + vecinos + nmap)
   * @private
   */
methods._resolveMacForHost = async function(ip, neighborTable, nmapEnabled = true, signal = null, extra = null) {
    const wantNeighbor = !extra || extra.resolveMac !== false;
    let mac = wantNeighbor ? (neighborTable[ip] || null) : null;

    if (wantNeighbor && !mac && !isAborted(signal)) {
      await this._pingHostNative(ip, 1200, signal);
      mac = await this._getMacFromNetNeighbor(ip);
      if (!mac && !isAborted(signal)) {
        const refreshed = await this._readNeighborTable();
        mac = refreshed[ip] || null;
        Object.assign(neighborTable, refreshed);
      }
    }

    let vendor = mac ? this._lookupMacVendor(mac) : null;

    if (!mac && nmapEnabled && !isAborted(signal)) {
      const nmapData = await this._nmapEnrichHost(ip, signal, extra);
      if (nmapData?.mac) {
        mac = nmapData.mac;
        vendor = nmapData.vendor || vendor;
        return { mac, vendor, nmapData };
      }
    }

    return { mac, vendor, nmapData: null };
  };


  /**
   * @private
   */
methods._normalizeMacAddress = function(mac) {
    if (!mac) return null;
    const clean = mac.replace(/[^0-9a-f]/gi, '').toUpperCase();
    if (clean.length !== 12) return null;
    return clean.match(/.{2}/g).join(':');
  };


  /**
   * @private
   */
methods._isInvalidMac = function(mac) {
    if (!mac) return true;
    const clean = mac.replace(/[^0-9A-F]/g, '');
    return clean === '000000000000' || clean === 'FFFFFFFFFFFF' || clean.startsWith('01005E');
  };


  /**
   * Lookup fabricante por prefijo OUI (MAC)
   * @private
   */
methods._lookupMacVendor = function(mac) {
    if (!mac) return null;
    const prefix = mac.replace(/[^0-9A-F]/gi, '').substring(0, 6).toUpperCase();
    const vendors = this._getOuiVendorMap();
    return vendors[prefix] || null;
  };


  /**
   * @private
   */
methods._getOuiVendorMap = function() {
    return {
      '000C29': 'VMware',
      '005056': 'VMware',
      '001C42': 'Parallels',
      '080027': 'VirtualBox',
      '525400': 'QEMU/KVM',
      '00155D': 'Microsoft Hyper-V',
      '001A2B': 'Cisco',
      '001B63': 'Apple',
      '001E52': 'Apple',
      '001EC2': 'Apple',
      '0026BB': 'Apple',
      'F01898': 'Apple',
      'A45E60': 'Apple',
      'DCA632': 'Raspberry Pi',
      'B827EB': 'Raspberry Pi',
      'E45F01': 'Raspberry Pi',
      '000D3A': 'Microsoft',
      '001DD8': 'Microsoft',
      '001F3A': 'Microsoft',
      '002248': 'Microsoft',
      '001B21': 'Intel',
      '001E67': 'Intel',
      '3C970E': 'Intel',
      '001CF0': 'Intel',
      '001D7E': 'Cisco',
      '000142': 'Cisco',
      '000E08': 'Cisco',
      '001A70': 'Cisco',
      '00163E': 'Cisco',
      '0019E7': 'Cisco',
      '0016C7': 'Cisco',
      '001731': 'Belkin',
      '001D0F': 'TP-Link',
      '50C7BF': 'TP-Link',
      'A42BB0': 'TP-Link',
      '001E58': 'D-Link',
      '001CF0': 'D-Link',
      '00179A': 'D-Link',
      '001B11': 'D-Link',
      '001E4A': 'D-Link',
      '002191': 'D-Link',
      '001E2A': 'Netgear',
      '001B2F': 'Netgear',
      '0026F2': 'Netgear',
      '9C3DCF': 'Netgear',
      '001A92': 'ASUS',
      '001731': 'ASUS',
      '1C872C': 'ASUS',
      '2C56DC': 'ASUS',
      '001E8C': 'ASUS',
      '000E35': 'Intel',
      '001B38': 'Intel',
      '001E64': 'Intel',
      '0022FA': 'Intel',
      '001CC0': 'Intel',
      '001E65': 'Intel',
      '001B77': 'Intel',
      '0002B3': 'Intel',
      '001B21': 'Intel',
      '001517': 'Hewlett-Packard',
      '001871': 'Hewlett-Packard',
      '002264': 'Hewlett-Packard',
      '000423': 'Intel',
      '001B21': 'Intel',
      '001CC0': 'Intel',
      '001E67': 'Intel',
      '001731': 'Intel',
      '000D0B': 'Realtek',
      '001E37': 'Realtek',
      '0013D3': 'Realtek',
      '0018FE': 'Realtek',
      '001CF0': 'Realtek',
      '001E4C': 'Realtek',
      '001731': 'Realtek',
      '000E2E': 'Edimax',
      '001D0F': 'Ubiquiti',
      '002722': 'Ubiquiti',
      '04181F': 'Ubiquiti',
      '24A43C': 'Ubiquiti',
      '788A20': 'Ubiquiti',
      'FCFAF7': 'Ubiquiti',
      'B4FBE4': 'Ubiquiti',
      '001A11': 'Google',
      'DA0B66': 'Google',
      'F4F5D8': 'Google',
      'F4F5E8': 'Google',
      '3C5AB4': 'Google',
      '001A11': 'Google',
      '001A92': 'Samsung',
      '002566': 'Samsung',
      '001632': 'Samsung',
      '0015B9': 'Samsung',
      '001EE2': 'Samsung',
      '0019E2': 'Samsung',
      '001DF6': 'Samsung',
      '0016DB': 'Samsung',
      '001D25': 'Samsung',
      '001E75': 'Samsung',
      '001FCC': 'Samsung',
      '002491': 'Samsung',
      '0019E0': 'Samsung',
      '0016B9': 'Samsung',
      '001D25': 'Samsung',
      '0242AC': 'Docker',
      '0242AC1': 'Docker',
      '000569': 'Docker',
      '00163E': 'Docker',
      '00155D': 'Microsoft',
      '001DD8': 'Microsoft',
      '001F3A': 'Microsoft',
      '001A2B': 'Microsoft',
      '00125A': 'Microsoft',
      '001D0F': 'Microsoft',
      '001731': 'Microsoft',
      '001E4C': 'Microsoft',
      '001CF0': 'Microsoft',
      '001B21': 'Microsoft',
      '001E67': 'Microsoft',
      '001CC0': 'Microsoft',
      '001731': 'Microsoft',
      '001A2B': 'Microsoft',
      '001DD8': 'Microsoft',
      '001F3A': 'Microsoft',
      '00125A': 'Microsoft',
      '001D0F': 'Microsoft',
      '001731': 'Microsoft',
      '001E4C': 'Microsoft',
      '001CF0': 'Microsoft',
      '001B21': 'Microsoft',
      '001E67': 'Microsoft',
      '001CC0': 'Microsoft'
    };
  };


  /**
   * @private
   */
methods._extractTtlFromPingOutput = function(output) {
    if (!output) return null;
    const match = output.match(/TTL[=<]\s*(\d+)/i) || output.match(/ttl[=<]\s*(\d+)/i);
    return match ? parseInt(match[1], 10) : null;
  };


  /**
   * Sonda rápida de puertos comunes para fingerprint
   * @private
   */
methods._quickProbePorts = async function(ip, ports = [22, 80, 135, 139, 443, 445, 3389, 548, 5357], timeout = 600, signal = null) {
    const open = [];
    const results = await Promise.all(
      ports.map(async (port) => {
        const r = await this._scanPort(ip, port, timeout, signal ? { signal } : null);
        return { port, ...r };
      })
    );
    for (const r of results) {
      if (r.status === 'open') open.push(r.port);
    }
    return open;
  };


  /**
   * NetBIOS / nbtstat (Windows)
   * @private
   */
methods._getNetbiosInfo = async function(ip) {
    if (this.platform !== 'win32') {
      return { name: null, group: null, mac: null };
    }

    const cleanIp = typeof ip === 'string' ? ip.trim() : '';
    if (!this._isValidIp(cleanIp)) {
      return { name: null, group: null, mac: null };
    }

    return new Promise((resolve) => {
      execFile('nbtstat', ['-A', cleanIp], { timeout: 25000, maxBuffer: 1024 * 1024, encoding: 'buffer', windowsHide: true }, (err, stdoutBuf) => {
        const stdout = stdoutBuf
          ? stdoutBuf.toString('latin1')
          : '';

        if (!stdout) {
          return resolve({ name: null, group: null, mac: null });
        }

        if (/Host no encontrado|host not found/i.test(stdout) && !/<00>/i.test(stdout)) {
          return resolve({ name: null, group: null, mac: null });
        }

        let name = null;
        let group = null;
        let mac = null;

        for (const line of stdout.split(/\r?\n/)) {
          const entry = line.match(/^\s*([^\s<]+)\s+<00>\s+/i);
          if (!entry) continue;
          const entryName = entry[1].trim();
          if (entryName.startsWith('__') || entryName.length < 2) continue;

          if (/grupo|group/i.test(line)) {
            if (!group) group = entryName;
          } else if (!name) {
            name = entryName;
          }
        }

        const macMatch = stdout.match(/(?:MAC Address|Direcci[oó]n física)\s*[=:]\s*([0-9A-Fa-f-]+)/i);
        if (macMatch) {
          mac = this._normalizeMacAddress(macMatch[1]);
        }

        resolve({ name, group, mac });
      });
    });
  };


  /**
   * Obtiene banners ligeros para inferir SO
   * @private
   */
methods._probeOsBanners = async function(ip, openPorts, signal = null) {
    const hints = { ssh: null, http: null, smb: null };
    const timeout = 1500;
    if (isAborted(signal)) return hints;

    if (openPorts.includes(22)) {
      const banner = await this._grabBanner(ip, 22, timeout);
      if (banner.success && banner.banner) {
        hints.ssh = banner.banner.split('\n')[0].trim();
      }
    }

    if (openPorts.includes(80) || openPorts.includes(8080)) {
      const port = openPorts.includes(80) ? 80 : 8080;
      const banner = await this._grabBanner(ip, port, timeout);
      if (banner.success && banner.banner) {
        const serverMatch = banner.banner.match(/Server:\s*([^\r\n]+)/i);
        hints.http = serverMatch ? serverMatch[1].trim() : banner.banner.split('\n')[0].trim();
      }
    }

    return hints;
  };


  /**
   * Infiere sistema operativo a partir de señales recolectadas
   * @private
   */
methods._guessOperatingSystem = function({ ttl, openPorts = [], vendor, netbiosName, banners = {} }) {
    const signals = [];
    let os = null;
    let deviceType = null;

    const has = (p) => openPorts.includes(p);

    if (ttl !== null && ttl !== undefined) {
      if (ttl >= 240) {
        signals.push(`TTL ${ttl} (red/IoT)`);
        os = os || 'Dispositivo de red';
        deviceType = deviceType || 'Router/Switch';
      } else if (ttl >= 120) {
        signals.push(`TTL ${ttl} (Windows)`);
        os = 'Windows';
      } else if (ttl >= 60 && ttl < 120) {
        signals.push(`TTL ${ttl} (Unix/Linux/macOS)`);
        os = os || 'Linux/Unix';
      }
    }

    if (has(3389) || (has(445) && has(135))) {
      signals.push('RDP/SMB');
      os = 'Windows';
      deviceType = deviceType || 'PC/Servidor Windows';
    } else if (has(445) || has(139) || has(135)) {
      signals.push('SMB/NetBIOS');
      os = os || 'Windows';
    }

    if (has(548)) {
      signals.push('AFP');
      os = 'macOS';
      deviceType = 'Mac';
    }

    if (has(22) && !has(3389)) {
      signals.push('SSH');
      if (!os || os === 'Linux/Unix') os = 'Linux';
      deviceType = deviceType || 'Servidor Linux';
    }

    if (has(62078)) {
      os = 'iOS';
      deviceType = 'iPhone/iPad';
      signals.push('puerto 62078');
    }

    if (banners.ssh) {
      const ssh = banners.ssh;
      if (/ubuntu|debian|linux/i.test(ssh)) {
        os = 'Linux';
        signals.push(`SSH: ${ssh.substring(0, 60)}`);
      } else if (/darwin|macos/i.test(ssh)) {
        os = 'macOS';
        signals.push(`SSH: ${ssh.substring(0, 60)}`);
      } else if (/windows/i.test(ssh)) {
        os = 'Windows';
        signals.push(`SSH: ${ssh.substring(0, 60)}`);
      }
    }

    if (banners.http) {
      const http = banners.http;
      if (/microsoft-iis|win32|asp\.net/i.test(http)) {
        os = 'Windows';
        signals.push(`HTTP: ${http.substring(0, 50)}`);
      } else if (/ubuntu|debian|linux/i.test(http)) {
        os = os || 'Linux';
        signals.push(`HTTP: ${http.substring(0, 50)}`);
      } else if (/darwin|macos/i.test(http)) {
        os = 'macOS';
        signals.push(`HTTP: ${http.substring(0, 50)}`);
      }
    }

    if (netbiosName) {
      signals.push(`NetBIOS: ${netbiosName}`);
      os = os || 'Windows';
    }

    if (vendor) {
      const v = vendor.toLowerCase();
      if (/vmware|virtualbox|qemu|parallels|hyper-v|docker/i.test(v)) {
        deviceType = deviceType || 'Máquina virtual';
      } else if (/apple|raspberry/i.test(v)) {
        if (!os) os = /raspberry/i.test(v) ? 'Linux (Raspberry Pi OS)' : 'macOS/iOS';
        deviceType = deviceType || (/raspberry/i.test(v) ? 'Raspberry Pi' : 'Apple');
      } else if (/cisco|ubiquiti|tp-link|netgear|d-link|asus/i.test(v)) {
        deviceType = deviceType || 'Dispositivo de red';
        os = os || 'Firmware embebido';
      }
    }

    if (!os) {
      if (has(80) || has(443)) os = 'Desconocido (servidor web)';
      else os = 'Desconocido';
    }

    return {
      os,
      deviceType: deviceType || null,
      confidence: signals.length >= 2 ? 'alta' : signals.length === 1 ? 'media' : 'baja',
      signals
    };
  };


  /**
   * Enriquece un host descubierto con MAC, hostname, SO, etc.
   * @private
   */
methods._enrichDiscoveredHost = async function(host, neighborTable, onProgress, options = {}) {
    host.hostnames = host.hostnames || (host.hostname ? [host.hostname] : []);
    host.netbiosName = host.netbiosName || null;
    host.netbiosGroup = host.netbiosGroup || null;
    host.ttl = host.ttl ?? null;
    host.os = host.os || null;
    host.deviceType = host.deviceType || null;
    host.osSignals = host.osSignals || [];
    host.openPorts = host.openPorts || [];
    host.enrichmentSource = host.enrichmentSource || [];

    const addSource = (s) => {
      if (s && !host.enrichmentSource.includes(s)) host.enrichmentSource.push(s);
    };

    const addHostname = (name) => {
      if (!name || name === host.ip) return;
      if (!host.hostname) host.hostname = name;
      if (!host.hostnames.includes(name)) host.hostnames.push(name);
    };

    const signal = getSignal(options);
    if (isAborted(signal)) return;

    try {
      const pingResult = await this._pingHostNative(host.ip, 2000, signal);
      if (pingResult.ttl) host.ttl = pingResult.ttl;
      addSource('ping');
    } catch { /* ignore */ }

    if (isAborted(signal)) return;

    try {
      const wantMac = options.resolveMac !== false;
      const { mac, vendor, nmapData } = await this._resolveMacForHost(
        host.ip,
        neighborTable,
        options.nmapEnabled !== false,
        signal,
        { nmapTimeout: options.nmapTimeout, resolveMac: wantMac }
      );
      if (mac) {
        host.mac = mac;
        neighborTable[host.ip] = mac;
        addSource('neighbor/arp');
      }
      if (vendor) host.vendor = vendor;

      if (nmapData) {
        if (nmapData.mac && !host.mac) host.mac = nmapData.mac;
        if (nmapData.vendor) host.vendor = nmapData.vendor;
        if (nmapData.os) {
          host.os = nmapData.os;
          host.osDetails = nmapData.osDetails;
          addSource('nmap-os');
        }
        if (nmapData.deviceType) host.deviceType = nmapData.deviceType;
        if (nmapData.hostname) addHostname(nmapData.hostname);
        addSource('nmap');
      }
    } catch { /* ignore */ }

    if (isAborted(signal)) return;

    if (!host.os && options.nmapEnabled !== false) {
      try {
        const nmapOnly = await this._nmapEnrichHost(host.ip, signal, { nmapTimeout: options.nmapTimeout });
        if (nmapOnly) {
          if (nmapOnly.mac && !host.mac) host.mac = nmapOnly.mac;
          if (nmapOnly.vendor) host.vendor = nmapOnly.vendor;
          else if (nmapOnly.mac && !host.vendor) host.vendor = this._lookupMacVendor(nmapOnly.mac);
          if (nmapOnly.os) {
            host.os = nmapOnly.os;
            host.osDetails = nmapOnly.osDetails;
            addSource('nmap-os');
          }
          if (nmapOnly.deviceType) host.deviceType = nmapOnly.deviceType;
          if (nmapOnly.hostname) addHostname(nmapOnly.hostname);
          addSource('nmap');
        }
      } catch { /* ignore */ }
    }

    if (isAborted(signal)) return;

    if (options.resolveDns !== false) {
      try {
        const reverseDns = await this.reverseDns(host.ip, { signal });
        if (reverseDns.success && reverseDns.hostnames.length > 0) {
          reverseDns.hostnames.forEach(addHostname);
          addSource('dns-ptr');
        }
      } catch { /* ignore */ }

      if (this.platform === 'win32') {
        try {
          const nsName = await this._resolveHostnameNslookup(host.ip);
          if (nsName) {
            addHostname(nsName);
            addSource('nslookup');
          }
        } catch { /* ignore */ }
      }
    }

    if (this.platform === 'win32' && !host.hostname && options.netbiosEnabled !== false) {
      try {
        const nb = await this._getNetbiosInfo(host.ip);
        if (nb.name) {
          host.netbiosName = nb.name;
          addHostname(nb.name);
          addSource('netbios');
        }
        if (nb.group) host.netbiosGroup = nb.group;
        if (nb.mac && !host.mac) {
          host.mac = nb.mac;
          host.vendor = host.vendor || this._lookupMacVendor(host.mac);
          neighborTable[host.ip] = nb.mac;
        }
      } catch { /* ignore */ }
    }

    if (options.resolveMac !== false && !host.mac && neighborTable[host.ip]) {
      host.mac = neighborTable[host.ip];
      host.vendor = host.vendor || this._lookupMacVendor(host.mac);
    }

    if (isAborted(signal)) return;

    if (options.probePorts !== false) {
      try {
        const customPorts = options.portsToScan ? this._parsePorts(options.portsToScan) : undefined;
        host.openPorts = await this._quickProbePorts(host.ip, customPorts, undefined, signal);
        if (host.openPorts.length > 0) addSource('port-probe');
      } catch { /* ignore */ }
    }

    if (isAborted(signal)) return;

    if (options.osHeuristic !== false && (!host.os || host.os === 'Desconocido')) {
      try {
        const banners = await this._probeOsBanners(host.ip, host.openPorts, signal);
        const osGuess = this._guessOperatingSystem({
          ttl: host.ttl,
          openPorts: host.openPorts,
          vendor: host.vendor,
          netbiosName: host.netbiosName,
          banners
        });
        if (!host.os || host.os === 'Desconocido' || osGuess.confidence !== 'baja') {
          host.os = osGuess.os;
          host.deviceType = host.deviceType || osGuess.deviceType;
          host.osConfidence = osGuess.confidence;
          host.osSignals = osGuess.signals;
          addSource('heuristic');
        }
      } catch { /* ignore */ }
    }

    if (host.mac && !host.vendor) {
      host.vendor = this._lookupMacVendor(host.mac);
    }

    if (onProgress && typeof onProgress === 'function') {
      const parts = [
        host.hostname || host.netbiosName || 'sin nombre',
        host.mac ? `MAC ${host.mac}` : null,
        host.vendor ? host.vendor : null,
        host.os ? host.os : null
      ].filter(Boolean);
      onProgress(`  ${host.ip} → ${parts.join(' | ')}\n`);
    }
  };


  /**
   * Enriquecimiento ligero (modo rápido): ARP, DNS inverso y hostname básico.
   * @private
   */
methods._enrichDiscoveredHostQuick = async function(host, neighborTable, onProgress, options = {}) {
    host.hostnames = host.hostnames || (host.hostname ? [host.hostname] : []);
    host.openPorts = host.openPorts || [];
    const signal = getSignal(options);
    if (isAborted(signal)) return;

    const addHostname = (name) => {
      if (!name || name === host.ip) return;
      if (!host.hostname) host.hostname = name;
      if (!host.hostnames.includes(name)) host.hostnames.push(name);
    };

    if (options.resolveMac !== false && neighborTable[host.ip]) {
      host.mac = neighborTable[host.ip];
      host.vendor = this._lookupMacVendor(host.mac);
    }

    if (options.resolveDns !== false) {
      try {
        const reverseDns = await this.reverseDns(host.ip, { signal });
        if (reverseDns.success && reverseDns.hostnames.length > 0) {
          reverseDns.hostnames.forEach(addHostname);
        }
      } catch { /* ignore */ }

      if (!isAborted(signal) && this.platform === 'win32' && !host.hostname) {
        try {
          const nsName = await this._resolveHostnameNslookup(host.ip);
          if (nsName) addHostname(nsName);
        } catch { /* ignore */ }
      }
    }

    if (host.mac && !host.vendor) {
      host.vendor = this._lookupMacVendor(host.mac);
    }

    if (!host.os) host.os = 'Desconocido';

    if (onProgress && typeof onProgress === 'function') {
      const parts = [
        host.hostname || 'sin nombre',
        host.mac ? `MAC ${host.mac}` : null,
        host.vendor || null
      ].filter(Boolean);
      onProgress(`  ${host.ip} → ${parts.join(' | ')}\n`);
    }
  };


  /**
   * Network scan - Discover hosts in a subnet
   * @param {string} subnet - Subnet in CIDR notation (e.g., "192.168.1.0/24")
   * @param {number} timeout - Timeout per host in ms (default: 1000)
   * @param {Function} onProgress - Callback para actualizaciones en tiempo real (data: string)
   * @param {Object} options - { mode: 'quick' | 'full' }
   * @returns {Promise<Object>} Discovered hosts
   */
methods.networkScan = async function(subnet, timeout = 1000, onProgress = null, options = {}) {
    options = options && typeof options === 'object' ? options : {};
    const signal = getSignal(options);
    if (isAborted(signal)) return cancelledResult();

    const subnetInfo = this.subnetCalc(subnet);
    if (!subnetInfo.success) {
      return subnetInfo;
    }

    // Limit scan to reasonable size
    if (subnetInfo.totalHosts > 1024) {
      return { 
        success: false, 
        error: `Subred demasiado grande (${subnetInfo.totalHosts} hosts). Máximo permitido: 1024 hosts (/22 o mayor)` 
      };
    }

    const scanMode = options.mode === 'quick' ? 'quick' : 'full';
    const isQuick = scanMode === 'quick';
    timeout = clampInt(timeout, 100, 30000, 1000);
    const pingTimeout = options.pingTimeout
      ? clampInt(options.pingTimeout, 100, 30000, timeout)
      : (isQuick ? Math.min(timeout, 450) : timeout);
    const defaultConcurrency = isQuick ? 90 : 50;
    const concurrency = options.concurrency
      ? clampInt(options.concurrency, 1, 500, defaultConcurrency)
      : defaultConcurrency;
    const icmpOnly = toBool(options.icmpOnly, false);

    let discoveryPorts = null;
    if (options.discoveryPorts && !icmpOnly) {
      const parsed = this._parsePorts(options.discoveryPorts);
      if (!parsed.length) return { success: false, error: 'Puertos de descubrimiento no válidos' };
      const limited = limitPortList(parsed, 32);
      if (limited.error) return { success: false, error: limited.error };
      discoveryPorts = limited.ports;
    }

    // Exclusiones (IPs sueltas, rangos a.b.c.d-e / a.b.c.d-w.x.y.z y CIDR)
    const exclusions = parseIpExclusions(options.excludeIps);
    if (exclusions.error) {
      return { success: false, error: exclusions.error };
    }

    const results = {
      success: true,
      subnet: subnet,
      subnetInfo: subnetInfo,
      hosts: [],
      scanTime: 0,
      scannedCount: 0,
      scanMode
    };

    const startTime = Date.now();
    const startIp = this._ipToInt(subnetInfo.firstHost);
    const endIp = this._ipToInt(subnetInfo.lastHost);

    const ipList = [];
    for (let ip = startIp; ip <= endIp; ip++) {
      if (exclusions.ranges.length > 0 && exclusions.ranges.some(([a, b]) => ip >= a && ip <= b)) continue;
      ipList.push(this._intToIp(ip));
    }
    const excludedCount = (endIp - startIp + 1) - ipList.length;

    if (ipList.length === 0) {
      return { success: false, error: 'Todas las IPs de la subred están excluidas' };
    }

    // Reparto del porcentaje: descubrimiento 0-60, enriquecimiento 60-100
    const DISCOVERY_SHARE = 60;
    let currentPercent = 0;
    const progress = (message, percent, stage) => {
      if (typeof percent === 'number') currentPercent = Math.max(currentPercent, Math.min(100, Math.round(percent)));
      emitProgress(onProgress, { ...(message ? { message } : {}), percent: currentPercent, stage });
    };

    progress(`Iniciando escaneo de red (${isQuick ? 'RÁPIDO' : 'COMPLETO'}): ${subnet}\n`, 0, 'discovery');
    progress(`Rango: ${subnetInfo.firstHost} - ${subnetInfo.lastHost} (${ipList.length} hosts${excludedCount > 0 ? `, ${excludedCount} excluidos` : ''})\n`, undefined, 'discovery');
    progress(`Timeout: ${pingTimeout}ms · Lotes de ${concurrency}${icmpOnly ? ' · solo ICMP' : ''}...\n\n`, undefined, 'discovery');

    // Scan in batches
    for (let i = 0; i < ipList.length; i += concurrency) {
      if (isAborted(signal)) {
        results.scanTime = Date.now() - startTime;
        return cancelledResult(results);
      }

      const batch = ipList.slice(i, i + concurrency);
      const batchResults = await Promise.all(
        batch.map(ip => this._quickPing(ip, pingTimeout, { fast: isQuick, icmpOnly, signal, discoveryPorts }))
      );

      if (isAborted(signal)) {
        results.scanTime = Date.now() - startTime;
        return cancelledResult(results);
      }

      batchResults.forEach((result, index) => {
        results.scannedCount++;
        const currentIp = batch[index];
        const progressPct = ((results.scannedCount / ipList.length) * 100).toFixed(1);
        const percent = (results.scannedCount / ipList.length) * DISCOVERY_SHARE;
        
        // Enviar actualización de progreso
        if (result.alive) {
          progress(`✓ ${currentIp} - ACTIVO (${result.time}ms) [${results.scannedCount}/${ipList.length}] ${progressPct}%\n`, percent, 'discovery');
        } else if (results.scannedCount % 10 === 0 || results.scannedCount === ipList.length) {
          // Mostrar progreso cada 10 hosts o al final
          progress(`Escaneando... [${results.scannedCount}/${ipList.length}] ${progressPct}%\n`, percent, 'discovery');
        }
        
        if (result.alive) {
          results.hosts.push({
            ip: currentIp,
            responseTime: result.time,
            hostname: null,
            hostnames: [],
            mac: null,
            vendor: null,
            os: null,
            deviceType: null,
            ttl: null,
            netbiosName: null,
            netbiosGroup: null,
            openPorts: []
          });
        }
      });
    }

    results.scanTime = Date.now() - startTime;

    progress(`\nDescubrimiento completado: ${results.hosts.length} hosts activos de ${ipList.length} (${(results.scanTime / 1000).toFixed(2)}s)\n`, DISCOVERY_SHARE, 'discovery');
    if (isQuick) {
      progress(`Enriquecimiento rápido (ARP + DNS)...\n`, undefined, 'enrichment');
    } else {
      const nmapPath = await this._getNmapPath();
      progress(`Resolviendo MAC, hostname y SO${nmapPath ? ' (nmap + sistema)' : ' (sistema)'}...\n`, undefined, 'enrichment');
    }

    if (isAborted(signal)) return cancelledResult(results);

    const neighborTable = await this._readNeighborTable();

    // Progreso de enriquecimiento: 60 -> 100 según hosts completados
    const totalHosts = results.hosts.length;
    let enrichedCount = 0;
    const enrichPercent = () => (totalHosts === 0
      ? 100
      : DISCOVERY_SHARE + (enrichedCount / totalHosts) * (100 - DISCOVERY_SHARE));
    const enrichProgress = (data) => {
      const message = typeof data === 'string' ? data : (data && data.message) || '';
      progress(message, enrichPercent(), 'enrichment');
    };
    const enrichOptions = { ...options, signal };

    if (isQuick) {
      const enrichConcurrency = 10;
      for (let i = 0; i < results.hosts.length; i += enrichConcurrency) {
        if (isAborted(signal)) return cancelledResult(results);
        const batch = results.hosts.slice(i, i + enrichConcurrency);
        await Promise.all(
          batch.map(host => this._enrichDiscoveredHostQuick(host, neighborTable, enrichProgress, enrichOptions)
            .finally(() => { enrichedCount++; }))
        );
        progress('', enrichPercent(), 'enrichment');
      }
    } else {
      const pingBatch = 8;
      for (let i = 0; i < results.hosts.length; i += pingBatch) {
        if (isAborted(signal)) return cancelledResult(results);
        await Promise.all(
          results.hosts.slice(i, i + pingBatch).map(h => this._pingHostNative(h.ip, 1000, signal))
        );
      }

      const enrichConcurrency = 2;
      for (let i = 0; i < results.hosts.length; i += enrichConcurrency) {
        if (isAborted(signal)) return cancelledResult(results);
        const batch = results.hosts.slice(i, i + enrichConcurrency);
        await Promise.all(
          batch.map(host => this._enrichDiscoveredHost(host, neighborTable, enrichProgress, enrichOptions)
            .finally(() => { enrichedCount++; }))
        );
        progress('', enrichPercent(), 'enrichment');
      }
    }

    if (isAborted(signal)) return cancelledResult(results);

    progress(`\nEscaneo ${isQuick ? 'rápido' : 'completo'} finalizado.\n`, 100, 'done');

    return results;
  };



  /**
   * Quick ping using TCP connection (faster than ICMP ping)
   * @private
   */
  /**
   * Ping a host using the OS ping command
   * @private
   */
methods._pingHostNative = function(ip, timeoutMs, signal = null) {
    return new Promise((resolve) => {
      const safeHost = sanitizeHostArg(typeof ip === 'string' ? ip : '');
      if (!safeHost || isAborted(signal)) {
        return resolve({ alive: false, time: null });
      }
      timeoutMs = clampInt(timeoutMs, 100, 60000, 1000);

      let command;
      let args;

      if (this.platform === 'win32') {
        command = 'ping';
        args = ['-n', '1', '-w', timeoutMs.toString(), safeHost];
      } else if (this.platform === 'darwin') {
        command = 'ping';
        args = ['-c', '1', '-W', timeoutMs.toString(), safeHost];
      } else {
        // Linux ping -W takes seconds, so convert timeoutMs to seconds
        const timeoutSeconds = Math.max(1, Math.round(timeoutMs / 1000));
        command = 'ping';
        args = ['-c', '1', '-W', timeoutSeconds.toString(), safeHost];
      }

      const startTime = Date.now();
      const child = spawn(command, args);
      
      let output = '';
      let settled = false;
      let killTimer = null;
      let offAbort = () => {};
      const settle = (value) => {
        if (settled) return;
        settled = true;
        if (killTimer) clearTimeout(killTimer);
        offAbort();
        resolve(value);
      };

      child.stdout.on('data', (data) => { output += data.toString(); });
      child.stderr.on('data', () => {});

      child.on('close', (code) => {
        const duration = Date.now() - startTime;
        const ttl = this._extractTtlFromPingOutput(output);
        if (code === 0) {
          const isAlive = /TTL=/i.test(output) || /ttl=/i.test(output) || /time=/i.test(output) || /tiempo=/i.test(output);
          if (isAlive) {
            settle({ alive: true, time: duration, ttl });
            return;
          }
        }
        settle({ alive: false, time: null, ttl: null });
      });

      child.on('error', () => {
        settle({ alive: false, time: null });
      });

      offAbort = onAbort(signal, () => {
        try { child.kill(); } catch (e) {}
        settle({ alive: false, time: null, ttl: null });
      });

      // Security timeout
      killTimer = setTimeout(() => {
        if (!child.killed) {
          try {
            child.kill();
          } catch (e) {}
        }
      }, timeoutMs + 500);
    });
  };



  /**
   * Quick check on a TCP port
   * @private
   */
methods._checkTcpPort = function(ip, port, timeoutMs, signal = null) {
    return new Promise((resolve) => {
      if (isAborted(signal)) return resolve({ alive: false, time: null });

      const startTime = Date.now();
      const socket = new net.Socket();
      let settled = false;
      let offAbort = () => {};
      const settle = (value) => {
        if (settled) return;
        settled = true;
        offAbort();
        resolve(value);
      };

      socket.setTimeout(timeoutMs);

      socket.on('connect', () => {
        const time = Date.now() - startTime;
        socket.destroy();
        settle({ alive: true, time });
      });

      socket.on('error', (err) => {
        socket.destroy();
        if (err.code === 'ECONNREFUSED') {
          settle({ alive: true, time: Date.now() - startTime });
        } else {
          settle({ alive: false, time: null });
        }
      });

      socket.on('timeout', () => {
        socket.destroy();
        settle({ alive: false, time: null });
      });

      offAbort = onAbort(signal, () => {
        socket.destroy();
        settle({ alive: false, time: null });
      });

      try {
        socket.connect(port, ip);
      } catch {
        socket.destroy();
        settle({ alive: false, time: null });
      }
    });
  };



  /**
   * Quick ping using hybrid TCP and ICMP methods
   * @private
   */
methods._quickPing = function(ip, timeout, options = {}) {
    const signal = getSignal(options);
    const icmpOnly = !!(options && options.icmpOnly);

    if (isAborted(signal)) {
      return Promise.resolve({ alive: false, time: null });
    }

    // Solo ICMP: sin sondas TCP
    if (icmpOnly) {
      return this._pingHostNative(ip, timeout, signal).then(res => (
        res && res.alive ? res : { alive: false, time: null }
      ));
    }

    const fallback = options.fast ? [80, 443, 445, 135] : [80, 443, 22, 135, 445, 5357];
    const discoveryPorts = Array.isArray(options.discoveryPorts) && options.discoveryPorts.length
      ? options.discoveryPorts
      : fallback;

    if (options.fast) {
      return new Promise((resolve) => {
        let settled = false;
        let offAbort = () => {};
        const finishAlive = (result) => {
          if (settled || !result?.alive) return;
          settled = true;
          clearTimeout(timer);
          offAbort();
          resolve(result);
        };
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            offAbort();
            resolve({ alive: false, time: null });
          }
        }, timeout);

        offAbort = onAbort(signal, () => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve({ alive: false, time: null });
          }
        });

        this._pingHostNative(ip, timeout, signal).then(finishAlive);
        discoveryPorts.forEach((port) => {
          this._checkTcpPort(ip, port, Math.min(timeout, 320), signal).then(finishAlive);
        });
      });
    }

    return new Promise(async (resolve) => {
      let resolved = false;
      const done = (result) => {
        if (resolved) return;
        if (result.alive) {
          resolved = true;
          resolve(result);
        }
      };

      const icmpPromise = this._pingHostNative(ip, timeout, signal).then(res => {
        done(res);
        return res;
      });

      const tcpPromises = discoveryPorts.map(port => {
        return this._checkTcpPort(ip, port, timeout, signal).then(res => {
          done(res);
          return res;
        });
      });

      await Promise.all([icmpPromise, ...tcpPromises]);
      if (!resolved) {
        resolve({ alive: false, time: null });
      }
    });
  };

module.exports = methods;
