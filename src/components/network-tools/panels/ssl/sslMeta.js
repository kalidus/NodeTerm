/**
 * Metadatos y utilidades puras del comprobador SSL/TLS.
 * Los colores se expresan como tonos semánticos (success|warning|danger|info|muted).
 */

import { translateOr } from '../../../../i18n/translate';

const tt = (key, fallback, params) => translateOr(`tools.${key}`, fallback, params);

export const TRUST_META = {
  trusted: { badgeKey: 'ssl.trust.valid', badge: 'VÁLIDO', tone: 'success', icon: 'Lock' },
  self_signed: { badgeKey: 'ssl.trust.selfSigned', badge: 'AUTOFIRMADO', tone: 'warning', icon: 'LockOpen' },
  untrusted_ca: { badgeKey: 'ssl.trust.untrustedCa', badge: 'CA NO CONFIABLE', tone: 'warning', icon: 'LockOpen' },
  incomplete_chain: { badgeKey: 'ssl.trust.incomplete', badge: 'CADENA INCOMPLETA', tone: 'warning', icon: 'Link' },
  hostname_mismatch: { badgeKey: 'ssl.trust.hostname', badge: 'HOSTNAME NO COINCIDE', tone: 'danger', icon: 'CircleX' },
  expired: { badgeKey: 'ssl.trust.expired', badge: 'EXPIRADO', tone: 'danger', icon: 'Calendar' },
  not_yet_valid: { badgeKey: 'ssl.trust.notYet', badge: 'AÚN NO VIGENTE', tone: 'danger', icon: 'Clock' },
  unknown: { badgeKey: 'ssl.trust.unknown', badge: 'NO CONFIABLE', tone: 'danger', icon: 'LockOpen' }
};

export const ISSUE_TONE = {
  critical: 'danger',
  high: 'warning',
  medium: 'info',
  low: 'muted'
};

const GRADE_CAP_REASON = {
  incomplete_chain: { key: 'ssl.cap.incomplete', fallback: 'Limitada por cadena incompleta' },
  self_signed: { key: 'ssl.cap.selfSigned', fallback: 'Limitada por certificado autofirmado' },
  untrusted_ca: { key: 'ssl.cap.untrustedCa', fallback: 'Limitada por CA no confiable' },
  hostname_mismatch: { key: 'ssl.cap.hostname', fallback: 'Limitada por hostname' },
  expired: { key: 'ssl.cap.expired', fallback: 'Limitada por certificado expirado' },
  not_yet_valid: { key: 'ssl.cap.notYet', fallback: 'Limitada por vigencia futura' },
  unknown: { key: 'ssl.cap.unknown', fallback: 'Limitada por confianza' }
};

export const SCORE_BREAKDOWN = [
  {
    key: 'protocol',
    labelKey: 'ssl.score.protocol',
    hintKey: 'ssl.score.protocolHint',
    titleKey: 'ssl.score.protocolTitle',
    label: 'Protocolo',
    hint: 'Versiones TLS del servidor',
    title: 'Puntuación según las versiones TLS que acepta el servidor. TLS 1.2 y 1.3 suman 100.'
  },
  {
    key: 'key',
    labelKey: 'ssl.score.key',
    hintKey: 'ssl.score.keyHint',
    titleKey: 'ssl.score.keyTitle',
    label: 'Clave',
    hint: 'Tipo y tamaño de la clave',
    title: 'Fortaleza de la clave pública. RSA 4096 o EC 256 equivalen a 100.'
  },
  {
    key: 'cipher',
    labelKey: 'ssl.score.cipher',
    hintKey: 'ssl.score.cipherHint',
    titleKey: 'ssl.score.cipherTitle',
    label: 'Cifrado',
    hint: 'Algoritmo de cifrado',
    title: 'Calidad de la suite de cifrado negociada. GCM o ChaCha equivalen a 100.'
  }
];

/** Puertos sugeridos al activar STARTTLS. */
export const STARTTLS_PORTS = { smtp: 25, imap: 143, ftp: 21, pop3: 110 };
export const STARTTLS_HINT = {
  smtp: 'SMTP: puerto 25 o 587',
  imap: 'IMAP: puerto 143',
  ftp: 'FTP: puerto 21',
  pop3: 'POP3: puerto 110'
};
export const KNOWN_PLAIN_PORTS = [25, 587, 143, 21, 110];

