const { execFile } = require('child_process');
const net = require('net');
const dns = require('dns').promises;
const http = require('http');
const https = require('https');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { promisify } = require('util');
const execFileAsync = promisify(execFile);
const { assertSafeOutboundUrl, isBlockedMetadataHost, isPrivateHost } = require('../../utils/ssrf-guard');
const { resolveLocalBind } = require('./connectivity-args');
const {
  HOST_KEY_PROBES,
  describeHostKey,
  formatKnownHostsLine,
  validateKnownHostsPath,
  buildSshConnectOptions
} = require('./ssh-hostkey');

const methods = {};

// ---------------------------------------------------------------------------
// Helpers locales (no dependen de otros módulos de network-tools)
// ---------------------------------------------------------------------------

/** Entero acotado; undefined/NaN => def. */
function clampInt(value, min, max, def) {
  if (value === undefined || value === null || value === '') return def;
  const n = Number(value);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

/** @returns {AbortSignal|null} */
function getSignal(options) {
  const s = options && typeof options === 'object' ? options.signal : null;
  return s && typeof s.aborted === 'boolean' ? s : null;
}

function isAborted(options) {
  const s = getSignal(options);
  return !!(s && s.aborted);
}

const CANCELLED = () => ({ success: false, cancelled: true, error: 'Operación cancelada' });

/**
 * Parsea una lista de IPs de resolvers (coma/espacio). Devuelve { servers } o { error }.
 */
function parseResolverList(value, maxItems = 4) {
  if (value === undefined || value === null || value === '') return { servers: null };
  const items = (Array.isArray(value) ? value : String(value).split(/[\s,;]+/))
    .map(v => String(v).trim())
    .filter(Boolean);
  if (!items.length) return { servers: null };
  if (items.length > maxItems) return { error: `Máximo ${maxItems} resolvers` };
  for (const ip of items) {
    if (net.isIP(ip) === 0) return { error: `Resolver inválido: ${ip}` };
  }
  return { servers: items };
}


  /**
   * Resolves MAC Address to IP Address by looking up the local ARP table
   * @param {string} mac - MAC Address
   * @returns {Promise<Object>} IP address resolved
   */
methods.findIpByMac = async function(mac, options) {
    if (!mac || typeof mac !== 'string') {
      return { success: false, error: 'MAC inválida' };
    }
    if (isAborted(options)) return CANCELLED();
    const cleanMac = mac.replace(/[:-]/g, '').toUpperCase();

    return new Promise((resolve) => {
      const execOpts = { timeout: 5000, windowsHide: true };
      const signal = getSignal(options);
      if (signal) execOpts.signal = signal;
      execFile('arp', ['-a'], execOpts, (err, stdout, stderr) => {
        if (err) {
          if (isAborted(options)) return resolve(CANCELLED());
          return resolve({ success: false, error: err.message });
        }

        const lines = stdout.split('\n');
        for (const line of lines) {
          const trimmed = line.trim().toLowerCase();
          const cleanLine = trimmed.replace(/[:-]/g, '');

          if (cleanLine.includes(cleanMac.toLowerCase())) {
            const ipMatch = trimmed.match(/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})/);
            if (ipMatch) {
              return resolve({ success: true, ip: ipMatch[1] });
            }
          }
        }

        resolve({ success: false, error: 'No se encontró la dirección IP en la tabla ARP' });
      });
    });
  };


  /**
   * Nombre DNS seguro para consultas que no pasan por un shell.
   * @private
   */
methods._isSafeDnsName = function(name) {
    if (!name || typeof name !== 'string') return false;
    const d = name.trim().replace(/\.$/, '');
    if (!d || d.length > 253 || d.includes('..')) return false;
    return /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/.test(d);
  };


  /**
   * Host aceptable para una conexión directa (IP o nombre DNS).
   * @private
   */
methods._isSafeConnectTarget = function(host) {
    if (!host || typeof host !== 'string') return false;
    const value = host.trim();
    if (this._isValidIp(value)) return true;
    return this._isSafeDnsName(value);
  };


  /**
   * ¿La IP v4 cae dentro del CIDR?
   */
methods.ipInCidr = function(ip, cidr) {
    const calc = this.subnetCalc(cidr);
    if (!calc.success) return calc;
    const cleanIp = String(ip || '').trim();
    if (!this._isValidIp(cleanIp) || cleanIp.includes(':')) {
      return { success: false, error: 'IP inválida' };
    }
    const ipInt = this._ipToInt(cleanIp);
    const network = this._ipToInt(calc.networkAddress);
    const broadcast = this._ipToInt(calc.broadcastAddress);
    return {
      ...calc,
      queryIp: cleanIp,
      contains: ipInt >= network && ipInt <= broadcast
    };
  };


  /**
   * Resuelve un tipo de registro con un Resolver concreto.
   * @private
   */
methods._resolveTyped = async function(domain, type, servers, opts) {
    const { Resolver } = require('dns').promises;
    const resolver = new Resolver({
      timeout: clampInt(opts && opts.timeout, 200, 60000, 4000),
      tries: clampInt(opts && opts.tries, 1, 5, 1)
    });
    if (servers && servers.length) resolver.setServers(servers);
    const signal = getSignal(opts);
    if (signal && signal.aborted) {
      const abortErr = new Error('Operación cancelada');
      abortErr.code = 'ECANCELLED';
      throw abortErr;
    }
    const onAbort = () => { try { resolver.cancel(); } catch (_) { /* ignore */ } };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    try {
      return await this._resolveTypedWith(resolver, domain, type);
    } finally {
      if (signal) signal.removeEventListener('abort', onAbort);
    }
  };

