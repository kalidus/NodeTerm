/**
 * rdpTerminationReasons.js
 * Clasificación y mapeo comprensible para el usuario de códigos y motivos de desconexión RDP
 * (IronRDP WebAssembly, RdpNativeBridgeService y errores de red).
 */

function tReason(key, fallback, params) {
  try {
    const { translateOr } = require('../i18n/translate.js');
    return translateOr(key, fallback, params);
  } catch (_) {
    return fallback;
  }
}

function mapTerminationReason(rawReason, backendReason, wasEverConnected = false, error = null) {
  const errStr = error ? (error.message || String(error)) : '';
  const combined = `${rawReason || ''} ${backendReason || ''} ${errStr}`.toLowerCase();

  // 1. Inactividad / Idle Timeout (Servidor RDP o red).
  // ECONNRESET/EPIPE con "posible inactividad" durante sesión activa es corte de red
  // (p.ej. bastión), no idle real: se clasifica más abajo como CONNECTION_LOST.
  const looksLikeSocketReset =
    combined.includes('econnreset') ||
    combined.includes('epipe') ||
    combined.includes('connection reset');
  const idleHint =
    combined.includes('idle timeout') ||
    combined.includes('idletimeout') ||
    combined.includes('errinfo_idle_timeout') ||
    combined.includes('by server (idle timeout)') ||
    (combined.includes('inactividad') && !looksLikeSocketReset) ||
    (combined.includes('posible inactividad') && !wasEverConnected);
  if (idleHint) {
    return {
      category: 'INACTIVITY_TIMEOUT',
      title: tReason('session.rdp.termination.inactivity.title', 'Conexión cortada por inactividad'),
      description: tReason('session.rdp.termination.inactivity.description', 'El servidor remoto o la red ha cerrado la sesión debido a que se ha superado el tiempo límite de inactividad permitido.'),
      suggestion: tReason('session.rdp.termination.inactivity.suggestion', 'Para reanudar tu trabajo, pulsa en "Reconectar".'),
      severity: 'warn',
      icon: 'pi pi-hourglass',
      badge: tReason('session.rdp.termination.inactivity.badge', 'Inactividad / Timeout')
    };
  }

  // 2. Logon Timeout (Tiempo de espera en pantalla de inicio de sesión)
  if (
    combined.includes('logon timeout') ||
    combined.includes('logontimeout') ||
    combined.includes('errinfo_logon_timeout') ||
    combined.includes('inicio de sesion agotado') ||
    combined.includes('inicio de sesión agotado')
  ) {
    return {
      category: 'LOGON_TIMEOUT',
      title: tReason('session.rdp.termination.logonTimeout.title', 'Tiempo de inicio de sesión agotado'),
      description: tReason('session.rdp.termination.logonTimeout.description', 'Se superó el tiempo máximo permitido para completar la autenticación en el servidor remoto.'),
      suggestion: tReason('session.rdp.termination.logonTimeout.suggestion', 'Verifica tus credenciales y vuelve a intentarlo.'),
      severity: 'warn',
      icon: 'pi pi-clock',
      badge: tReason('session.rdp.termination.logonTimeout.badge', 'Timeout')
    };
  }

  // 3. Desplazado por otra conexión (mismo usuario / otra máquina)
  if (
    combined.includes('disconnected by other connection') ||
    combined.includes('disconnectedbyotherconnection') ||
    combined.includes('errinfo_disconnected_by_otherconnection') ||
    combined.includes('another user') ||
    combined.includes('otra conexión') ||
    combined.includes('otra conexion') ||
    combined.includes('otra sesion') ||
    combined.includes('otra sesión')
  ) {
    return {
      category: 'DISPLACED_SESSION',
      title: tReason('session.rdp.termination.displaced.title', 'Sesión desplazada por otra conexión'),
      description: tReason('session.rdp.termination.displaced.description', 'La sesión remota se ha cerrado porque otro usuario o equipo ha iniciado sesión con estas mismas credenciales.'),
      suggestion: tReason('session.rdp.termination.displaced.suggestion', 'Si deseas recuperar el control de la sesión en este equipo, pulsa en "Reconectar".'),
      severity: 'info',
      icon: 'pi pi-users',
      badge: tReason('session.rdp.termination.displaced.badge', 'Sesión desplazada')
    };
  }

  // 4. Cierre ordenado del servidor (MCS Ultimatum sin ERRINFO de logoff/idle)
  if (
    combined.includes('desconexion ordenada') ||
    combined.includes('desconexión ordenada') ||
    combined.includes('disconnect provider ultimatum') ||
    combined.includes('rn-user-requested')
  ) {
    return {
      category: 'SERVER_ORDERLY_DISCONNECT',
      title: tReason('session.rdp.termination.serverOrderly.title', 'Sesion cerrada por el servidor remoto'),
      description: tReason('session.rdp.termination.serverOrderly.description', 'El servidor o el bastion ha finalizado la sesion RDP de forma ordenada (desconexion, politica o cierre remoto).'),
      suggestion: tReason('session.rdp.termination.serverOrderly.suggestion', 'Puedes reconectarte o cerrar esta pestana.'),
      severity: 'info',
      icon: 'pi pi-desktop',
      badge: tReason('session.rdp.termination.serverOrderly.badge', 'Servidor')
    };
  }

  // 5. Cierre ordenado por el usuario (Logoff de Windows / pestana local)
  if (
    combined.includes('user initiated') ||
    combined.includes('userinitiated') ||
    combined.includes('logoff') ||
    combined.includes('errinfo_server_status_logoff') ||
    combined.includes('rpc_initiated_disconnect') ||
    (combined.includes('cerrado por el usuario') && !combined.includes('econnreset'))
  ) {
    return {
      category: 'USER_LOGOFF',
      title: tReason('session.rdp.termination.userLogoff.title', 'Sesión finalizada'),
      description: tReason('session.rdp.termination.userLogoff.description', 'La sesión RDP se ha cerrado correctamente desde el sistema remoto o por solicitud del usuario.'),
      suggestion: tReason('session.rdp.termination.userLogoff.suggestion', 'Puedes reconectarte o cerrar esta pestaña.'),
      severity: 'info',
      icon: 'pi pi-check-circle',
      badge: tReason('session.rdp.termination.userLogoff.badge', 'Finalizada')
    };
  }

  // 6. Reinicio o apagado del servidor remoto
  if (
    combined.includes('shutdown') ||
    combined.includes('reboot') ||
    combined.includes('reiniciado') ||
    combined.includes('errinfo_server_status_disconnected')
  ) {
    return {
      category: 'SERVER_SHUTDOWN',
      title: tReason('session.rdp.termination.serverShutdown.title', 'Servidor remoto desconectado o reiniciado'),
      description: tReason('session.rdp.termination.serverShutdown.description', 'El servidor remoto ha detenido el servicio de Escritorio Remoto o se encuentra en proceso de reinicio.'),
      suggestion: tReason('session.rdp.termination.serverShutdown.suggestion', 'Espera unos momentos a que el host vuelva a estar disponible y pulsa "Reconectar".'),
      severity: 'warn',
      icon: 'pi pi-server',
      badge: tReason('session.rdp.termination.serverShutdown.badge', 'Servidor reiniciado')
    };
  }

  // 6. Credenciales / Acceso denegado
  if (
    combined.includes('contraseña o usuario incorrecto') ||
    combined.includes('logon failure') ||
    combined.includes('errinfo_logon_failed') ||
    combined.includes('acceso denegado') ||
    combined.includes('serverdeniedconnection')
  ) {
    return {
      category: 'AUTH_FAILED',
      title: tReason('session.rdp.termination.authFailed.title', 'Fallo de autenticación o acceso denegado'),
      description: tReason('session.rdp.termination.authFailed.description', 'El servidor remoto rechazó las credenciales o el usuario no tiene permisos de Escritorio Remoto.'),
      suggestion: tReason('session.rdp.termination.authFailed.suggestion', 'Revisa el usuario, contraseña o dominio configurados para esta conexión.'),
      severity: 'danger',
      icon: 'pi pi-lock',
      badge: tReason('session.rdp.termination.authFailed.badge', 'Autenticación')
    };
  }

  // 7. Fallo CLIPRDR FileContents (chunk demasiado grande o PDU incompleto)
  if (
    wasEverConnected && (
      combined.includes('filecontentsresponse') ||
      combined.includes('file_contents') ||
      (combined.includes('cliprdr') && combined.includes('not enough bytes'))
    )
  ) {
    return {
      category: 'CLIPRDR_FILE_CONTENTS',
      title: tReason('session.rdp.termination.cliprdr.title', 'La transferencia de archivos corto la sesion'),
      description: tReason('session.rdp.termination.cliprdr.description', 'El canal de portapapeles RDP recibio un trozo incompleto al bajar el fichero. La sesion se cerro para no dejar CLIPRDR en un estado inconsistente.'),
      suggestion: tReason('session.rdp.termination.cliprdr.suggestion', 'Reconecta e intenta de nuevo. Si el fichero es muy grande, cancela y vuelve a copiarlo.'),
      severity: 'warn',
      icon: 'pi pi-copy',
      badge: tReason('session.rdp.termination.cliprdr.badge', 'Transferencia')
    };
  }

  // 8. Desconexión de red / Socket Reset / Timeout durante sesión activa
  if (
    wasEverConnected && (
      combined.includes('econnreset') ||
      combined.includes('epipe') ||
      combined.includes('etimedout') ||
      combined.includes('connection reset') ||
      combined.includes('cerrado por el servidor') ||
      combined.includes('conexión cortada') ||
      combined.includes('proxy websocket') ||
      combined.includes('not enough bytes') ||
      combined.includes('read frame by hint') ||
      combined.includes('connection closed') ||
      combined.includes('premature close') ||
      combined.includes('fin')
    )
  ) {
    return {
      category: 'CONNECTION_LOST',
      title: tReason('session.rdp.termination.connectionLost.title', 'Conexión cortada por el servidor remoto o la red'),
      description: tReason('session.rdp.termination.connectionLost.description', 'La sesión RDP se ha interrumpido inesperadamente. Esto suele deberse a un timeout de inactividad en el servidor o cortafuegos, o a una pérdida momentánea de conectividad.'),
      suggestion: tReason('session.rdp.termination.connectionLost.suggestion', 'Comprueba tu conexión de red o VPN y pulsa "Reconectar" para restablecer el escritorio.'),
      severity: 'warn',
      icon: 'pi pi-wifi',
      badge: tReason('session.rdp.termination.connectionLost.badge', 'Corte de conexión')
    };
  }

  // 9. Error de inicio o conexión nunca establecida
  if (!wasEverConnected) {
    return {
      category: 'CONNECT_ERROR',
      title: tReason('session.rdp.termination.connectError.title', 'Error al establecer sesión RDP'),
      description: backendReason || (error ? (error.message || String(error)) : rawReason) || tReason('session.rdp.termination.connectError.description', 'No se pudo establecer la conexión RDP con el servidor.'),
      suggestion: tReason('session.rdp.termination.connectError.suggestion', 'Verifica la dirección IP, puerto y estado del servidor de destino.'),
      severity: 'danger',
      icon: 'pi pi-exclamation-triangle',
      badge: tReason('session.rdp.termination.connectError.badge', 'Error de conexión')
    };
  }

  // 10. Desconexión genérica en sesión que estuvo activa
  return {
    category: 'DISCONNECTED',
    title: tReason('session.rdp.termination.disconnected.title', 'Sesión RDP Finalizada'),
    description: backendReason || rawReason || tReason('session.rdp.termination.disconnected.description', 'La conexión con el equipo remoto se ha cerrado.'),
    suggestion: tReason('session.rdp.termination.disconnected.suggestion', 'Puedes reconectarte en cualquier momento o cerrar la pestaña.'),
    severity: 'info',
    icon: 'pi pi-desktop',
    badge: tReason('session.rdp.termination.disconnected.badge', 'Desconectado')
  };
}

module.exports = {
  mapTerminationReason
};
