/**
 * Colorea salida tipo log inyectando SGR ANSI.
 * No toca TUI reales (vim/less) ni líneas que ya traen color del servidor.
 * El resaltado de NodeTerm solo aplica a líneas planas, sin SGR significativo.
 */

const ESC = '\x1b';
const RESET = `${ESC}[0m`;
const MAX_LINE_LEN = 4096;
const DEFAULT_PENDING_MS = 24;

export const SSH_LOG_HIGHLIGHT_KEY = 'nodeterm_ssh_log_highlight';

const STYLE = {
  error: `${ESC}[1;31m`,
  warn: `${ESC}[33m`,
  info: `${ESC}[36m`,
  debug: `${ESC}[2;37m`,
  success: `${ESC}[32m`,
  timestamp: `${ESC}[2;37m`,
  ip: `${ESC}[35m`,
  unit: `${ESC}[36m`,
  path: `${ESC}[2;36m`,
  url: `${ESC}[36m`,
  string: `${ESC}[33m`,
  hex: `${ESC}[35m`,
  http2: `${ESC}[32m`,
  http3: `${ESC}[36m`,
  http4: `${ESC}[33m`,
  http5: `${ESC}[1;31m`
};

const LEVEL_STYLE = {
  FATAL: STYLE.error,
  CRITICAL: STYLE.error,
  ERROR: STYLE.error,
  ERR: STYLE.error,
  WARNING: STYLE.warn,
  WARN: STYLE.warn,
  NOTICE: STYLE.info,
  INFO: STYLE.info,
  DEBUG: STYLE.debug,
  TRACE: STYLE.debug,
  SUCCESS: STYLE.success,
  OK: STYLE.success
};