/** @private */
methods._resolveTypedWith = async function(resolver, domain, type) {
    const recordType = String(type || 'A').toUpperCase();
    switch (recordType) {
      case 'A':
        return (await resolver.resolve4(domain)).map(value => ({ type: 'A', value }));
      case 'AAAA':
        return (await resolver.resolve6(domain)).map(value => ({ type: 'AAAA', value }));
      case 'MX':
        return (await resolver.resolveMx(domain)).map(r => ({ type: 'MX', value: r.exchange, priority: r.priority }));
      case 'TXT':
        return (await resolver.resolveTxt(domain)).map(r => ({ type: 'TXT', value: r.join(' ') }));
      case 'NS':
        return (await resolver.resolveNs(domain)).map(value => ({ type: 'NS', value }));
      case 'CNAME':
        return (await resolver.resolveCname(domain)).map(value => ({ type: 'CNAME', value }));
      default:
        throw new Error(`Tipo de registro no soportado: ${recordType}`);
    }
  };


  /**
   * Misma consulta DNS contra el resolver del sistema y tres públicos.
   */
methods.dnsCompare = async function(domain, type = 'A', options) {
    const name = String(domain || '').trim().replace(/\.$/, '');
    if (!this._isSafeDnsName(name)) {
      return { success: false, error: 'Dominio inválido' };
    }
    if (isAborted(options)) return CANCELLED();
    const recordType = String(type || 'A').toUpperCase();
    let targets = [
      { id: 'system', label: 'Sistema', servers: null },
      { id: 'cloudflare', label: 'Cloudflare', servers: ['1.1.1.1'] },
      { id: 'google', label: 'Google', servers: ['8.8.8.8'] },
      { id: 'quad9', label: 'Quad9', servers: ['9.9.9.9'] }
    ];
    const custom = options && Array.isArray(options.resolvers) ? options.resolvers : null;
    if (custom && custom.length) {
      if (custom.length > 12) {
        return { success: false, error: 'Máximo 12 resolvers' };
      }
      const built = [];
      for (let i = 0; i < custom.length; i += 1) {
        const item = custom[i];
        const rawIp = item && typeof item === 'object' ? item.ip : item;
        const ipText = String(rawIp === undefined || rawIp === null ? '' : rawIp).trim();
        const rawLabel = item && typeof item === 'object' && item.label ? String(item.label).trim().slice(0, 40) : '';
        if (!ipText || ipText.toLowerCase() === 'system') {
          built.push({ id: `custom-${i + 1}`, label: rawLabel || 'Sistema', servers: null });
          continue;
        }
        const parsed = parseResolverList(ipText, 4);
        if (parsed.error) return { success: false, error: parsed.error };
        built.push({ id: `custom-${i + 1}`, label: rawLabel || ipText, servers: parsed.servers });
      }
      targets = built;
    }
    const dnsOpts = {
      timeout: options ? options.timeout : undefined,
      tries: options ? options.tries : undefined,
      signal: getSignal(options)
    };
    const resolvers = await Promise.all(targets.map(async (target) => {
      const started = Date.now();
      try {
        const records = await this._resolveTyped(name, recordType, target.servers, dnsOpts);
        return {
          id: target.id,
          label: target.label,
          servers: target.servers || [],
          success: records.length > 0,
          records,
          queryTime: Date.now() - started,
          error: records.length ? null : 'Sin registros'
        };
      } catch (err) {
        return {
          id: target.id,
          label: target.label,
          servers: target.servers || [],
          success: false,
          records: [],
          queryTime: Date.now() - started,
          error: err.code || err.message || 'Error DNS'
        };
      }
    }));
    if (isAborted(options)) return CANCELLED();
    return { success: true, domain: name, type: recordType, resolvers };
  };


  /**
   * MX, SPF, DMARC y DKIM opcional de un dominio.
   */
