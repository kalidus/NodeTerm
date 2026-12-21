/**
 * Descripción de claves de host SSH y opciones de la sonda.
 * La sonda no autentica: hostVerifier rechaza la clave antes de cualquier login.
 */

const crypto = require('crypto');
const net = require('net');
const os = require('os');
const path = require('path');

const HOST_KEY_PROBES = [
  ['ssh-ed25519'],
  ['ecdsa-sha2-nistp256'],
  ['ecdsa-sha2-nistp384'],
  ['ecdsa-sha2-nistp521'],
  ['rsa-sha2-512', 'rsa-sha2-256', 'ssh-rsa']
];

const CURVE_BITS = {
  nistp256: 256,
  nistp384: 384,
  nistp521: 521
};

function readMpint(buf, offset) {
  if (offset + 4 > buf.length) return null;
  const len = buf.readUInt32BE(offset);
  const start = offset + 4;
  if (len <= 0 || len > 8192 || start + len > buf.length) return null;
  return { value: buf.subarray(start, start + len), next: start + len };
}

function mpintBits(value) {
  let bytes = value;
  if (bytes.length && bytes[0] === 0x00) bytes = bytes.subarray(1);
  if (!bytes.length) return null;
  let bits = bytes.length * 8;
  for (let mask = 0x80; mask > 0 && (bytes[0] & mask) === 0; mask >>= 1) bits -= 1;
  return bits > 0 ? bits : null;
}

function describeHostKey(key) {
  const buf = Buffer.isBuffer(key) ? key : Buffer.from(String(key || ''));
  const sha = crypto.createHash('sha256').update(buf).digest('base64').replace(/=+$/, '');
  const md5 = crypto.createHash('md5').update(buf).digest('hex').match(/.{2}/g).join(':');
  const sha1 = crypto.createHash('sha1').update(buf).digest('hex').match(/.{2}/g).join(':');
  let keyType = 'desconocido';
  let keyBits = null;
  let keyCurve = null;

  const header = readMpint(buf, 0);
  if (header) {
    const type = header.value.toString('utf8');
    if (/^[a-z0-9@._-]+$/i.test(type)) keyType = type;
    if (keyType === 'ssh-ed25519') {
      keyBits = 256;
    } else if (keyType.startsWith('ecdsa-sha2-')) {
      keyCurve = keyType.slice('ecdsa-sha2-'.length);
      keyBits = CURVE_BITS[keyCurve] || null;
    } else if (keyType === 'ssh-rsa' || keyType === 'rsa-sha2-256' || keyType === 'rsa-sha2-512') {
      const exponent = readMpint(buf, header.next);
      const modulus = exponent && readMpint(buf, exponent.next);
      if (modulus) keyBits = mpintBits(modulus.value);
    }
  }

  return {
    keyType,
    fingerprintSha256: `SHA256:${sha}`,
    fingerprintMd5: md5,
    fingerprintSha1: sha1,
    keyBits,
    keyCurve,
    publicKey: buf.toString('base64')
  };
}

function formatKnownHostsLine(host, port, described) {
  const cleanHost = String(host || '').trim();
  const cleanPort = Number(port) || 22;
  const v6 = net.isIP(cleanHost) === 6 || cleanHost.includes(':');
  const token = (cleanPort !== 22 || v6) ? `[${cleanHost}]:${cleanPort}` : cleanHost;
  return `${token} ${described.keyType} ${described.publicKey}`;
}

function validateKnownHostsPath(input) {
  if (input == null || input === '') return { file: null };
  const raw = String(input).trim();
  if (!raw || raw.length > 4096 || raw.includes('\0') || raw.startsWith('-')) {
    return { error: 'Ruta de known_hosts no válida' };
  }
  const expanded = raw === '~' || raw.startsWith('~/')
    ? path.join(os.homedir(), raw.slice(1))
    : raw;
  return { file: path.resolve(expanded) };
}

/**
 * Opciones de ssh2 para leer la clave. hostVerifier devuelve false: no hay login.
 */
function buildSshConnectOptions({ sock, host, port, timeoutMs, algorithms = null, onKey = null }) {
  const opts = {
    sock,
    host,
    port,
    username: 'nodeterm-probe',
    password: 'unused',
    readyTimeout: timeoutMs,
    hostVerifier: (key) => {
      if (typeof onKey === 'function') onKey(key);
      return false;
    }
  };
  if (Array.isArray(algorithms) && algorithms.length) {
    opts.algorithms = { serverHostKey: algorithms.slice() };
  }
  return opts;
}

module.exports = {
  HOST_KEY_PROBES,
  describeHostKey,
  formatKnownHostsLine,
  validateKnownHostsPath,
  buildSshConnectOptions
};