const RE_LEVEL = /\b(FATAL|CRITICAL|ERROR|WARNING|WARN|NOTICE|INFO|DEBUG|TRACE|SUCCESS|ERR|OK)\b/gi;
const RE_ISO_TS = /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?/g;
const RE_WD_EN = 'Mon|Tue|Wed|Thu|Fri|Sat|Sun';
const RE_WD_ES = 'lun|mar|mi[eé]|jue|vie|s[aá]b|dom';
const RE_MONTH_EN = 'Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec';
const RE_MONTH_ES = 'ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic';
const RE_TZ_OPT = '(?:\\s+(?:UTC|GMT|[+-]\\d{2}:?\\d{2}))?';
/** Syslog EN: [Weekday ]Month Day HH:MM:SS[ Year][ TZ]? */
const RE_SYSLOG_TS = new RegExp(
  `\\b(?:(?:${RE_WD_EN})\\s+)?(?:${RE_MONTH_EN})\\s+\\d{1,2}\\s+\\d{2}:\\d{2}:\\d{2}(?:\\s+\\d{4})?${RE_TZ_OPT}\\b`,
  'g'
);
/** Locale MOTD: [Weekday ]Day Month Year HH:MM:SS[ TZ]? (EN/ES) */
const RE_LOCALE_TS = new RegExp(
  `\\b(?:(?:${RE_WD_EN}|${RE_WD_ES})\\s+)?\\d{1,2}\\s+(?:${RE_MONTH_EN}|${RE_MONTH_ES})\\s+\\d{4}\\s+\\d{2}:\\d{2}:\\d{2}${RE_TZ_OPT}\\b`,
  'gi'
);
/** http(s) URL; last char avoids trailing sentence punctuation */
const RE_URL = /\bhttps?:\/\/[^\s<>"']*[^\s<>"'.,;:!?)\]}]/gi;
const RE_IPV4 = /\b(?:(?:25[0-5]|2[0-4]\d|[01]?\d{1,2})\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d{1,2})\b/g;
const RE_IPV6 = /\b[0-9a-fA-F]{1,4}(?::[0-9a-fA-F]{1,4}){7}\b/g;
const RE_HTTP_METHOD_STATUS = /\b(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+\S+\s+(?:HTTP\/[\d.]+\s+)?([1-5]\d{2})\b/g;
const RE_HTTP_VERSION_STATUS = /\bHTTP\/[\d.]+\s+([1-5]\d{2})\b/g;
const RE_UNIT_PID = /\b[A-Za-z0-9_@.:-]+\[\d+\]:/g;
const RE_FAILED = /\b(?:failed|failure)\b/gi;
const RE_STACK = /(?:[A-Za-z0-9._@%+-]+\/)*[A-Za-z0-9._@%+-]+\.[A-Za-z0-9]{1,8}:\d+(?::\d+)?/g;
const RE_PATH = /(?:\.\.?\/|~\/)[A-Za-z0-9._@%+-]+(?:\/[A-Za-z0-9._@%+-]+)*|(?<![:/])\/[A-Za-z0-9._@%+-]+(?:\/[A-Za-z0-9._@%+-]+)+/g;
const RE_STRING_DQ = /"(?:\\.|[^"\\]){0,80}"/g;
const RE_STRING_SQ = /'(?:\\.|[^'\\]){0,80}'/g;
const RE_UUID = /\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b/g;
const RE_MAC = /\b[0-9a-fA-F]{2}(?::[0-9a-fA-F]{2}){5}\b/g;
const RE_EXCEPTION = /\b(?:Exception|Traceback|Panic|segfault)\b/g;
const RE_DURATION = /\b\d+(?:\.\d+)?(?:ms|us|ns)\b|\b\d+m\d+s\b|\b\d+(?:\.\d+)?[smhd]\b/g;
const RE_HEX = /\b0x[0-9a-fA-F]+\b/g;
const RE_JSON_ATOM = /\b(?:true|false|null)\b/g;
const RE_EMAIL = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const RE_PORT_WORD = /\b(?:port|puerto)\s+(\d{2,5})\b/gi;
const RE_GIT_STATUS = /^(?:[ MADRCU?!]{1,2})(?= )/;
const RE_DIFF_PREFIX = /^[+-](?![+-])/;
const RE_CSI = /\x1b\[([0-9;?]*)([A-Za-z@`~])/g;
const RE_OSC = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const RE_SGR = /\x1b\[([0-9;:]*)m/g;
const RE_HARMLESS_CSI = /\x1b\[\?(?:2004|25|1|7|12|9001|1000|1002|1003|1004|1006|2006)[hl]/g;
const RE_SOFT_MOVE = /\x1b\[[0-9]*[KG]/g;
const RE_WRAP_TOKEN = /(?:\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-9;:]*m|\x1b\[[0-9]*[KG]|\x1b\[\?(?:2004|25|1|7|12|9001|1000|1002|1003|1004|1006|2006)[hl])/;
const TUI_CSI_FINALS = 'HfABCDJ';
const RE_ANY_CSI = /\x1b\[[0-9;?=]*[A-Za-z@`~]/g;

export function isSshLogHighlightEnabled() {
  try {
    return localStorage.getItem(SSH_LOG_HIGHLIGHT_KEY) !== 'false';
  } catch (_) {
    return true;
  }
}

function httpStyleForStatus(code) {
  const n = code.charCodeAt(0);
  if (n === 50) return STYLE.http2;
  if (n === 51) return STYLE.http3;
  if (n === 52) return STYLE.http4;
  if (n === 53) return STYLE.http5;
  return STYLE.info;
}

function isHarmlessPrivateMode(params, final) {
  if (final !== 'h' && final !== 'l') return false;
  if (!params || params.indexOf('?') === -1) return false;
  return /^\??(?:2004|25|1|7|12|9001|1000|1002|1003|1004|1006|2006)(?:;\??(?:2004|25|1|7|12|9001|1000|1002|1003|1004|1006|2006))*$/.test(params);
}

function isAltScreenMode(params, final) {
  if (final !== 'h' && final !== 'l') return false;
  return /\?(?:1049|1048|1047|47)\b/.test(params);
}

function hasHardTuiEscapes(text) {
  if (!text || text.indexOf(ESC) === -1) return false;
  if (/\x1b[78]/.test(text)) return true;
  if (text.indexOf(`${ESC}(`) !== -1 || text.indexOf(`${ESC})`) !== -1) return true;
  RE_CSI.lastIndex = 0;
  let m;
  while ((m = RE_CSI.exec(text))) {
    const params = m[1];
    const final = m[2];
    if (final === 'm' || isHarmlessPrivateMode(params, final)) continue;
    if (TUI_CSI_FINALS.indexOf(final) !== -1) return true;
    if (isAltScreenMode(params, final)) return true;
  }
  return false;
}

function hasInteractiveEscapes(text) {
  if (!text || text.indexOf(ESC) === -1) return false;
  if (hasHardTuiEscapes(text)) return true;
  RE_CSI.lastIndex = 0;
  let m;
  while ((m = RE_CSI.exec(text))) {
    const params = m[1];
    const final = m[2];
    if (final === 'm' || isHarmlessPrivateMode(params, final)) continue;
    return true;
  }
  return false;
}

function stripDisplayEscapes(text) {
  if (!text || text.indexOf(ESC) === -1) return text;
  return text.replace(RE_OSC, '').replace(RE_SGR, '').replace(RE_HARMLESS_CSI, '').replace(RE_SOFT_MOVE, '');
}

function stripAllSoftEscapes(text) {
  if (!text || text.indexOf(ESC) === -1) return text;
  return text.replace(RE_OSC, '').replace(RE_ANY_CSI, '');
}

function peelWraps(text) {
  let prefix = '';
  let suffix = '';
  let mid = text;
  while (mid) {
    const m = RE_WRAP_TOKEN.exec(mid);
    if (!m || m.index !== 0) break;
    prefix += m[0];
    mid = mid.slice(m[0].length);
  }
  while (mid) {
    const endRe = new RegExp(`${RE_WRAP_TOKEN.source}$`);
    const m = endRe.exec(mid);
    if (!m) break;
    suffix = m[0] + suffix;
    mid = mid.slice(0, m.index);
  }
  return { prefix, mid, suffix };
}

export function shouldHighlight(text) {
  if (looksLikeLog(text)) return true;
  RE_EMAIL.lastIndex = 0;
  if (RE_EMAIL.test(text)) return true;
  RE_PORT_WORD.lastIndex = 0;
  if (RE_PORT_WORD.test(text)) return true;
  RE_LEVEL.lastIndex = 0;
  if (RE_LEVEL.test(text)) return true;
  RE_IPV4.lastIndex = 0;
  if (RE_IPV4.test(text)) return true;
  return !!RE_GIT_STATUS.exec(text);
}

/** Reverse video como atributo discreto (7), no colores 17/27/37/47. */
const RE_SGR_REVERSE = /\x1b\[(?:\d+;)*7(?:;\d+)*m/;
const RE_HTOP_FOOTER = /\bF1Help\b|\bF10Quit\b|F1HelpF2|F9Kill|F10Quit/;
const RE_HTOP_HEADER = /\bPID\s+USER\s+(?:PRI|NI|VIRT)\b/;
const RE_HTOP_FKEY_RUN = /^F\d(?:Help|Setup|Search|Filter|Tree|Sort|Nice|Kill|Quit)/;

/**
 * Chrome TUI (htop/top) que no debe pasar por highlight ni recoloreo en remount.
 */
export function looksLikeTuiChrome(text) {
  if (!text) return false;
  const sample = text.length > 256 ? text.slice(0, 256) : text;
  if (RE_SGR_REVERSE.test(sample)) return true;
  if (RE_HTOP_HEADER.test(sample)) return true;
  if (RE_HTOP_FOOTER.test(sample)) return true;
  if (RE_HTOP_FKEY_RUN.test(sample.trim())) return true;
  return false;
}

/**
 * ¿Tiene sentido recolorear una línea restaurada del buffer xterm?
 * (translateToString ya perdió ANSI; solo logs, no chrome htop)
 */
export function looksLikeRestorableLogLine(text) {
  if (!text || looksLikeTuiChrome(text)) return false;
  if (looksLikeProcessRow(text)) return false;
  return shouldHighlight(text);
}

/**
 * Snapshot plano (translateToString) que parece pantalla TUI (htop/top).
 * Restaurar esas líneas con \r\n destroza el layout al cambiar de pestaña.
 */
export function looksLikeTuiSnapshot(lines) {
  if (!Array.isArray(lines) || lines.length === 0) return false;
  let chromeHits = 0;
  let processHits = 0;
  const sampleN = Math.min(lines.length, 80);
  for (let i = 0; i < sampleN; i++) {
    const line = lines[i];
    if (!line) continue;
    if (looksLikeTuiChrome(line)) chromeHits += 1;
    if (looksLikeProcessRow(line)) processHits += 1;
  }
  if (chromeHits >= 1) return true;
  // Varias filas de procesos = vista tipo htop/top
  if (processHits >= 4) return true;
  return false;
}

function looksLikeLog(text) {
  if (!text) return false;
  RE_ISO_TS.lastIndex = 0;
  if (RE_ISO_TS.test(text)) return true;
  RE_SYSLOG_TS.lastIndex = 0;
  if (RE_SYSLOG_TS.test(text)) return true;
  RE_UNIT_PID.lastIndex = 0;
  return RE_UNIT_PID.test(text);
}

function hasMeaningfulSgr(text) {
  if (!text || text.indexOf(ESC) === -1) return false;
  RE_SGR.lastIndex = 0;
  let m;
  while ((m = RE_SGR.exec(text))) {
    const params = m[1];
    if (!params || params === '0' || params === '00') continue;
    return true;
  }
  return false;
}

function collectMatches(line, regex, getStyle, useGroup) {
  const ranges = [];
  regex.lastIndex = 0;
  let m;
  while ((m = regex.exec(line))) {
    if (useGroup && m[1] != null) {
      const group = m[1];
      const inner = m.index + m[0].indexOf(group);
      ranges.push({ start: inner, end: inner + group.length, style: getStyle(group, m) });
    } else {
      ranges.push({ start: m.index, end: m.index + m[0].length, style: getStyle(m[0], m) });
    }
    if (regex.lastIndex === m.index) {
      regex.lastIndex += 1;
    }
  }
  return ranges;
}

function applyRanges(line, ranges) {
  if (ranges.length === 0) return line;
  ranges.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept = [];
  let lastEnd = 0;
  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i];
    if (r.start < lastEnd || r.start >= r.end) continue;
    kept.push(r);
    lastEnd = r.end;
  }
  if (kept.length === 0) return line;
  let out = '';
  let cursor = 0;
  for (let i = 0; i < kept.length; i++) {
    const r = kept[i];
    out += line.slice(cursor, r.start);
    out += r.style + line.slice(r.start, r.end) + RESET;
    cursor = r.end;
  }
  out += line.slice(cursor);
  return out;
}

function overlapsAny(range, existing) {
  for (let i = 0; i < existing.length; i++) {
    const r = existing[i];
    if (range.start < r.end && range.end > r.start) return true;
  }
  return false;
}

function looksLikeJson(body) {
  return body.indexOf('{') !== -1 || body.indexOf('"') !== -1;
}

function collectV2Ranges(body) {
  const ranges = [];
  ranges.push(...collectMatches(body, RE_EXCEPTION, () => STYLE.error));
  ranges.push(...collectMatches(body, RE_STACK, () => STYLE.path));
  ranges.push(...collectMatches(body, RE_PATH, () => STYLE.path));
  ranges.push(...collectMatches(body, RE_STRING_DQ, () => STYLE.string));
  ranges.push(...collectMatches(body, RE_STRING_SQ, () => STYLE.string));
  ranges.push(...collectMatches(body, RE_UUID, () => STYLE.ip));
  ranges.push(...collectMatches(body, RE_MAC, () => STYLE.ip));
  ranges.push(...collectMatches(body, RE_DURATION, () => STYLE.debug));
  ranges.push(...collectMatches(body, RE_HEX, () => STYLE.hex));
  if (looksLikeJson(body)) {
    ranges.push(...collectMatches(body, RE_JSON_ATOM, () => STYLE.info));
  }
  ranges.push(...collectMatches(body, RE_EMAIL, () => STYLE.path));
  ranges.push(...collectMatches(body, RE_PORT_WORD, () => STYLE.hex, true));
  const git = RE_GIT_STATUS.exec(body);
  if (git) {
    ranges.push({ start: 0, end: git[0].length, style: STYLE.warn });
  }
  if (RE_DIFF_PREFIX.test(body)) {
    ranges.push({ start: 0, end: 1, style: body.charCodeAt(0) === 43 ? STYLE.success : STYLE.error });
  }
  return ranges;
}

function collectLogRanges(body) {
  const ranges = [];
  ranges.push(...collectMatches(body, RE_LEVEL, (text) => (
    LEVEL_STYLE[text.toUpperCase()] || STYLE.info
  )));
  ranges.push(...collectMatches(body, RE_FAILED, () => STYLE.error));
  ranges.push(...collectMatches(body, RE_ISO_TS, () => STYLE.timestamp));
  ranges.push(...collectMatches(body, RE_SYSLOG_TS, () => STYLE.timestamp));
  ranges.push(...collectMatches(body, RE_LOCALE_TS, () => STYLE.timestamp));
  // URLs before IPs/paths so the whole link wins over partial path matches
  ranges.push(...collectMatches(body, RE_URL, () => STYLE.url));
  ranges.push(...collectMatches(body, RE_UNIT_PID, () => STYLE.unit));
  const ipRanges = collectMatches(body, RE_IPV4, () => STYLE.ip);
  for (let i = 0; i < ipRanges.length; i++) {
    const r = ipRanges[i];
    if (overlapsAny(r, ranges)) continue;
    ranges.push(r);
    if (body.charCodeAt(r.end) !== 58) continue;
    const pm = /^:(\d{2,5})\b/.exec(body.slice(r.end));
    if (pm) {
      ranges.push({ start: r.end + 1, end: r.end + pm[0].length, style: STYLE.hex });
    }
  }
  const ipv6Ranges = collectMatches(body, RE_IPV6, () => STYLE.ip);
  for (let i = 0; i < ipv6Ranges.length; i++) {
    if (!overlapsAny(ipv6Ranges[i], ranges)) ranges.push(ipv6Ranges[i]);
  }
  ranges.push(...collectMatches(body, RE_HTTP_METHOD_STATUS, httpStyleForStatus, true));
  ranges.push(...collectMatches(body, RE_HTTP_VERSION_STATUS, httpStyleForStatus, true));
  const v2 = collectV2Ranges(body);
  for (let i = 0; i < v2.length; i++) {
    if (!overlapsAny(v2[i], ranges)) ranges.push(v2[i]);
  }
  return ranges;
}

/** Filas tipo htop/ps: PID, usuario, metricas y ruta en Command. */
const RE_PROCESS_ROW = /^\s*[\| ]*\d+\s+\S+\s+\d/;

function looksLikeProcessRow(visible) {
  if (!visible || visible.length > 512) return false;
  if (!RE_PROCESS_ROW.test(visible)) return false;
  return /\/[A-Za-z0-9_@./-]+/.test(visible);
}

function indexOfHardTuiEscape(text) {
  if (!text || text.indexOf(ESC) === -1) return -1;
  if (/\x1b[78]/.test(text)) return text.search(/\x1b[78]/);
  if (text.indexOf(`${ESC}(`) !== -1) return text.indexOf(`${ESC}(`);
  if (text.indexOf(`${ESC})`) !== -1) return text.indexOf(`${ESC})`);
  RE_CSI.lastIndex = 0;
  let m;
  while ((m = RE_CSI.exec(text))) {
    const params = m[1];
    const final = m[2];
    if (final === 'm' || isHarmlessPrivateMode(params, final)) continue;
    // Alt leave no cuenta como "hard enter" (evitar re-entrar en tuiMode al salir de htop)
    if (isAltScreenMode(params, final) && final === 'l') continue;
    if (TUI_CSI_FINALS.indexOf(final) !== -1) return m.index;
    if (isAltScreenMode(params, final)) return m.index;
  }
  return -1;
}

const RE_FULL_RESET = /\x1bc|\x1b\[!p/;

function indexOfTuiEnterSignal(text) {
  if (!text) return -1;
  // Solo alt-screen enter. clear/2J, ?25l o CUP dejan tuiMode pegado y matan cat/logs.
  // htop/vim usan 1049h; filas/footer se protegen con looksLikeProcessRow / looksLikeTuiChrome.
  return text.search(RE_ALT_ENTER);
}

function indexOfTuiLeaveSignal(text) {
  if (!text) return -1;
  let earliest = -1;
  const consider = (idx) => {
    if (idx !== -1 && (earliest === -1 || idx < earliest)) earliest = idx;
  };
  consider(text.search(RE_ALT_LEAVE));
  consider(text.search(RE_FULL_RESET));
  return earliest;
}

function shouldEnterTuiMode(text) {
  return indexOfTuiEnterSignal(text) !== -1;
}

export function colorizeLogLine(line) {
  if (!line) return line;
  const nl = line.endsWith('\n');
  const crlf = line.endsWith('\r\n');
  let body = line;
  let suffix = '';
  if (crlf) {
    body = line.slice(0, -2);
    suffix = '\r\n';
  } else if (nl) {
    body = line.slice(0, -1);
    suffix = '\n';
  } else if (body.endsWith('\r')) {
    body = line.slice(0, -1);
    suffix = '\r';
  }
  if (!body || body.length > MAX_LINE_LEN) return line;
  // Terminal moderna: el color del servidor manda. No strip ni recolorear.
  if (hasMeaningfulSgr(body)) return line;
  if (hasHardTuiEscapes(body)) return line;
  // Readline Tab redraw: CSI K/G/P (etc.) must stay; stripping them stacks folder names.
  if (hasInteractiveEscapes(body)) return line;
  // Passthrough chrome htop / reverse-video (aunque tuiMode falle un frame)
  if (looksLikeTuiChrome(body)) return line;

  const peeled = peelWraps(body);
  if (hasMeaningfulSgr(peeled.mid)) return line;
  if (hasHardTuiEscapes(peeled.mid)) return line;
  if (hasInteractiveEscapes(peeled.mid)) return line;
  if (looksLikeTuiChrome(peeled.mid)) return line;

  let visible = peeled.mid;
  if (visible.indexOf(ESC) !== -1) {
    visible = stripDisplayEscapes(visible);
    if (visible.indexOf(ESC) !== -1) {
      if (hasHardTuiEscapes(visible)) return line;
      visible = stripAllSoftEscapes(visible);
    }
    if (visible.indexOf(ESC) !== -1) return line;
  }

  if (looksLikeProcessRow(visible)) return line;
  if (looksLikeTuiChrome(visible)) return line;

  const ranges = collectLogRanges(visible);
  if (ranges.length === 0) return line;
  return peeled.prefix + applyRanges(visible, ranges) + peeled.suffix + suffix;
}

function colorizeCompleteText(text) {
  if (!text) return '';
  let out = '';
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      out += colorizeLogLine(text.slice(start, i + 1));
      start = i + 1;
    }
  }
  if (start < text.length) {
    out += colorizeLogLine(text.slice(start));
  }
  return out;
}