methods.mailDns = async function(domain, dkimSelector, options) {
    const name = String(domain || '').trim().replace(/\.$/, '').toLowerCase();
    if (!this._isSafeDnsName(name)) {
      return { success: false, error: 'Dominio inválido' };
    }
    // Selector(es) DKIM: uno o varios separados por coma/espacio.
    const rawSelector = dkimSelector ? String(dkimSelector).trim() : '';
    const selectors = [];
    if (rawSelector) {
      const parts = rawSelector.split(/[\s,;]+/).filter(Boolean);
      if (parts.length > 10) {
        return { success: false, error: 'Máximo 10 selectores DKIM' };
      }
      for (const part of parts) {
        if (!/^[A-Za-z0-9._-]{1,64}$/.test(part)) {
          return { success: false, error: 'Selector DKIM inválido' };
        }
        if (!selectors.includes(part)) selectors.push(part);
      }
    }
    const resolverParsed = parseResolverList(options ? options.resolver : undefined, 4);
    if (resolverParsed.error) {
      return { success: false, error: resolverParsed.error };
    }
    const servers = resolverParsed.servers;
    if (isAborted(options)) return CANCELLED();

    const dnsOpts = { signal: getSignal(options) };
    const load = async (host, recordType) => {
      try {
        return await this._resolveTyped(host, recordType, servers, dnsOpts);
      } catch (err) {
        return { error: err.code || err.message || 'Error DNS' };
      }
    };
    const recordsOf = (res) => (Array.isArray(res) ? res.map(r => r.value) : []);
    const errorOf = (res) => (Array.isArray(res) ? null : res.error);

    const checkMtaSts = !!(options && options.checkMtaSts);
    const checkBimi = !!(options && options.checkBimi);
    const checkTlsRpt = !!(options && options.checkTlsRpt);

    const [mx, txt, dmarc, dkimLoaded, mtaStsTxt, bimiTxt, tlsRptTxt] = await Promise.all([
      load(name, 'MX'),
      load(name, 'TXT'),
      load(`_dmarc.${name}`, 'TXT'),
      Promise.all(selectors.map(sel => load(`${sel}._domainkey.${name}`, 'TXT'))),
      checkMtaSts ? load(`_mta-sts.${name}`, 'TXT') : null,
      checkBimi ? load(`default._bimi.${name}`, 'TXT') : null,
      checkTlsRpt ? load(`_smtp._tls.${name}`, 'TXT') : null
    ]);
    if (isAborted(options)) return CANCELLED();
    const txtRecords = Array.isArray(txt) ? txt : [];

    const dkimResults = selectors.map((sel, i) => ({
      selector: sel,
      records: recordsOf(dkimLoaded[i]),
      error: errorOf(dkimLoaded[i])
    }));
    const single = selectors.length <= 1;
    const firstDkim = dkimLoaded[0];

    const result = {
      success: true,
      domain: name,
      mx: Array.isArray(mx) ? mx : [],
      mxError: Array.isArray(mx) ? null : mx.error,
      spf: txtRecords.filter(r => /^v=spf1\b/i.test(r.value)).map(r => r.value),
      txtError: Array.isArray(txt) ? null : txt.error,
      dmarc: Array.isArray(dmarc) ? dmarc.map(r => r.value) : [],
      dmarcError: Array.isArray(dmarc) ? null : dmarc.error,
      dkimSelector: selectors.length ? selectors.join(',') : null,
      // Un solo selector (o ninguno): formato antiguo (array de strings).
      // Varios selectores: array por selector [{selector, records, error}].
      dkim: single ? recordsOf(firstDkim) : dkimResults,
      dkimError: single && firstDkim && !Array.isArray(firstDkim) ? firstDkim.error : null,
      dkimSelectors: selectors,
      dkimResults,
      resolver: servers ? servers.join(', ') : null,
      mtaSts: null,
      bimi: null,
      tlsRpt: null
    };

    if (checkBimi) {
      result.bimi = {
        checked: true,
        records: recordsOf(bimiTxt).filter(v => /^v=BIMI1\b/i.test(v)),
        error: errorOf(bimiTxt)
      };
    }
    if (checkTlsRpt) {
      result.tlsRpt = {
        checked: true,
        records: recordsOf(tlsRptTxt).filter(v => /^v=TLSRPTv1\b/i.test(v)),
        error: errorOf(tlsRptTxt)
      };
    }
    if (checkMtaSts) {
      const stsRecords = recordsOf(mtaStsTxt).filter(v => /^v=STSv1\b/i.test(v));
      const policyUrl = `https://mta-sts.${name}/.well-known/mta-sts.txt`;
      const fetched = await this._httpsGetText(policyUrl, { signal: getSignal(options), timeout: 8000, maxBytes: 65536 });
      if (isAborted(options)) return CANCELLED();
      const policy = { url: policyUrl, success: false, error: null, raw: null, version: null, mode: null, mx: [], maxAge: null };
      if (fetched.success) {
        policy.success = true;
        policy.raw = fetched.text;
        for (const line of fetched.text.split(/\r?\n/)) {
          const m = line.match(/^\s*([A-Za-z_-]+)\s*:\s*(.*?)\s*$/);
          if (!m) continue;
          const key = m[1].toLowerCase();
          if (key === 'version') policy.version = m[2];
          else if (key === 'mode') policy.mode = m[2].toLowerCase();
          else if (key === 'mx' && policy.mx.length < 50) policy.mx.push(m[2]);
          else if (key === 'max_age') {
            const n = Number(m[2]);
            policy.maxAge = Number.isFinite(n) ? n : null;
          }
        }
      } else {
        policy.error = fetched.error || 'No se pudo obtener la política';
      }
      result.mtaSts = {
        checked: true,
        txt: stsRecords,
        txtError: errorOf(mtaStsTxt),
        policy
      };
    }

    return result;
  };


  /**
   * GET JSON por HTTPS, siguiendo solo redirecciones públicas.
   * @private
   */
methods._httpsGetJson = function(url, redirectsLeft = 4, signal = null) {
    const guard = assertSafeOutboundUrl(url, { allowPrivate: false, allowLoopback: false });
    if (!guard.ok) {
      return Promise.resolve({ success: false, error: guard.error });
    }
    if (signal && signal.aborted) {
      return Promise.resolve(CANCELLED());
    }
    return new Promise((resolve) => {
      let onAbort = null;
      const cleanup = () => {
        if (signal && onAbort) signal.removeEventListener('abort', onAbort);
      };
      const done = resolve;
      resolve = (value) => { cleanup(); done(value); };
      const req = https.get(url, {
        headers: {
          Accept: 'application/rdap+json, application/json',
          'User-Agent': 'NodeTerm-NetworkTools/1.0'
        },
        timeout: 12000
      }, (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          if (redirectsLeft <= 0) {
            resolve({ success: false, error: 'Demasiadas redirecciones' });
            return;
          }
          let next;
          try {
            next = new URL(res.headers.location, url).toString();
          } catch {
            resolve({ success: false, error: 'Redirección inválida' });
            return;
          }
          if (!next.startsWith('https:')) {
            resolve({ success: false, error: 'Redirección no HTTPS bloqueada' });
            return;
          }
          resolve(this._httpsGetJson(next, redirectsLeft - 1));
          return;
        }
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          if (status < 200 || status >= 300) {
            resolve({ success: false, error: `RDAP respondió HTTP ${status}` });
            return;
          }
          try {
            resolve({ success: true, json: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
          } catch {
            resolve({ success: false, error: 'Respuesta RDAP no es JSON' });
          }
        });
      });
      req.on('error', (err) => resolve({ success: false, error: err.message }));
      req.on('timeout', () => {
        req.destroy();
        resolve({ success: false, error: 'Tiempo de espera agotado' });
      });
      if (signal) {
        onAbort = () => {
          resolve(CANCELLED());
          req.destroy();
        };
        signal.addEventListener('abort', onAbort, { once: true });
      }
    });
  };


  /**
   * GET de texto por HTTPS (sin seguir redirecciones; usado para la política MTA-STS).
   * Protegido por el SSRF guard (solo destinos públicos) y, además, la resolución DNS
   * del socket rechaza IPs privadas/loopback/metadata (anti DNS-rebinding).
   * @private
   */
