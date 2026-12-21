/** Plataforma del equipo donde corre la app, para desactivar opciones que el binario no tiene. */
export function detectHostPlatform() {
  if (typeof navigator === 'undefined') return 'linux';
  const blob = `${navigator.platform || ''} ${navigator.userAgent || ''}`;
  if (/win/i.test(blob)) return 'win32';
  if (/mac/i.test(blob)) return 'darwin';
  return 'linux';
}