const RE_ALT_ENTER = /\x1b\[\?(?:1049|1048|1047|47)h/;
const RE_ALT_LEAVE = /\x1b\[\?(?:1049|1048|1047|47)l/;

/** True si la secuencia ESC que empieza en `esc` aún no tiene final. */
function escapeSequenceOpen(text, esc) {
  const next = text.charCodeAt(esc + 1);
  if (Number.isNaN(next)) return true;
  if (next === 91) {
    for (let i = esc + 2; i < text.length; i++) {
      const code = text.charCodeAt(i);
      if (code >= 0x40 && code <= 0x7e) return false;
    }
    return true;
  }
  if (next === 93) {
    for (let i = esc + 2; i < text.length; i++) {
      const code = text.charCodeAt(i);
      if (code === 7) return false;
      if (code === 27 && text.charCodeAt(i + 1) === 92) return false;
    }
    return true;
  }
  return false;
}

function sequenceEndExclusive(text, esc) {
  const next = text.charCodeAt(esc + 1);
  if (Number.isNaN(next)) return text.length;
  if (next === 91) {
    for (let i = esc + 2; i < text.length; i++) {
      const code = text.charCodeAt(i);
      if (code >= 0x40 && code <= 0x7e) return i + 1;
    }
    return text.length;
  }
  if (next === 93) {
    for (let i = esc + 2; i < text.length; i++) {
      const code = text.charCodeAt(i);
      if (code === 7) return i + 1;
      if (code === 27 && text.charCodeAt(i + 1) === 92) return i + 2;
    }
    return text.length;
  }
  return Math.min(text.length, esc + 2);
}

/** Índice del ESC de una secuencia aún abierta, o -1. */
function indexOfOpenEscape(text) {
  if (!text || text.indexOf(ESC) === -1) return -1;
  let i = 0;
  while (i < text.length) {
    const esc = text.indexOf(ESC, i);
    if (esc === -1) return -1;
    if (escapeSequenceOpen(text, esc)) return esc;
    i = sequenceEndExclusive(text, esc);
  }
  return -1;
}

export function createLogColorizer(options = {}) {
  const timeoutMs = options.pendingTimeoutMs != null ? options.pendingTimeoutMs : DEFAULT_PENDING_MS;
  const onPending = options.onPending;
  let pending = '';
  let timer = null;
  let enabled = options.enabled !== false;
  let tuiMode = false;
  let openEscapeWaits = 0;

  const clearTimer = () => {
    if (timer != null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const schedulePending = () => {
    clearTimer();
    if (!pending) return;
    timer = setTimeout(() => {
      timer = null;
      const out = flush();
      if (out && typeof onPending === 'function') {
        onPending(out);
      }
    }, timeoutMs);
  };

  const push = (chunk) => {
    if (!chunk) return '';
    const data = typeof chunk === 'string' ? chunk : String(chunk);
    if (!enabled) {
      const out = pending + data;
      pending = '';
      clearTimer();
      return out;
    }
    pending += data;
    openEscapeWaits = 0;
    if (tuiMode) {
      // Salir con alt-screen leave o reset completo — NO con ?25h (htop lo usa dentro de TUI).
      const leaveAt = indexOfTuiLeaveSignal(pending);
      if (leaveAt !== -1) {
        tuiMode = false;
        const before = pending.slice(0, leaveAt);
        const rest = pending.slice(leaveAt);
        pending = '';
        clearTimer();
        // Tras leave, recolorear el resto (p. ej. prompt / cat) si hay líneas completas
        const after = rest ? colorizeCompleteText(rest) : '';
        return before + after;
      }
      const out = pending;
      pending = '';
      clearTimer();
      return out;
    }
    const tuiAt = indexOfTuiEnterSignal(pending);
    if (tuiAt !== -1) {
      tuiMode = true;
      const before = pending.slice(0, tuiAt);
      const rest = pending.slice(tuiAt);
      pending = '';
      clearTimer();
      return (before ? colorizeCompleteText(before) : '') + rest;
    }
    const crAt = pending.indexOf('\r');
    const nlAt = pending.indexOf('\n');
    // CR sin NL = redibujado de la línea (readline/Tab): no retener ni recolorear.
    if (nlAt === -1 && crAt !== -1) {
      const out = pending;
      pending = '';
      clearTimer();
      return out;
    }
    const lastNl = pending.lastIndexOf('\n');
    if (lastNl === -1) {
      // Antigravity/TUI por SSH: CUP/?2026 sin \n. Retener 24ms parte frames →
      // estrobo del cursor y lag. Passthrough sin tuiMode sticky (CUP no es alt-screen).
      // También CSI K/G/P (erase/columna) del Tab completion: no strip diferido.
      if (
        pending.indexOf('\x1b[?2026') !== -1 ||
        hasInteractiveEscapes(pending)
      ) {
        const out = pending;
        pending = '';
        clearTimer();
        openEscapeWaits = 0;
        return out;
      }
      // No pintar una SGR/CSI partida: esperar al resto del chunk.
      if (indexOfOpenEscape(pending) !== -1) {
        schedulePending();
        return '';
      }
      // Salida ya coloreada por el servidor: passthrough inmediato.
      if (hasMeaningfulSgr(pending)) {
        const out = pending;
        pending = '';
        clearTimer();
        openEscapeWaits = 0;
        return out;
      }
      // Eco de tecleo (1-2 caracteres): no diferir 24ms (LAN SSH).
      // No emitir trozos de hasta 64: un syslog partido quedaría a medias sin color.
      if (pending.length <= 2 && pending.indexOf(ESC) === -1) {
        const out = pending;
        pending = '';
        clearTimer();
        openEscapeWaits = 0;
        return out;
      }
      if (pending.indexOf(ESC) !== -1) {
        const stripped = pending.replace(RE_HARMLESS_CSI, '');
        if (stripped.length <= 2 && stripped.indexOf(ESC) === -1) {
          const out = pending;
          pending = '';
          clearTimer();
          openEscapeWaits = 0;
          return out;
        }
      }
      schedulePending();
      return '';
    }
    const complete = pending.slice(0, lastNl + 1);
    pending = pending.slice(lastNl + 1);
    if (pending) schedulePending();
    else clearTimer();
    if (shouldEnterTuiMode(complete)) {
      tuiMode = true;
      return complete;
    }
    return colorizeCompleteText(complete);
  };

  const flush = () => {
    clearTimer();
    if (!pending) return '';
    const text = pending;
    if (!enabled || tuiMode) {
      pending = '';
      openEscapeWaits = 0;
      return text;
    }
    const openAt = indexOfOpenEscape(text);
    if (openAt !== -1) {
      if (openAt === 0) {
        // Secuencia aún abierta: reintentar una vez; si no cierra, passthrough crudo.
        if (openEscapeWaits < 1) {
          openEscapeWaits += 1;
          schedulePending();
          return '';
        }
        pending = '';
        openEscapeWaits = 0;
        return text;
      }
      pending = text.slice(openAt);
      openEscapeWaits = 0;
      schedulePending();
      const complete = text.slice(0, openAt);
      if (complete.indexOf('\r') !== -1 && complete.indexOf('\n') === -1) {
        return complete;
      }
      if (hasInteractiveEscapes(complete) || hasMeaningfulSgr(complete)) {
        return complete;
      }
      return colorizeLogLine(complete);
    }
    pending = '';
    openEscapeWaits = 0;
    if (text.indexOf('\r') !== -1 && text.indexOf('\n') === -1) {
      return text;
    }
    if (hasInteractiveEscapes(text) || hasMeaningfulSgr(text)) return text;
    return colorizeLogLine(text);
  };

  const setEnabled = (next) => {
    enabled = !!next;
  };

  const destroy = () => {
    clearTimer();
    pending = '';
    openEscapeWaits = 0;
  };

  return { push, flush, setEnabled, destroy };
}