methods._httpsGetText = function(url, opts = {}) {
    const guard = assertSafeOutboundUrl(url, { allowPrivate: false, allowLoopback: false });
    if (!guard.ok) {
      return Promise.resolve({ success: false, error: guard.error });
    }
    const signal = opts.signal || null;
    if (signal && signal.aborted) return Promise.resolve(CANCELLED());
    const timeout = clampInt(opts.timeout, 1000, 60000, 8000);
    const maxBytes = clampInt(opts.maxBytes, 1024, 1024 * 1024, 65536);

    const safeLookup = (hostname, lookupOpts, cb) => {
      require('dns').lookup(hostname, lookupOpts, (err, address, family) => {
        if (err) return cb(err, address, family);
        const list = Array.isArray(address) ? address.map(a => a.address) : [address];
        const bad = list.find(a => isPrivateHost(a) || isBlockedMetadataHost(a));
        if (bad) {
          const e = new Error('Destino bloqueado (IP privada o metadata)');
          e.code = 'ESSRF';
          return cb(e);
        }
        return cb(null, address, family);
      });
    };

    return new Promise((resolve) => {
      let settled = false;
      let onAbort = null;
      let req = null;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        if (signal && onAbort) signal.removeEventListener('abort', onAbort);
        resolve(value);
      };
      try {
        req = https.get(url, {
          headers: { Accept: 'text/plain, */*', 'User-Agent': 'NodeTerm-NetworkTools/1.0' },
          timeout,
          lookup: safeLookup,
          agent: false
        }, (res) => {
          const status = res.statusCode || 0;
          if (status < 200 || status >= 300) {
            res.resume();
            finish({ success: false, error: `HTTP ${status}${status >= 300 && status < 400 ? ' (redirección no permitida)' : ''}` });
            req.destroy();
            return;
          }
          const chunks = [];
          let size = 0;
          res.on('data', (chunk) => {
            size += chunk.length;
            if (size > maxBytes) {
              finish({ success: false, error: 'Respuesta demasiado grande' });
              req.destroy();
              return;
            }
            chunks.push(chunk);
          });
          res.on('end', () => finish({ success: true, text: Buffer.concat(chunks).toString('utf8') }));
          res.on('error', (err) => finish({ success: false, error: err.message }));
        });
      } catch (err) {
        finish({ success: false, error: err.message });
        return;
      }
      req.on('error', (err) => finish({ success: false, error: err.message || 'Error de red' }));
      req.on('timeout', () => {
        finish({ success: false, error: 'Tiempo de espera agotado' });
        req.destroy();
      });
      if (signal) {
        onAbort = () => {
          finish(CANCELLED());
          req.destroy();
        };
        signal.addEventListener('abort', onAbort, { once: true });
      }
    });
  };


  /**
   * Resume un documento RDAP de IP.
   * @private
   */
methods._summarizeRdap = function(json) {
    const doc = json && typeof json === 'object' ? json : {};
    const cidrs = (Array.isArray(doc.cidr0_cidrs) ? doc.cidr0_cidrs : []).map((c) => {
      if (c && c.v4prefix) return `${c.v4prefix}/${c.length}`;
      if (c && c.v6prefix) return `${c.v6prefix}/${c.length}`;
      return null;
    }).filter(Boolean);
    const organizations = [];
    for (const ent of Array.isArray(doc.entities) ? doc.entities : []) {
      const rows = ent && Array.isArray(ent.vcardArray) ? ent.vcardArray[1] : null;
      if (Array.isArray(rows)) {
        const fn = rows.find(row => Array.isArray(row) && row[0] === 'fn' && row[3]);
        if (fn) {
          organizations.push(String(fn[3]));
          continue;
        }
      }
      if (ent && ent.handle) organizations.push(String(ent.handle));
    }
    return {
      name: doc.name || doc.handle || null,
      handle: doc.handle || null,
      type: doc.type || null,
      country: doc.country || null,
      startAddress: doc.startAddress || null,
      endAddress: doc.endAddress || null,
      cidrs,
      organizations,
      port43: doc.port43 || null
    };
  };


  /**
   * WHOIS de IP vía RDAP.
   */
methods.whoisIp = async function(ip, options) {
    const clean = String(ip || '').trim();
    if (!this._isValidIp(clean)) {
      return { success: false, error: 'IP inválida' };
    }
    const fetched = await this._httpsGetJson(`https://rdap.org/ip/${encodeURIComponent(clean)}`, 4, getSignal(options));
    if (!fetched.success) return fetched;
    return { success: true, ip: clean, ...this._summarizeRdap(fetched.json) };
  };


  /**
   * Sigue redirecciones HTTP sin el cliente automático de Node.
   */
