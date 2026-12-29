/**
 * subnetMath.js — Funciones puras (solo IPv4) para la calculadora de subredes.
 * No dependen de React ni de Electron: se pueden probar en Node directamente.
 *
 * Los enteros de 32 bits se manejan siempre como Number sin signo (0 .. 4294967295).
 */

import { translateOr } from '../../../i18n/translate';

const tt = (key, fallback, params) => translateOr(`tools.${key}`, fallback, params);

const MAX_U32 = 0xFFFFFFFF;

/** IPv4 "a.b.c.d" estricto → entero sin signo, o null si no es válida. */
export function parseIPv4(text) {
  const parts = String(text ?? '').trim().split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = value * 256 + octet;
  }
  return value;
}

/** Entero sin signo → "a.b.c.d". */
export function intToIPv4(value) {
  const n = Number(value) >>> 0;
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}

export const prefixToMask = (prefix) => (prefix <= 0 ? 0 : (MAX_U32 << (32 - prefix)) >>> 0);

/**
 * "a.b.c.d/n" → { ip, prefix } (ip como entero). Si `allowBare` y no hay prefijo, usa /32.
 * Devuelve null si es inválido.
 */
export function parseCidr(text, { allowBare = false } = {}) {
  const raw = String(text ?? '').trim();
  if (!raw) return null;
  const [ipPart, prefixPart, ...rest] = raw.split('/');
  if (rest.length) return null;
  const ip = parseIPv4(ipPart);
  if (ip == null) return null;
  if (prefixPart === undefined) return allowBare ? { ip, prefix: 32 } : null;
  if (!/^\d{1,2}$/.test(prefixPart.trim())) return null;
  const prefix = Number(prefixPart);
  if (prefix < 0 || prefix > 32) return null;
  return { ip, prefix };
}

/** Descripción completa de un bloque (red + prefijo). La IP se alinea a la red. */
export function describeBlock(ip, prefix) {
  const mask = prefixToMask(prefix);
  const network = (ip & mask) >>> 0;
  const size = 2 ** (32 - prefix);
  const broadcast = network + size - 1;
  const usable = prefix >= 31 ? (prefix === 32 ? 1 : 2) : size - 2;
  const first = prefix < 31 ? network + 1 : network;
  const last = prefix < 31 ? broadcast - 1 : broadcast;
  return {
    cidr: `${intToIPv4(network)}/${prefix}`,
    prefix,
    network: intToIPv4(network),
    broadcast: intToIPv4(broadcast),
    mask: intToIPv4(mask),
    wildcard: intToIPv4(~mask >>> 0),
    firstHost: intToIPv4(first),
    lastHost: intToIPv4(last),
    total: size,
    usable,
    _network: network,
    _broadcast: broadcast
  };
}

/** Broadcast dirigido de una cadena CIDR (p. ej. el cidr de una interfaz) o null. */
export function broadcastOfCidr(cidr) {
  const parsed = parseCidr(cidr);
  if (!parsed) return null;
  return describeBlock(parsed.ip, parsed.prefix).broadcast;
}

/**
 * Divide un CIDR en subredes de prefijo `newPrefix`.
 * @returns {{ ok: boolean, error?: string, subnets?: object[], count?: number, truncated?: boolean, parent?: object }}
 */
export function splitByPrefix(cidr, newPrefix, limit = 1024) {
  const parsed = parseCidr(cidr);
  if (!parsed) return { ok: false, error: tt('subnet.errInvalid', 'CIDR inválido. Usa el formato 192.168.1.0/24.') };
  const target = Number(newPrefix);
  if (!Number.isInteger(target) || target < parsed.prefix || target > 32) {
    return { ok: false, error: tt('subnet.errPrefix', `El nuevo prefijo debe estar entre /${parsed.prefix} y /32.`, { prefix: parsed.prefix }) };
  }
  const parent = describeBlock(parsed.ip, parsed.prefix);
  const count = 2 ** (target - parsed.prefix);
  const shown = Math.min(count, Math.max(1, limit));
  const step = 2 ** (32 - target);
  const subnets = [];
  for (let i = 0; i < shown; i += 1) {
    subnets.push({ index: i + 1, ...describeBlock(parent._network + i * step, target) });
  }
  return { ok: true, parent, subnets, count, truncated: shown < count, newPrefix: target };
}

/**
 * Divide un CIDR en (al menos) `count` subredes iguales: usa la potencia de 2 inmediata
 * y devuelve solo las `count` primeras; el resto queda como espacio libre.
 */
