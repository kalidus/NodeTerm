/**
 * Armado de argumentos de ping y traceroute, y validación de origen local.
 * No ejecuta binarios: el servicio solo hace spawn con el resultado.
 */

const net = require('net');

function clampInt(value, min, max, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function clampFloat(value, min, max, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function toBool(value) {
  return value === true || value === 1 || value === '1' || value === 'true';
}

function familyOf(addr) {
  if (!addr || typeof addr !== 'object') return null;
  if (addr.family === 4 || addr.family === 'IPv4') return 4;
  if (addr.family === 6 || addr.family === 'IPv6') return 6;
  return net.isIP(addr.address) || null;
}

function canonAddr(value) {
  return String(value || '').split('%')[0].trim().toLowerCase();
}

function indexInterfaces(interfaces) {
  const byName = new Map();
  const byAddress = new Map();
  if (!interfaces || typeof interfaces !== 'object') return { byName, byAddress };
  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!name || !Array.isArray(addrs)) continue;
    const list = [];
    for (const addr of addrs) {
      if (!addr || !addr.address) continue;
      const family = familyOf(addr);
      if (!family) continue;
      const entry = { name, address: addr.address, family, internal: !!addr.internal };
      list.push(entry);
      byAddress.set(canonAddr(addr.address), entry);
    }
    if (list.length) byName.set(name, list);
  }
  return { byName, byAddress };
}

function findInterface(byName, source) {
  if (byName.has(source)) return { name: source, addrs: byName.get(source) };
  const lower = source.toLowerCase();
  const matches = [];
  for (const [name, addrs] of byName) {
    if (name.toLowerCase() === lower) matches.push({ name, addrs });
  }
  return matches.length === 1 ? matches[0] : null;
}

function pickAddress(addrs, ipVersion) {
  const wanted = ipVersion === 6 ? 6 : (ipVersion === 4 ? 4 : null);
  const pool = wanted ? addrs.filter((a) => a.family === wanted) : addrs;
  if (!pool.length) return null;
  return pool.find((a) => !a.internal) || pool[0];
}

/**
 * Origen permitido: nombre de interfaz de este equipo, o una dirección asignada a una.
 * No acepta una IP arbitraria (eso sería suplantación).
 * @returns {{empty:true}|{error:string}|{kind:'iface'|'addr', arg:string, address:string|null, via:string|null}}
 */