methods.redirectChain = async function(url, options) {
    let current = String(url || '').trim();
    if (!current) return { success: false, error: 'URL inválida', hops: [] };
    if (!/^https?:\/\//i.test(current)) current = `https://${current}`;
    const opts = options && typeof options === 'object' ? options : {};
    const signal = getSignal(opts);
    if (signal && signal.aborted) return { ...CANCELLED(), hops: [] };

    const max = clampInt(opts.maxHops, 1, 30, 10);
    const method = String(opts.method || 'GET').toUpperCase() === 'HEAD' ? 'HEAD' : 'GET';
    const timeout = clampInt(opts.timeout, 1000, 120000, 10000);
    const verifyTls = opts.verifyTls === true || opts.verifyTls === 'true';
    const reqHeaders = this._sanitizeRequestHeaders(opts.headers, opts.userAgent);

    const hops = [];
    for (let i = 0; i < max; i += 1) {
      if (signal && signal.aborted) return { ...CANCELLED(), hops };
      const guard = this._assertHttpToolUrl(current);
      if (!guard.ok) {
        return { success: false, error: `URL bloqueada: ${guard.error}`, hops };
      }
      const started = Date.now();
      const response = await this._chainRequest(current, { method, timeout, verifyTls, headers: reqHeaders.headers, signal });
      const elapsed = Date.now() - started;
      if (signal && signal.aborted) return { ...CANCELLED(), hops };
      if (!response.success) {
        hops.push({ url: current, error: response.error || 'Error HTTP', elapsed, time: elapsed });
        return { success: false, error: response.error || 'Error HTTP', hops };
      }
      const location = response.location || null;
      hops.push({
        url: current,
        statusCode: response.statusCode,
        location,
        elapsed,
        time: elapsed
      });
      const isRedirect = response.statusCode >= 300 && response.statusCode < 400 && location;
      if (!isRedirect) {
        return { success: true, hops, finalUrl: current };
      }
      try {
        const next = new URL(location, current);
        // No reenviar credenciales a otro origen.
        if (new URL(current).origin !== next.origin) {
          reqHeaders.headers = this._stripSensitiveHeaders(reqHeaders.headers);
        }
        current = next.toString();
      } catch {
        return { success: false, error: 'Location inválido', hops };
      }
    }
    return { success: false, error: 'Demasiadas redirecciones', hops };
  };


  /**
   * Cabeceras de petición aportadas por el usuario: nombres/valores validados.
   * @private
   * @returns {{headers: Object}}
   */
methods._sanitizeRequestHeaders = function(headers, userAgent) {
    const out = {};
    let entries = [];
    if (typeof headers === 'string') {
      entries = headers.split(/\r?\n/).map((line) => {
        const idx = line.indexOf(':');
        return idx > 0 ? [line.slice(0, idx), line.slice(idx + 1)] : null;
      }).filter(Boolean);
    } else if (headers && typeof headers === 'object' && !Array.isArray(headers)) {
      entries = Object.entries(headers);
    }
    const forbidden = new Set(['host', 'content-length', 'transfer-encoding', 'connection', 'upgrade', 'te', 'trailer', 'expect']);
    for (const [rawName, rawValue] of entries.slice(0, 30)) {
      const name = String(rawName).trim();
      if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,64}$/.test(name)) continue;
      if (forbidden.has(name.toLowerCase())) continue;
      if (rawValue === undefined || rawValue === null) continue;
      // eslint-disable-next-line no-control-regex
      const value = String(rawValue).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 2048);
      if (!value) continue;
      out[name] = value;
    }
    if (userAgent !== undefined && userAgent !== null && String(userAgent).trim()) {
      // eslint-disable-next-line no-control-regex
      const ua = String(userAgent).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 512);
      if (ua) {
        for (const key of Object.keys(out)) {
          if (key.toLowerCase() === 'user-agent') delete out[key];
        }
        out['User-Agent'] = ua;
      }
    }
    return { headers: out };
  };

/** @private */
methods._stripSensitiveHeaders = function(headers) {
    const out = {};
    for (const [k, v] of Object.entries(headers || {})) {
      const lower = k.toLowerCase();
      if (lower === 'authorization' || lower === 'cookie' || lower === 'proxy-authorization') continue;
      out[k] = v;
    }
    return out;
  };


  /**
   * Una petición HTTP(S) que NO sigue redirecciones; no descarga el cuerpo.
   * Respeta AbortSignal (destruye la petición).
   * @private
   */
methods._chainRequest = function(url, { method = 'GET', timeout = 10000, verifyTls = false, headers = {}, signal = null } = {}) {
    return new Promise((resolve) => {
      let settled = false;
      let req = null;
      let onAbort = null;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        if (signal && onAbort) signal.removeEventListener('abort', onAbort);
        resolve(value);
      };
      try {
        const parsed = new URL(url);
        const isHttps = parsed.protocol === 'https:';
        const hostname = parsed.hostname.replace(/^\[|\]$/g, '');
        const reqHeaders = { 'User-Agent': 'NodeTerm-NetworkTools/1.0', Accept: '*/*' };
        for (const [k, v] of Object.entries(headers || {})) {
          for (const existing of Object.keys(reqHeaders)) {
            if (existing.toLowerCase() === k.toLowerCase()) delete reqHeaders[existing];
          }
          reqHeaders[k] = v;
        }
        const reqOptions = {
          method,
          hostname,
          port: parsed.port || (isHttps ? 443 : 80),
          path: (parsed.pathname || '/') + parsed.search,
          timeout,
          headers: reqHeaders,
          agent: false
        };
        if (isHttps) {
          reqOptions.rejectUnauthorized = !!verifyTls;
          if (net.isIP(hostname) === 0) reqOptions.servername = hostname;
          if (!verifyTls) reqOptions.checkServerIdentity = () => undefined;
        }
        const lib = isHttps ? https : http;
        req = lib.request(reqOptions, (res) => {
          const location = res.headers && (res.headers.location || res.headers.Location);
          const payload = {
            success: true,
            statusCode: res.statusCode,
            statusMessage: res.statusMessage,
            location
          };
          res.resume();
          res.destroy();
          finish(payload);
        });
        req.on('error', (err) => finish({ success: false, error: err.message }));
        req.on('timeout', () => {
          req.destroy();
          finish({ success: false, error: 'Timeout de conexion' });
        });
        if (signal) {
          onAbort = () => {
            finish(CANCELLED());
            try { req.destroy(); } catch (_) { /* ignore */ }
          };
          signal.addEventListener('abort', onAbort, { once: true });
        }
        req.end();
      } catch (err) {
        finish({ success: false, error: err.message });
      }
    });
  };


  /**
   * Fingerprint OpenSSH de una clave de host en formato wire.
   * @private
   */