export function splitByCount(cidr, count, limit = 1024) {
  const parsed = parseCidr(cidr);
  if (!parsed) return { ok: false, error: tt('subnet.errInvalid', 'CIDR inválido. Usa el formato 192.168.1.0/24.') };
  const wanted = Number(count);
  if (!Number.isInteger(wanted) || wanted < 1) {
    return { ok: false, error: tt('subnet.errCount', 'El número de subredes debe ser un entero mayor o igual que 1.') };
  }
  const bits = wanted <= 1 ? 0 : Math.ceil(Math.log2(wanted));
  const newPrefix = parsed.prefix + bits;
  if (newPrefix > 32) {
    return { ok: false, error: tt('subnet.errSplit', `No se puede dividir un /${parsed.prefix} en ${wanted} subredes (máximo ${2 ** (32 - parsed.prefix)}).`, { prefix: parsed.prefix, count: wanted, max: 2 ** (32 - parsed.prefix) }) };
  }
  const full = splitByPrefix(cidr, newPrefix, Math.min(wanted, limit));
  if (!full.ok) return full;
  return {
    ...full,
    count: wanted,
    truncated: wanted > limit,
    spare: 2 ** bits - wanted
  };
}

/** Rango [start, end] (enteros) → lista mínima de bloques CIDR. */
export function rangeToCidrs(start, end) {
  const blocks = [];
  let cursor = start;
  while (cursor <= end) {
    // Mayor bloque alineado en `cursor`
    let size = cursor === 0 ? 2 ** 32 : ((cursor & -cursor) >>> 0);
    while (size > end - cursor + 1) size /= 2;
    blocks.push(describeBlock(cursor, 32 - Math.log2(size)));
    cursor += size;
  }
  return blocks;
}

/**
 * Rango de IPs ("a.b.c.d" a "e.f.g.h") → CIDRs.
 * @returns {{ ok: boolean, error?: string, blocks?: object[], total?: number }}
 */
export function ipRangeToCidrs(startText, endText) {
  const start = parseIPv4(startText);
  const end = parseIPv4(endText);
  if (start == null) return { ok: false, error: tt('subnet.errStart', 'La IP inicial no es válida.') };
  if (end == null) return { ok: false, error: tt('subnet.errEnd', 'La IP final no es válida.') };
  if (start > end) return { ok: false, error: tt('subnet.errOrder', 'La IP inicial debe ser menor o igual que la final.') };
  const blocks = rangeToCidrs(start, end).map((b, i) => ({ index: i + 1, ...b }));
  return { ok: true, blocks, total: end - start + 1 };
}

/**
 * Resume varios CIDR/IP (una por línea, coma o espacio):
 *  - `blocks`: lista mínima y exacta (fusiona solapes y adyacentes, sin añadir direcciones).
 *  - `supernet`: el CIDR único más pequeño que los contiene a todos (puede incluir direcciones de más).
 */
export function summarizeCidrs(text) {
  const tokens = String(text ?? '').split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
  const invalid = [];
  const ranges = [];
  tokens.forEach((token) => {
    const parsed = parseCidr(token, { allowBare: true });
    if (!parsed) {
      invalid.push(token);
      return;
    }
    const block = describeBlock(parsed.ip, parsed.prefix);
    ranges.push([block._network, block._broadcast]);
  });
  if (!ranges.length) {
    return { ok: false, error: tt('subnet.errSummarize', 'No hay ningún CIDR válido que resumir.'), invalid };
  }

  ranges.sort((a, b) => a[0] - b[0]);
  const merged = [];
  ranges.forEach(([start, end]) => {
    const last = merged[merged.length - 1];
    if (last && start <= last[1] + 1) {
      if (end > last[1]) last[1] = end;
    } else {
      merged.push([start, end]);
    }
  });

  const blocks = [];
  merged.forEach(([start, end]) => rangeToCidrs(start, end).forEach((b) => blocks.push(b)));
  blocks.forEach((b, i) => { b.index = i + 1; });

  const lowest = merged[0][0];
  const highest = merged[merged.length - 1][1];
  const diff = (lowest ^ highest) >>> 0;
  const supernetPrefix = diff === 0 ? 32 : Math.clz32(diff);
  const supernet = describeBlock(lowest, supernetPrefix);
  const covered = merged.reduce((acc, [s, e]) => acc + (e - s + 1), 0);

  return {
    ok: true,
    inputs: ranges.length,
    invalid,
    blocks,
    supernet,
    covered,
    extra: supernet.total - covered
  };
}

/**
 * Lista las IPs utilizables de un CIDR (máx. `limit`).
 * @returns {{ ok: boolean, error?: string, hosts?: string[], total?: number, truncated?: boolean }}
 */
export function listHosts(cidr, limit = 1024) {
  const parsed = parseCidr(cidr);
  if (!parsed) return { ok: false, error: tt('subnet.errCidr', 'CIDR inválido.') };
  const block = describeBlock(parsed.ip, parsed.prefix);
  const first = parsed.prefix < 31 ? block._network + 1 : block._network;
  const last = parsed.prefix < 31 ? block._broadcast - 1 : block._broadcast;
  const total = last - first + 1;
  const shown = Math.min(total, Math.max(1, limit));
  const hosts = [];
  for (let i = 0; i < shown; i += 1) hosts.push(intToIPv4(first + i));
  return { ok: true, hosts, total, truncated: shown < total };
}