function resolveLocalSource(source, { platform = 'linux', interfaces = null, ipVersion = null } = {}) {
  const raw = typeof source === 'string' ? source.trim() : '';
  if (!raw) return { empty: true };
  if (raw.length > 128 || raw.startsWith('-') || /[;&|`$<>\\"'\u0000-\u001f]/.test(raw)) {
    return { error: 'El origen no es una interfaz ni una dirección de este equipo' };
  }

  const { byName, byAddress } = indexInterfaces(interfaces);
  const iface = findInterface(byName, raw);
  const wantAddr = platform !== 'linux';

  if (iface) {
    const picked = pickAddress(iface.addrs, ipVersion);
    if (wantAddr) {
      if (!picked) return { error: 'La interfaz no tiene una dirección utilizable para esta familia IP' };
      return { kind: 'addr', arg: picked.address, address: picked.address, via: iface.name };
    }
    return { kind: 'iface', arg: iface.name, address: picked ? picked.address : null, via: iface.name };
  }

  const addr = byAddress.get(canonAddr(raw));
  if (!addr) return { error: 'El origen no es una interfaz ni una dirección de este equipo' };
  if (ipVersion && addr.family !== ipVersion) {
    return { error: 'La dirección local no es de la familia IP elegida' };
  }
  return { kind: 'addr', arg: addr.address, address: addr.address, via: addr.name };
}

/** Dirección local para socket.bind / localAddress. Un nombre de interfaz se resuelve a una IP. */
function resolveLocalBind(source, interfaces, family = null) {
  const resolved = resolveLocalSource(source, { platform: 'bind', interfaces, ipVersion: family || null });
  if (resolved.empty) return { address: null };
  if (resolved.error) return { error: resolved.error };
  if (!resolved.address) return { error: 'La interfaz no tiene una dirección utilizable para esta familia IP' };
  return { address: resolved.address };
}

function formatCommand(command, args) {
  return [command, ...args].map((part) => (/[\s"]/.test(part) ? `"${part}"` : part)).join(' ');
}

function pushIgnored(ignored, option, reason) {
  ignored.push({ option, reason });
}

function dscpToTos(value) {
  if (value === undefined || value === null || value === '') return null;
  return clampInt(value, 0, 63, null) << 2;
}

/**
 * @returns {{error?:string, command?:string, args?:string[], ignored:Array, commandLine?:string}}
 */
function buildPingInvocation({ platform, host, count, timeout, options = {}, interfaces = null }) {
  const ignored = [];
  const size = clampInt(options.size, 1, 65500, null);
  const interval = clampFloat(options.interval, 0.2, 60, null);
  const ttl = clampInt(options.ttl, 1, 255, null);
  const ipVersion = Number(options.ipVersion) === 6 ? 6 : (Number(options.ipVersion) === 4 ? 4 : null);
  const noDns = toBool(options.noDns);
  const dontFragment = toBool(options.dontFragment);
  const timestamp = toBool(options.timestamp);
  const tos = dscpToTos(options.dscp);

  const source = resolveLocalSource(options.source, { platform, interfaces, ipVersion });
  if (source.error) return { error: source.error, ignored };

  let command = 'ping';
  const args = [];

  if (platform === 'win32') {
    args.push('-n', String(count), '-w', String(timeout * 1000));
    if (ipVersion) args.push(ipVersion === 6 ? '-6' : '-4');
    if (size) args.push('-l', String(size));
    if (ttl) args.push('-i', String(ttl));
    if (interval) pushIgnored(ignored, 'interval', 'Windows no admite intervalo entre paquetes');
    if (noDns) pushIgnored(ignored, 'noDns', 'Windows ya muestra la IP; ping -n es el número de paquetes');
    if (dontFragment) args.push('-f');
    if (timestamp) pushIgnored(ignored, 'timestamp', 'Windows no marca la hora de cada respuesta');
    if (tos != null) {
      if (ipVersion === 6) pushIgnored(ignored, 'dscp', 'En Windows el TOS solo aplica a IPv4');
      else args.push('-v', String(tos));
    }
    if (!source.empty) args.push('-S', source.arg);
  } else if (platform === 'darwin') {
    command = ipVersion === 6 ? 'ping6' : 'ping';
    args.push('-c', String(count));
    if (command === 'ping') args.push('-W', String(timeout * 1000));
    if (size) args.push('-s', String(size));
    if (interval) args.push('-i', String(interval));
    if (ttl) args.push(command === 'ping6' ? '-h' : '-m', String(ttl));
    if (noDns) args.push('-n');
    if (dontFragment) {
      if (command === 'ping6') pushIgnored(ignored, 'dontFragment', 'En macOS el bit DF solo está en ping (IPv4)');
      else args.push('-D');
    }
    if (timestamp) pushIgnored(ignored, 'timestamp', 'macOS usa -D para no fragmentar, no para la hora');
    if (tos != null) {
      if (command === 'ping6') pushIgnored(ignored, 'dscp', 'ping6 de macOS no admite TOS');
      else args.push('-z', String(tos));
    }
    if (!source.empty) args.push('-S', source.arg);
  } else {
    args.push('-c', String(count), '-W', String(timeout));
    if (ipVersion) args.push(ipVersion === 6 ? '-6' : '-4');
    if (size) args.push('-s', String(size));
    if (interval) args.push('-i', String(interval));
    if (ttl) args.push('-t', String(ttl));
    if (noDns) args.push('-n');
    if (dontFragment) args.push('-M', 'do');
    if (timestamp) args.push('-D');
    if (tos != null) args.push('-Q', String(tos));
    if (!source.empty) args.push('-I', source.arg);
  }

  args.push(host);
  return { command, args, ignored, commandLine: formatCommand(command, args) };
}

/**
 * @returns {{error?:string, command?:string, args?:string[], ignored:Array, commandLine?:string}}
 */
function buildTracerouteInvocation({
  platform,
  host,
  maxHops,
  options = {},
  interfaces = null
}) {
  const ignored = [];
  const hops = clampInt(maxHops, 1, 255, 30);
  const hopTimeout = clampInt(options.hopTimeout, 1, 30, 3);
  const noDns = toBool(options.noDns);
  const protoRaw = typeof options.protocol === 'string' ? options.protocol.trim().toLowerCase() : '';
  const protocol = ['icmp', 'udp', 'tcp'].includes(protoRaw) ? protoRaw : null;
  const probePort = clampInt(options.port, 1, 65535, null);
  const queries = clampInt(options.queries, 1, 10, null);
  const firstHop = clampInt(options.firstHop, 1, hops, null);
  const size = clampInt(options.size, 28, 65000, null);
  const ipVersion = Number(options.ipVersion) === 6 ? 6 : (Number(options.ipVersion) === 4 ? 4 : null);
  const dontFragment = toBool(options.dontFragment);
  const resolveAs = toBool(options.resolveAs);

  const source = resolveLocalSource(options.source, {
    platform: platform === 'linux' ? 'linux' : 'bind',
    interfaces,
    ipVersion
  });
  if (source.error) return { error: source.error, ignored };

  let command;
  const args = [];

  if (platform === 'win32') {
    command = 'tracert';
    args.push('-h', String(hops), '-w', String(hopTimeout * 1000));
    if (noDns) args.push('-d');
    if (ipVersion) args.push(ipVersion === 6 ? '-6' : '-4');
    if (queries && queries !== 3) pushIgnored(ignored, 'queries', 'tracert no admite el número de sondas');
    if (protocol && protocol !== 'icmp') pushIgnored(ignored, 'protocol', 'tracert siempre usa ICMP');
    if (probePort) pushIgnored(ignored, 'port', 'tracert no admite puerto de destino');
    if (firstHop && firstHop > 1) pushIgnored(ignored, 'firstHop', 'tracert no admite el primer salto');
    if (size) pushIgnored(ignored, 'size', 'tracert no admite el tamaño del paquete');
    if (dontFragment) pushIgnored(ignored, 'dontFragment', 'tracert no admite el bit DF');
    if (resolveAs) pushIgnored(ignored, 'resolveAs', 'tracert no resuelve el sistema autónomo');
    if (!source.empty) {
      const v6 = net.isIP(source.arg) === 6 || ipVersion === 6;
      if (!v6) pushIgnored(ignored, 'source', 'tracert solo admite dirección de origen en IPv6');
      else {
        if (!args.includes('-6')) args.push('-6');
        args.push('-S', source.arg);
      }
    }
    args.push(host);
  } else {
    command = 'traceroute';
    args.push('-m', String(hops), '-w', String(hopTimeout));
    if (firstHop && firstHop > 1) args.push('-f', String(firstHop));
    if (noDns) args.push('-n');
    if (queries) args.push('-q', String(queries));
    if (ipVersion) args.push(ipVersion === 6 ? '-6' : '-4');
    if (protocol === 'icmp') args.push('-I');
    else if (protocol === 'tcp') {
      if (platform === 'darwin') pushIgnored(ignored, 'protocol', 'El traceroute de macOS no admite TCP');
      else {
        args.push('-T');
        if (probePort) args.push('-p', String(probePort));
      }
    } else if (probePort) {
      args.push('-p', String(probePort));
    }
    if (dontFragment) {
      if (platform === 'linux') args.push('-F');
      else pushIgnored(ignored, 'dontFragment', 'Este traceroute no admite el bit DF');
    }
    if (resolveAs) {
      if (platform === 'linux') args.push('-A');
      else pushIgnored(ignored, 'resolveAs', 'La resolución de AS solo está en el traceroute de Linux');
    }
    if (!source.empty) {
      if (platform === 'linux' && source.kind === 'iface') args.push('-i', source.arg);
      else if (source.address) args.push('-s', source.address);
      else pushIgnored(ignored, 'source', 'La interfaz no tiene una dirección utilizable');
    }
    args.push(host);
    if (size) args.push(String(size));
  }

  return { command, args, ignored, commandLine: formatCommand(command, args) };
}

function clampScanDelay(value) {
  return clampInt(value, 0, 1000, 0);
}

function clampBannerTimeout(value) {
  return clampInt(value, 200, 10000, 2000);
}

function clampNmapTimeout(value) {
  return clampInt(value, 5, 30, 12);
}

function limitPortList(ports, max = 32) {
  if (!ports || !ports.length) return { ports: null };
  if (ports.length > max) return { error: `Demasiados puertos de descubrimiento (máximo ${max})` };
  return { ports };
}

module.exports = {
  buildPingInvocation,
  buildTracerouteInvocation,
  resolveLocalSource,
  resolveLocalBind,
  clampScanDelay,
  clampBannerTimeout,
  clampNmapTimeout,
  limitPortList,
  dscpToTos
};