methods._describeHostKey = function(key) {
    return describeHostKey(key);
  };


  /**
   * Una conexión SSH que se corta al recibir la clave. No autentica.
   * @private
   */
methods._captureSshHostKey = function({ host, port, timeoutMs, algorithms, localAddress, family, signal }) {
    return new Promise((resolve) => {
      let settled = false;
      let captured = null;
      let ident = '';
      let identDone = false;
      let timer = null;
      let conn = null;
      let onAbort = null;
      const finish = (payload) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (signal && onAbort) signal.removeEventListener('abort', onAbort);
        try { if (conn) conn.end(); } catch { /* ignore */ }
        try { socket.destroy(); } catch { /* socket ya cerrado */ }
        resolve(payload);
      };

      const socket = net.connect({
        host,
        port,
        localAddress: localAddress || undefined,
        family: family || undefined
      });
      const origEmit = socket.emit.bind(socket);
      socket.emit = (event, ...args) => {
        if (!identDone && event === 'data' && args[0]) {
          ident += Buffer.isBuffer(args[0]) ? args[0].toString('utf8') : String(args[0]);
          const nl = ident.indexOf('\n');
          if (nl !== -1) {
            ident = ident.slice(0, nl).replace(/\r$/, '').slice(0, 240);
            identDone = true;
            socket.emit = origEmit;
          }
        }
        return origEmit(event, ...args);
      };

      let Client;
      try {
        ({ Client } = require('ssh2'));
      } catch {
        return finish({ error: 'El módulo ssh2 no está disponible' });
      }

      conn = new Client();
      timer = setTimeout(() => finish({ error: 'Tiempo de espera agotado' }), timeoutMs);
      if (signal) {
        onAbort = () => finish({ cancelled: true, error: 'Operación cancelada' });
        signal.addEventListener('abort', onAbort, { once: true });
      }
      socket.on('error', (err) => {
        if (captured) return finish({ key: captured, banner: ident || null });
        finish({ error: err.message || 'No se pudo conectar' });
      });
      conn.on('error', (err) => {
        if (captured) return finish({ key: captured, banner: ident || null });
        finish({ error: err?.message || 'No se pudo leer la clave del host' });
      });
      conn.on('ready', () => finish({ error: 'La conexión continuó sin capturar la clave' }));

      const connectOpts = buildSshConnectOptions({
        sock: socket,
        host,
        port,
        timeoutMs,
        algorithms,
        onKey: (key) => {
          captured = Buffer.isBuffer(key) ? Buffer.from(key) : Buffer.from(String(key));
        }
      });
      try {
        conn.connect(connectOpts);
      } catch (err) {
        finish({ error: err?.message || 'No se pudo iniciar la conexión SSH' });
      }
    });
  };


  /**
   * Lee el banner SSH y las claves del host. No intenta autenticarse.
   */