export const MAX_BATCH_HOSTS = 20;

export const gradeCapReason = (status) => {
  const item = GRADE_CAP_REASON[status];
  return item ? tt(item.key, item.fallback) : null;
};

export const getTrustStatus = (result) => result?.trust?.status
  || (result?.certificate?.isValid ? 'trusted' : 'unknown');

export const getTrustMeta = (result) => {
  const meta = TRUST_META[getTrustStatus(result)] || TRUST_META.unknown;
  return { ...meta, badge: tt(meta.badgeKey, meta.badge) };
};

export const getScoreBreakdown = () => SCORE_BREAKDOWN.map((item) => ({
  ...item,
  label: tt(item.labelKey, item.label),
  hint: tt(item.hintKey, item.hint),
  title: tt(item.titleKey, item.title)
}));

export const getStarttlsHint = (proto) => {
  const fallback = STARTTLS_HINT[proto];
  if (!fallback) return '';
  return tt(`ssl.starttls.${proto}`, fallback);
};

export const protocolMeta = (name) => {
  if (name === 'TLSv1.3' || name === 'TLSv1.2') return { tone: 'success', icon: 'CircleCheck', status: tt('ssl.proto.secure', 'SEGURO') };
  if (name === 'TLSv1.1' || name === 'TLSv1.0') return { tone: 'warning', icon: 'CircleAlert', status: tt('ssl.proto.obsolete', 'OBSOLETO') };
  return { tone: 'danger', icon: 'CircleX', status: tt('ssl.proto.insecure', 'INSEGURO') };
};

export const listSans = (certificate) => {
  if (!certificate) return [];
  if (certificate.sans && certificate.sans.length) {
    return certificate.sans.map((san) => san.raw || san.value);
  }
  return certificate.subjectAltNames || [];
};

export const keyLabelOf = (cert) => (cert?.publicKey
  ? `${cert.publicKey.type || 'N/A'}${cert.publicKey.bits ? ` ${cert.publicKey.bits}` : ''}`
  : 'N/A');

/**
 * Tono de caducidad según los umbrales configurables.
 * días < crit (o negativo) → danger; días < warn → warning; resto → success.
 */
export const expiryTone = (days, warnDays = 90, critDays = 30) => {
  if (typeof days !== 'number') return 'muted';
  if (days < 0 || days < critDays) return 'danger';
  if (days < warnDays) return 'warning';
  return 'success';
};

/** "host", "host:443" o "[::1]:443" → { host, port }. */
export const splitHostPort = (token, fallbackPort = 443) => {
  const value = String(token || '').trim();
  const bracket = value.match(/^\[([^\]]+)\]:(\d+)$/);
  if (bracket) return { host: bracket[1], port: Number(bracket[2]) };
  const simple = value.match(/^([^:\s]+):(\d+)$/);
  if (simple && !simple[1].includes(':')) return { host: simple[1], port: Number(simple[2]) };
  return { host: value, port: fallbackPort || 443 };
};

/** Texto libre → lista única de hosts (separados por espacios, comas, ; o saltos de línea). */
export const parseBatchHosts = (text) => {
  const tokens = String(text || '').split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
  const seen = new Set();
  const unique = [];
  tokens.forEach((token) => {
    const key = token.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    unique.push(token);
  });
  return unique;
};

/** Fila resumen de una respuesta ssl-check para la tabla de lote. */
export const rowFromResponse = (target, response) => {
  const cert = response?.certificate;
  return {
    host: target.host,
    port: target.port,
    subject: cert?.subjectDn || cert?.subject?.CN || '',
    issuer: cert?.issuerDn || cert?.issuer?.O || cert?.issuer?.CN || '',
    days: typeof cert?.daysUntilExpiry === 'number' ? cert.daysUntilExpiry : null,
    grade: response?.security?.grade || null,
    trust: response?.trust?.status || null,
    error: response && response.success === false ? (response.error || tt('kit.error', 'Error')) : (response ? null : tt('common.noResponse', 'Sin respuesta'))
  };
};
