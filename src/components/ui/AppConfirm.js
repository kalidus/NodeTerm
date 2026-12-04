/**
 * AppConfirm - API unica de confirmacion themed (reemplazo de window.confirm).
 *
 * Usa el shell AppDialog (mismo aspecto que carpeta, renombrar, etc.).
 *
 * Uso:
 *   const ok = await appConfirm({ message: '...' });
 *   appConfirm({ message: '...', accept: () => {}, severity: 'danger' });
 */
import { appDialogConfirm } from './AppDialogConfirm';

/**
 * @param {object} options
 * @param {string} options.message
 * @param {string} [options.header]
 * @param {string} [options.title]
 * @param {'info'|'warn'|'danger'} [options.severity]
 * @param {string} [options.icon]
 * @param {string} [options.acceptLabel]
 * @param {string} [options.rejectLabel]
 * @param {string} [options.confirmIcon]
 * @param {() => void} [options.accept]
 * @param {() => void} [options.reject]
 * @returns {Promise<boolean>}
 */
export function appConfirm(options = {}) {
  const {
    message,
    header,
    title,
    severity = 'warn',
    icon,
    acceptLabel,
    rejectLabel,
    confirmIcon,
    accept,
    reject
  } = options;

  return appDialogConfirm({
    title: title || header || 'Confirmar',
    message,
    icon,
    severity,
    acceptLabel: acceptLabel || 'Aceptar',
    rejectLabel: rejectLabel || 'Cancelar',
    confirmIcon
  }).then((ok) => {
    if (ok) {
      if (typeof accept === 'function') accept();
    } else if (typeof reject === 'function') {
      reject();
    }
    return ok;
  });
}

export default appConfirm;