methods.sshFingerprint = async function(host, port = 22, options) {
    const cleanHost = String(host || '').trim();
    const cleanPort = Number(port);
    if (!this._isSafeConnectTarget(cleanHost)) {
      return { success: false, error: 'Host inválido' };
    }
    if (!Number.isInteger(cleanPort) || cleanPort < 1 || cleanPort > 65535) {
      return { success: false, error: 'Puerto inválido' };
    }
    const opts = options && typeof options === 'object' ? options : {};
    const signal = getSignal(opts);
    if (signal && signal.aborted) return CANCELLED();
    const timeoutMs = clampInt(opts.timeout, 1000, 120000, 8000);
    const hostKeyAlgorithm = opts.hostKeyAlgorithm ? String(opts.hostKeyAlgorithm).trim() : '';
    if (hostKeyAlgorithm && !/^[A-Za-z0-9@._-]{1,64}$/.test(hostKeyAlgorithm)) {
      return { success: false, error: 'Algoritmo de clave de host inválido' };
    }
    const compareKnownHosts = opts.compareKnownHosts === true || opts.compareKnownHosts === 'true';
    const family = Number(opts.ipVersion) === 6 ? 6 : (Number(opts.ipVersion) === 4 ? 4 : null);

    let connectHost = cleanHost;
    if (family) {
      const current = net.isIP(cleanHost);
      if (current && current !== family) {
        return { success: false, error: 'La dirección no coincide con la familia IP elegida' };
      }
      if (!current) {
        try {
          const looked = await dns.lookup(cleanHost, { family });
          connectHost = looked.address;
        } catch (err) {
          return { success: false, error: err?.message || 'No se pudo resolver el host' };
        }
      }
    }

    let localAddress = null;
    if (opts.localAddress) {
      const bind = resolveLocalBind(opts.localAddress, os.networkInterfaces(), family || net.isIP(connectHost) || null);
      if (bind.error) return { success: false, error: bind.error };
      localAddress = bind.address;
    }

    const pathCheck = validateKnownHostsPath(opts.knownHostsPath);
    if (pathCheck.error) return { success: false, error: pathCheck.error };
    if (compareKnownHosts && pathCheck.file) {
      try {
        const stat = await fs.promises.stat(pathCheck.file);
        if (!stat.isFile() || stat.size > 8 * 1024 * 1024) {
          return { success: false, error: 'known_hosts no es un fichero legible' };
        }
        await fs.promises.access(pathCheck.file, fs.constants.R_OK);
      } catch {
        return { success: false, error: 'No se puede leer el fichero known_hosts indicado' };
      }
    }

    const probes = hostKeyAlgorithm ? [[hostKeyAlgorithm]] : HOST_KEY_PROBES;
    const captured = await Promise.all(probes.map((algorithms) => this._captureSshHostKey({
      host: connectHost,
      port: cleanPort,
      timeoutMs,
      algorithms,
      localAddress,
      family: family || undefined,
      signal
    })));
    if (signal && signal.aborted) return CANCELLED();

    const keys = [];
    const seen = new Set();
    let banner = null;
    let lastError = null;
    for (const item of captured) {
      if (item && item.cancelled) return CANCELLED();
      if (item && item.banner && !banner) banner = item.banner;
      if (item && item.key) {
        const described = this._describeHostKey(item.key);
        if (seen.has(described.fingerprintSha256)) continue;
        seen.add(described.fingerprintSha256);
        keys.push({
          ...described,
          knownHostsLine: formatKnownHostsLine(cleanHost, cleanPort, described)
        });
      } else if (item && item.error) {
        lastError = item.error;
      }
    }
    if (!keys.length) {
      return { success: false, error: lastError || 'No se pudo leer la clave del host' };
    }

    const primary = keys[0];
    const result = {
      success: true,
      host: cleanHost,
      port: cleanPort,
      banner,
      ...primary,
      keys
    };
    if (!compareKnownHosts) return result;
    const knownHosts = await this._checkKnownHosts(cleanHost, cleanPort, keys, signal, pathCheck.file);
    return { ...result, knownHosts };
  };


  /**
   * Parsea el contenido de un known_hosts y devuelve las claves que aplican a host:port.
   * Soporta patrones separados por coma, comodines (* ?), negación (!), `[host]:port`
   * y hosts hasheados (`|1|salt|hash`, HMAC-SHA1).
   * @private
   * @returns {Array<{keyType: string, fingerprintSha256: string}>}
   */
methods._parseKnownHosts = function(content, host, port) {
    const lowerHost = String(host || '').toLowerCase();
    const candidates = port === 22 ? [lowerHost] : [`[${lowerHost}]:${port}`];
    // Algunas instalaciones guardan "[host]:22" explícito.
    if (port === 22) candidates.push(`[${lowerHost}]:22`);

    const globToRegex = (pattern) => new RegExp(
      `^${pattern.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\[/g, '\\[').replace(/\]/g, '\\]').replace(/\*/g, '.*').replace(/\?/g, '.')}$`,
      'i'
    );
    const matchesHashed = (token) => {
      const parts = token.split('|'); // ['', '1', salt, hash]
      if (parts.length !== 4 || parts[1] !== '1') return false;
      let salt;
      let expected;
      try {
        salt = Buffer.from(parts[2], 'base64');
        expected = Buffer.from(parts[3], 'base64');
      } catch {
        return false;
      }
      if (!salt.length || !expected.length) return false;
      return candidates.some((cand) => {
        const digest = crypto.createHmac('sha1', salt).update(cand).digest();
        return digest.length === expected.length && crypto.timingSafeEqual(digest, expected);
      });
    };
    const matchesPattern = (pattern) => candidates.some((cand) => {
      if (/[*?]/.test(pattern)) return globToRegex(pattern).test(cand);
      return pattern.toLowerCase() === cand;
    });

    const entries = [];
    const seen = new Set();
    for (const rawLine of String(content || '').split(/\r?\n/)) {
      let line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      let marker = null;
      if (line.startsWith('@')) {
        const sp = line.search(/\s/);
        if (sp === -1) continue;
        marker = line.slice(0, sp);
        line = line.slice(sp).trim();
      }
      // Las claves de CA y las revocadas no son claves de host aceptadas.
      if (marker) continue;
      const fields = line.split(/\s+/);
      if (fields.length < 3) continue;
      const [hostsField, keyType, b64] = fields;

      let applies = false;
      if (hostsField.startsWith('|')) {
        applies = matchesHashed(hostsField);
      } else {
        const tokens = hostsField.split(',').filter(Boolean);
        let positive = false;
        let negated = false;
        for (const token of tokens) {
          if (token.startsWith('!')) {
            if (matchesPattern(token.slice(1))) negated = true;
          } else if (matchesPattern(token)) {
            positive = true;
          }
        }
        applies = positive && !negated;
      }
      if (!applies) continue;

      let blob;
      try {
        blob = Buffer.from(b64, 'base64');
      } catch {
        continue;
      }
      if (!blob.length) continue;
      const described = this._describeHostKey(blob);
      const entry = {
        keyType: described.keyType !== 'desconocido' ? described.keyType : keyType,
        fingerprintSha256: described.fingerprintSha256
      };
      const id = `${entry.keyType}|${entry.fingerprintSha256}`;
      if (seen.has(id)) continue;
      seen.add(id);
      entries.push(entry);
    }
    return entries;
  };


  /**
   * Compara la clave capturada con ~/.ssh/known_hosts.
   * @private
   */
