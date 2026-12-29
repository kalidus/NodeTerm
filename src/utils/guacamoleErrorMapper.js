// Mapea errores de Guacamole/WS a mensajes claros para el usuario
// Sin dependencias externas; seguro de importar en renderer
import { translate } from '../i18n/translate';

export function normalizeString(value) {
  try {
    if (value == null) return '';
    return String(value).trim();
  } catch (_) {
    return '';
  }
}

export function getStatusNameFromCode(code) {
  // Tabla parcial basada en Guacamole.Status
  const map = {
    0: 'SUCCESS',
    256: 'UNAUTHORIZED',
    512: 'SERVER_ERROR',
    513: 'UPSTREAM_TIMEOUT',
    514: 'UPSTREAM_ERROR',
    515: 'RESOURCE_NOT_FOUND',
    516: 'RESOURCE_CONFLICT',
    517: 'CLIENT_BAD_REQUEST',
    518: 'CLIENT_UNSUPPORTED',
    519: 'SESSION_CONFLICT',
    520: 'SESSION_TIMEOUT',
    521: 'UPSTREAM_NOT_FOUND',
    522: 'UPSTREAM_UNAVAILABLE',
    523: 'SESSION_CLOSED',
  };
  return map[code] || '';
}

export function mapGuacamoleError(input, context = {}) {
  const err = input || {};
  const message = normalizeString(err.message || err.msg || err.reason || err.code || err.statusText);
  const type = normalizeString(err.type || err.name);
  const code = typeof err.code === 'number' ? err.code : (typeof err.status === 'number' ? err.status : undefined);
  const phase = normalizeString(context.phase);
  const elapsedMs = Number.isFinite(context.elapsedMs) ? Number(context.elapsedMs) : undefined;

  // 1) Casos de WebSocket/network
  if (type.toLowerCase().includes('websocket') || message.toLowerCase().includes('websocket')) {
    if (message.toLowerCase().includes('close') || message.toLowerCase().includes('closed')) {
      return {
        kind: 'network',
        userMessage: translate('session.guacamole.errors.networkClosed'),
      };
    }
    if (message.toLowerCase().includes('failed') || message.toLowerCase().includes('refused')) {
      return {
        kind: 'network',
        userMessage: translate('session.guacamole.errors.websocketFailed'),
      };
    }
    return {
      kind: 'network',
      userMessage: translate('session.guacamole.errors.websocketProblem'),
    };
  }

  // 2) Códigos Guacamole.Status conocidos
  if (typeof code === 'number') {
    const statusName = getStatusNameFromCode(code);
    switch (code) {
      case 256: // UNAUTHORIZED
        return { kind: 'auth', userMessage: translate('session.guacamole.errors.unauthorized') };
      case 513: // UPSTREAM_TIMEOUT
        return { kind: 'timeout', userMessage: translate('session.guacamole.errors.upstreamTimeout') };
      case 514: // UPSTREAM_ERROR
        return { kind: 'upstream', userMessage: translate('session.guacamole.errors.upstreamError') };
      case 515: // RESOURCE_NOT_FOUND
      case 521: // UPSTREAM_NOT_FOUND
        return { kind: 'host', userMessage: translate('session.guacamole.errors.hostNotFound') };
      case 522: // UPSTREAM_UNAVAILABLE
        return { kind: 'upstream', userMessage: translate('session.guacamole.errors.upstreamUnavailable') };
      case 520: // SESSION_TIMEOUT
        return { kind: 'timeout', userMessage: translate('session.guacamole.errors.sessionTimeout') };
      case 523: // SESSION_CLOSED
        return { kind: 'closed', userMessage: translate('session.guacamole.errors.sessionClosed') };
      case 519: { // SESSION_CONFLICT
        // Si ocurre muy pronto durante la fase de conexión, en algunos entornos indica upstream inalcanzable
        if (phase === 'connecting' && (elapsedMs === undefined || elapsedMs < 7000)) {
          return { kind: 'timeout', userMessage: translate('session.guacamole.errors.upstreamTimeout') };
        }
        return { kind: 'conflict', userMessage: translate('session.guacamole.errors.sessionConflict') };
      }
      case 512: // SERVER_ERROR
        return { kind: 'server', userMessage: translate('session.guacamole.errors.serverError') };
      default:
        if (statusName) {
          return { kind: 'status', userMessage: translate('session.guacamole.errors.statusError', { status: statusName }) };
        }
        break;
    }
  }
  // 3b) Mensajes explícitos de conflicto de sesión
  if (m.includes('session_conflict') || m.includes('session conflict')) {
    if (phase === 'connecting' && (elapsedMs === undefined || elapsedMs < 7000)) {
      return { kind: 'timeout', userMessage: translate('session.guacamole.errors.upstreamTimeout') };
    }
    return { kind: 'conflict', userMessage: translate('session.guacamole.errors.sessionConflictShort') };
  }


  // 3) Heurísticas por texto común
  const m = message.toLowerCase();
  if (m.includes('auth') || m.includes('credencial') || m.includes('unauthor')) {
    return { kind: 'auth', userMessage: translate('session.guacamole.errors.authFailed') };
  }
  if (m.includes('timeout') || m.includes('timed out')) {
    return { kind: 'timeout', userMessage: translate('session.guacamole.errors.timeoutPort') };
  }
  if (m.includes('not found') || m.includes('dns') || m.includes('hostname')) {
    return { kind: 'host', userMessage: translate('session.guacamole.errors.resolveHost') };
  }
  if (m.includes('refused') || m.includes('unreachable') || m.includes('network')) {
    return { kind: 'network', userMessage: translate('session.guacamole.errors.refused') };
  }

  // 4) Fallback genérico
  return {
    kind: 'unknown',
    userMessage: message ? translate('session.guacamole.connectionError', { message }) : translate('session.guacamole.errors.unknown'),
  };
}

export function mapTimeoutError(hostname) {
  const host = normalizeString(hostname);
  if (host) {
    return translate('session.guacamole.errors.timeoutHost', { host });
  }
  return translate('session.guacamole.errors.timeout');
}

const GuacamoleErrorMapper = { mapGuacamoleError, mapTimeoutError };
export default GuacamoleErrorMapper;