methods._checkKnownHosts = async function(host, port, key, signal, filePath = null) {
    const base = { checked: true, entries: [], file: filePath || null };
    const described = (Array.isArray(key) ? key : [key]).filter(Boolean).map((item) => (
      item && item.fingerprintSha256 ? item : this._describeHostKey(item)
    ));
    let content;
    try {
      const file = filePath || path.join(os.homedir(), '.ssh', 'known_hosts');
      base.file = file;
      const stat = await fs.promises.stat(file);
      if (!stat.isFile() || stat.size > 8 * 1024 * 1024) {
        return { ...base, status: 'unavailable' };
      }
      content = await fs.promises.readFile(file, 'utf8');
    } catch {
      return { ...base, status: 'unavailable' };
    }
    if (signal && signal.aborted) return { ...base, status: 'unavailable' };
    const entries = this._parseKnownHosts(content, host, port);
    if (!entries.length) return { ...base, status: 'unknown', keys: described.map((item) => ({ ...item, status: 'unknown' })) };
    const perKey = described.map((item) => {
      if (entries.some((entry) => entry.fingerprintSha256 === item.fingerprintSha256)) {
        return { ...item, status: 'match' };
      }
      if (entries.some((entry) => entry.keyType === item.keyType)) {
        return { ...item, status: 'mismatch' };
      }
      return { ...item, status: 'unknown' };
    });
    let status = 'unknown';
    if (perKey.some((item) => item.status === 'match')) status = 'match';
    else if (perKey.some((item) => item.status === 'mismatch')) status = 'mismatch';
    return { ...base, entries, status, keys: perKey };
  };


  /**
   * Vecinos IP/MAC de esta máquina.
   */
methods.getNeighbors = async function(options) {
    if (isAborted(options)) return { ...CANCELLED(), neighbors: [] };
    const table = await this._readNeighborTable();
    if (isAborted(options)) return { ...CANCELLED(), neighbors: [] };
    const neighbors = Object.entries(table)
      .filter(([ip]) => this._isValidIp(ip) && !String(ip).includes(':'))
      .map(([ip, mac]) => ({ ip, mac }))
      .sort((a, b) => this._ipToInt(a.ip) - this._ipToInt(b.ip));
    return { success: true, neighbors };
  };


  /** @private */
methods._parseWindowsRoutes = function(stdout) {
    const routes = [];
    for (const line of String(stdout || '').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || !trimmed.includes('|')) continue;
      const parts = trimmed.split('|');
      if (parts.length < 4) continue;
      const metric = parts.pop();
      const iface = parts.pop();
      const gateway = parts.pop();
      const destination = parts.join('|');
      if (!destination) continue;
      routes.push({
        destination,
        gateway: gateway || '',
        interface: iface || '',
        metric: metric === '' || Number.isNaN(Number(metric)) ? null : Number(metric)
      });
    }
    return routes;
  };


  /** @private */
methods._parseLinuxRoutes = function(stdout) {
    const routes = [];
    for (const line of String(stdout || '').split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const tokens = trimmed.split(/\s+/);
      const destination = tokens[0] === 'default' ? '0.0.0.0/0' : tokens[0];
      const via = trimmed.match(/\svia\s+(\S+)/);
      const dev = trimmed.match(/\sdev\s+(\S+)/);
      const metric = trimmed.match(/\smetric\s+(\d+)/);
      routes.push({
        destination,
        gateway: via ? via[1] : 'on-link',
        interface: dev ? dev[1] : '',
        metric: metric ? Number(metric[1]) : null
      });
    }
    return routes;
  };


  /** @private */
methods._parseBsdRoutes = function(stdout) {
    const routes = [];
    for (const line of String(stdout || '').split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || /^Destination/i.test(trimmed) || /^Routing/i.test(trimmed) || /^Internet/i.test(trimmed)) continue;
      const parts = trimmed.split(/\s+/);
      if (parts.length < 4 || !/^(\d|default)/.test(parts[0])) continue;
      routes.push({
        destination: parts[0] === 'default' ? '0.0.0.0/0' : parts[0],
        gateway: parts[1],
        interface: parts[3] || '',
        metric: null
      });
    }
    return routes;
  };


  /**
   * Tabla de rutas de esta máquina. El comando no incorpora entrada del usuario.
   */
methods.getLocalRoutes = async function(options) {
    if (isAborted(options)) return { ...CANCELLED(), routes: [] };
    const signalOpt = getSignal(options);
    try {
      if (this.platform === 'win32') {
        const script = [
          '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)',
          'Get-NetRoute -AddressFamily IPv4 | ForEach-Object { "$($_.DestinationPrefix)|$($_.NextHop)|$($_.InterfaceAlias)|$($_.RouteMetric)" }'
        ].join('; ');
        const { stdout } = await new Promise((resolve, reject) => {
          execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
            timeout: 20000,
            maxBuffer: 4 * 1024 * 1024,
            windowsHide: true,
            ...(signalOpt ? { signal: signalOpt } : {})
          }, (err, out, errOut) => {
            if (err) reject(err);
            else resolve({ stdout: out, stderr: errOut });
          });
        });
        return { success: true, routes: this._parseWindowsRoutes(stdout) };
      }
      if (this.platform === 'linux') {
        const { stdout } = await execFileAsync('ip', ['-4', 'route'], { timeout: 8000, ...(signalOpt ? { signal: signalOpt } : {}) });
        return { success: true, routes: this._parseLinuxRoutes(stdout) };
      }
      const { stdout } = await execFileAsync('netstat', ['-rn', '-f', 'inet'], { timeout: 8000, ...(signalOpt ? { signal: signalOpt } : {}) });
      return { success: true, routes: this._parseBsdRoutes(stdout) };
    } catch (err) {
      if (isAborted(options)) return { ...CANCELLED(), routes: [] };
      return { success: false, error: err.message || 'No se pudo leer la tabla de rutas', routes: [] };
    }
  };

module.exports = methods;
